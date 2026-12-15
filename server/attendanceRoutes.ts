import type { Express, Request, Response, NextFunction } from 'express';
import type { Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { resolveShift } from './shiftsRoutes.ts';
import {
  DEFAULT_ATTENDANCE_SCHEDULES,
  DEFAULT_ATTENDANCE_SETTINGS,
  DEFAULT_ATTENDANCE_SITES,
  DEFAULT_MODULES,
  DEFAULT_ROLES,
} from './seedData.ts';
import type { ModulePermission, PermissionMap } from '../src/types.ts';

type AnyDoc = Record<string, unknown> & { id: string };

interface ActorLike {
  uid: string;
  email: string;
}

interface AuthedUserLike extends ActorLike {
  displayName?: string;
  claims: {
    empId?: string;
    roleIds: string[];
    perms: PermissionMap;
    deptId?: string;
    managerId?: string;
    claimsVersion: number;
  };
}

export interface AttendanceRouteDeps {
  db: Firestore;
  requireAuth: (req: Request, res: Response, next: NextFunction) => Promise<void> | void;
  requireModulePerm: (moduleKey: string, action: keyof ModulePermission) => (req: Request, res: Response, next: NextFunction) => void;
  hasPerm: (perms: PermissionMap | undefined, moduleKey: string, action: keyof ModulePermission) => boolean;
  writeAuditLog: (
    actor: ActorLike,
    action: string,
    entityType: string,
    entityId: string,
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null
  ) => Promise<void>;
  handleServerError: (res: Response, err: unknown) => void;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateStr: string, offset: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return todayIso();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

function isSuperAdmin(user: AuthedUserLike): boolean {
  return user.claims.roleIds.includes('super_admin');
}

function hasFacePerm(user: AuthedUserLike): boolean {
  return isSuperAdmin(user) || Boolean(user.claims.perms?.attendance?.face);
}

function isHrOrAdmin(user: AuthedUserLike): boolean {
  if (isSuperAdmin(user)) return true;
  return Boolean(user.claims.perms?.attendance?.view) && user.claims.perms?.attendance?.scope === 'all';
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function euclideanDistance(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 99;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

function minDescriptorDistance(incoming: number[], stored: number[][]): number {
  if (!stored || stored.length === 0) return 99;
  let best = 99;
  for (const tpl of stored) {
    const d = euclideanDistance(incoming, tpl);
    if (d < best) best = d;
  }
  return Number(best.toFixed(4));
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function isoToLocalMinutes(iso: string, timeZone = 'Africa/Cairo'): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 0;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return h * 60 + m;
  } catch {
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  }
}

async function getSettings(db: Firestore) {
  const snap = await db.collection('attendanceSettings').doc('default').get();
  if (!snap.exists) return { ...DEFAULT_ATTENDANCE_SETTINGS };
  return { ...DEFAULT_ATTENDANCE_SETTINGS, ...(snap.data() || {}) };
}

export async function deleteFaceDataForEmployee(
  db: Firestore,
  empId: string,
  actor: ActorLike,
  writeAuditLog: AttendanceRouteDeps['writeAuditLog']
) {
  const snap = await db.collection('attendanceFaceProfiles').where('empId', '==', empId).get();
  if (snap.empty) return;
  const now = new Date().toISOString();
  const batch = db.batch();
  for (const d of snap.docs) {
    batch.set(
      d.ref,
      { descriptors: [], refPhotoUrl: '', status: 'DELETED', updatedAt: now },
      { merge: true }
    );
  }
  await batch.commit();
  await writeAuditLog(actor, 'attendance.face.deleted_on_termination', 'attendanceFaceProfiles', empId, null, {
    deletedCount: snap.size,
  });
}

export async function recomputeAttendanceDay(
  db: Firestore,
  empId: string,
  date: string,
  siteIdFallback = ''
): Promise<AnyDoc> {
  const dayId = `${empId}_${date}`;
  const dayRef = db.collection('attendanceDays').doc(dayId);
  const existingDay = await dayRef.get();
  if (existingDay.exists && existingDay.data()?.locked) {
    return { id: dayId, ...(existingDay.data() as Record<string, unknown>) };
  }

  const settings = await getSettings(db);
  const empSnap = await db.collection('employees').doc(empId).get();
  const emp = empSnap.exists ? empSnap.data()! : {};

  // Load raw non-superseded punches for this empId + date
  const punchesSnap = await db.collection('attendancePunches').where('empId', '==', empId).get();
  const dayPunches = punchesSnap.docs
    .map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
    .filter((p) => {
      const pDate = String(p.clientTime || p.serverTime || '').slice(0, 10);
      return pDate === date && !p.supersededBy && p.result !== 'REJECTED';
    })
    .sort((a, b) => String(a.clientTime || a.serverTime).localeCompare(String(b.clientTime || b.serverTime)));

  const ins = dayPunches.filter((p) => p.type === 'IN');
  const outs = dayPunches.filter((p) => p.type === 'OUT');
  const firstIn = ins.length ? String(ins[0].clientTime || ins[0].serverTime) : '';
  const lastOut = outs.length ? String(outs[outs.length - 1].clientTime || outs[outs.length - 1].serverTime) : '';
  const siteId = String(dayPunches[0]?.siteId || existingDay.data()?.siteId || siteIdFallback || '');

  // Check if holiday or weekend
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  const isHoliday = Array.isArray(settings.holidays) && settings.holidays.some((h: { date: string }) => h.date === date);
  const isRestDay = Array.isArray(settings.weekendDays) && settings.weekendDays.includes(dow);

  // Determine schedule (employee > site > default)
  let schedStartMin = 9 * 60;
  let schedEndMin = 17 * 60;
  let breakMin = 30;
  let graceMin = Number(settings.graceMinutes || 10);
  let fullDayHrs = Number(settings.fullDayHoursThreshold || 8);
  let halfDayHrs = Number(settings.halfDayHoursThreshold || 4);

  // Determine expected shift via Shifts & Rosters resolveShift() (falls back to attendanceSchedules)
  let resolvedShift: Record<string, any> | null = null;
  try {
    resolvedShift = await resolveShift(db, empId, date);
  } catch {
    resolvedShift = null;
  }

  if (resolvedShift && resolvedShift.startTime && resolvedShift.endTime) {
    schedStartMin = timeToMinutes(String(resolvedShift.startTime));
    schedEndMin = timeToMinutes(String(resolvedShift.endTime));
    breakMin = Number(resolvedShift.breakMinutes ?? breakMin);
    graceMin = Number(resolvedShift.graceMinutes ?? graceMin);
    fullDayHrs = Number(resolvedShift.paidHours ?? fullDayHrs);
  } else {
    const schedSnap = await db.collection('attendanceSchedules').where('active', '==', true).limit(1).get();
    if (!schedSnap.empty) {
      const s = schedSnap.docs[0].data();
      schedStartMin = timeToMinutes(String(s.startTime || '09:00'));
      schedEndMin = timeToMinutes(String(s.endTime || '17:00'));
      breakMin = Number(s.breakMinutes ?? 30);
      graceMin = Number(s.graceMinutes ?? graceMin);
      fullDayHrs = Number(s.fullDayHours ?? fullDayHrs);
      halfDayHrs = Number(s.halfDayHours ?? halfDayHrs);
    }
  }

  let hours = 0;
  let lateMin = 0;
  let earlyMin = 0;
  let overtimeMin = 0;
  let status = isHoliday ? 'HOLIDAY' : isRestDay ? 'REST_DAY' : 'ABSENT';

  // Preserve manual HR override statuses (LEAVE, MISSION, CLOSURE)
  const prevStatus = String(existingDay.data()?.status || '');
  if (['LEAVE', 'MISSION', 'CLOSURE'].includes(prevStatus) && dayPunches.length === 0) {
    status = prevStatus;
  }

  const multiEmpIds = Array.isArray(settings.multiPunchEmpIds) ? (settings.multiPunchEmpIds as string[]) : [];
  const multiDeptIds = Array.isArray(settings.multiPunchDeptIds) ? (settings.multiPunchDeptIds as string[]) : [];
  const multiPunch =
    multiEmpIds.includes(empId) || (Boolean(emp.deptId) && multiDeptIds.includes(String(emp.deptId)));
  const sessions: Array<{
    in: string;
    out?: string;
    minutes: number;
    lat?: number;
    lng?: number;
    accuracy?: number;
    distanceMeters?: number;
  }> = [];

  if (firstIn) {
    const tz = String(settings.timezone || 'Africa/Cairo');
    const inMin = isoToLocalMinutes(firstIn, tz);
    if (inMin > schedStartMin + graceMin) {
      lateMin = inMin - schedStartMin;
    }
    status = lateMin > 0 ? 'LATE' : 'PRESENT';

    if (multiPunch) {
      let openPunch: AnyDoc | null = null;
      let totalRawMinutes = 0;
      const pickLoc = (p1: AnyDoc | null, p2: AnyDoc | null) => {
        const src =
          p1 && typeof p1.lat === 'number' && typeof p1.lng === 'number'
            ? p1
            : p2 && typeof p2.lat === 'number' && typeof p2.lng === 'number'
              ? p2
              : null;
        if (!src) return {};
        return {
          lat: Number(src.lat),
          lng: Number(src.lng),
          ...(typeof src.accuracy === 'number' ? { accuracy: Number(src.accuracy) } : {}),
          ...(typeof src.distanceMeters === 'number' ? { distanceMeters: Number(src.distanceMeters) } : {}),
        };
      };

      for (const p of dayPunches) {
        const ts = String(p.clientTime || p.serverTime);
        if (p.type === 'IN') {
          if (openPunch) {
            sessions.push({
              in: String(openPunch.clientTime || openPunch.serverTime),
              minutes: 0,
              ...pickLoc(openPunch, null),
            });
          }
          openPunch = p;
        } else if (p.type === 'OUT' && openPunch) {
          const openTs = String(openPunch.clientTime || openPunch.serverTime);
          let diff = isoToLocalMinutes(ts, tz) - isoToLocalMinutes(openTs, tz);
          if (diff < 0) diff += 24 * 60;
          sessions.push({
            in: openTs,
            out: ts,
            minutes: diff,
            ...pickLoc(openPunch, p),
          });
          totalRawMinutes += diff;
          openPunch = null;
        }
      }
      if (openPunch) {
        sessions.push({
          in: String(openPunch.clientTime || openPunch.serverTime),
          minutes: 0,
          ...pickLoc(openPunch, null),
        });
      }
      if (totalRawMinutes > 0) {
        const netMinutes = Math.max(0, totalRawMinutes - (totalRawMinutes > 300 ? breakMin : 0));
        hours = Number((netMinutes / 60).toFixed(2));
        if (lastOut) {
          const outMin = isoToLocalMinutes(lastOut, tz);
          if (outMin < schedEndMin - graceMin && outMin > inMin) {
            earlyMin = schedEndMin - outMin;
            if (status === 'PRESENT') status = 'EARLY_LEAVE';
          }
        }
        if (hours > fullDayHrs) {
          overtimeMin = Math.round((hours - fullDayHrs) * 60);
        }
      }
    } else if (lastOut) {
      const outMin = isoToLocalMinutes(lastOut, tz);
      let rawMinutes = outMin - inMin;
      if (rawMinutes < 0) rawMinutes += 24 * 60; // overnight shift
      const netMinutes = Math.max(0, rawMinutes - (rawMinutes > 300 ? breakMin : 0));
      hours = Number((netMinutes / 60).toFixed(2));
      if (outMin < schedEndMin - graceMin && outMin > inMin) {
        earlyMin = schedEndMin - outMin;
        if (status === 'PRESENT') status = 'EARLY_LEAVE';
      }
      if (hours > fullDayHrs) {
        overtimeMin = Math.round((hours - fullDayHrs) * 60);
      }
    }
  }

  let dayUnits = 0;
  if (hours >= fullDayHrs) dayUnits = 1;
  else if (hours >= halfDayHrs) dayUnits = 0.5;
  else if (['LEAVE', 'MISSION', 'HOLIDAY', 'CLOSURE'].includes(status)) dayUnits = 1;

  const locPunch =
    dayPunches.find((p) => p.type === 'IN' && typeof p.lat === 'number' && typeof p.lng === 'number') ||
    dayPunches.find((p) => typeof p.lat === 'number' && typeof p.lng === 'number');

  const dayData = {
    empId,
    empNo: String(emp.empNo || dayPunches[0]?.empNo || existingDay.data()?.empNo || ''),
    empNameEn: String(emp.nameEn || dayPunches[0]?.empNameEn || existingDay.data()?.empNameEn || ''),
    empNameAr: String(emp.nameAr || emp.nameEn || dayPunches[0]?.empNameAr || dayPunches[0]?.empNameEn || existingDay.data()?.empNameAr || ''),
    jobTypeId: String(emp.typeId || ''),
    deptId: String(emp.deptId || ''),
    ...(dayPunches[0]?.projectName || existingDay.data()?.projectName
      ? { projectName: String(dayPunches[0]?.projectName || existingDay.data()?.projectName) }
      : {}),
    ...(dayPunches[0]?.nationalId || existingDay.data()?.nationalId
      ? { nationalId: String(dayPunches[0]?.nationalId || existingDay.data()?.nationalId) }
      : {}),
    date,
    siteId,
    status,
    firstIn,
    lastOut,
    hours,
    lateMin,
    earlyMin,
    overtimeMin,
    dayUnits,
    multiPunch,
    ...(multiPunch ? { sessions } : {}),
    ...(locPunch
      ? {
          lat: Number(locPunch.lat),
          lng: Number(locPunch.lng),
          ...(typeof locPunch.accuracy === 'number' ? { accuracy: Number(locPunch.accuracy) } : {}),
          ...(typeof locPunch.distanceMeters === 'number' ? { distanceMeters: Number(locPunch.distanceMeters) } : {}),
        }
      : {}),
    locked: false,
    updatedAt: new Date().toISOString(),
  };

  await dayRef.set(dayData, { merge: true });
  return { id: dayId, ...dayData };
}

export async function seedAttendanceInternal(db: Firestore, actor: ActorLike) {
  const now = new Date().toISOString();
  const batch = db.batch();

  const attMod = DEFAULT_MODULES.find((m) => m.key === 'attendance');
  if (attMod) batch.set(db.collection('moduleRegistry').doc('attendance'), attMod, { merge: true });

  for (const roleId of ['super_admin', 'hr_manager', 'foreman', 'kiosk_device', 'employee']) {
    const r = DEFAULT_ROLES.find((x) => x.id === roleId);
    if (r) {
      batch.set(
        db.collection('roles').doc(r.id),
        {
          nameEn: r.nameEn,
          nameAr: r.nameAr,
          description: r.description,
          isSystem: r.isSystem,
          permissions: r.permissions,
          updatedAt: now,
        },
        { merge: true }
      );
    }
  }

  batch.set(
    db.collection('attendanceSettings').doc('default'),
    { ...DEFAULT_ATTENDANCE_SETTINGS, updatedAt: now },
    { merge: true }
  );

  for (const s of DEFAULT_ATTENDANCE_SITES) {
    batch.set(db.collection('attendanceSites').doc(s.id), { ...s, updatedAt: now }, { merge: true });
  }
  for (const sch of DEFAULT_ATTENDANCE_SCHEDULES) {
    batch.set(db.collection('attendanceSchedules').doc(sch.id), sch, { merge: true });
  }

  // Sample monthly & weekly periods
  const today = todayIso();
  const monthStart = `${today.slice(0, 7)}-01`;
  const monthEnd = addDays(monthStart, 29);
  batch.set(
    db.collection('attendancePeriods').doc(`period_m_${today.slice(0, 7)}`),
    {
      name: `Staff Monthly — ${today.slice(0, 7)}`,
      frequency: 'MONTHLY',
      startDate: monthStart,
      endDate: monthEnd,
      status: 'OPEN',
      adjustments: [],
      createdAt: now,
    },
    { merge: true }
  );
  batch.set(
    db.collection('attendancePeriods').doc(`period_w_${today}`),
    {
      name: `Daily Workers Weekly — ${today}`,
      frequency: 'WEEKLY',
      startDate: addDays(today, -6),
      endDate: today,
      status: 'OPEN',
      adjustments: [],
      createdAt: now,
    },
    { merge: true }
  );

  // Sample kiosk device bound to site_capital_b
  batch.set(
    db.collection('attendanceDevices').doc('kiosk_capital_b_01'),
    {
      siteId: 'site_capital_b',
      type: 'KIOSK',
      deviceId: 'KIOSK-NAC-B-01',
      label: 'Gate 1 Tablet (New Capital Lot B)',
      status: 'ACTIVE',
      lastSeenAt: now,
      createdAt: now,
    },
    { merge: true }
  );

  await batch.commit();

  await db.collection('auditLogs').add({
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: 'attendance.seed',
    entityType: 'attendanceSettings',
    entityId: 'default',
    before: null,
    after: { sites: DEFAULT_ATTENDANCE_SITES.length, schedules: DEFAULT_ATTENDANCE_SCHEDULES.length },
    timestamp: now,
  });

  return {
    sites: DEFAULT_ATTENDANCE_SITES.length,
    schedules: DEFAULT_ATTENDANCE_SCHEDULES.length,
    periods: 2,
  };
}

export function registerAttendanceRoutes(app: Express, deps: AttendanceRouteDeps) {
  const { db, requireAuth, requireModulePerm, hasPerm, writeAuditLog, handleServerError } = deps;

  // Seed
  app.post('/api/attendance/seed', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isSuperAdmin(user) && !hasPerm(user.claims.perms, 'users', 'edit') && !isHrOrAdmin(user)) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'HR Manager or Super Admin required.' });
        return;
      }
      const seeded = await seedAttendanceInternal(db, user);
      res.json({ ok: true, seeded });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Dashboard KPIs
  app.get('/api/attendance/dashboard', requireAuth, requireModulePerm('attendance', 'view'), async (req, res) => {
    try {
      const date = String(req.query.date || todayIso());
      const siteId = String(req.query.siteId || '');
      const [daysSnap, reviewsSnap, corrSnap, otSnap, sitesSnap] = await Promise.all([
        db.collection('attendanceDays').where('date', '==', date).limit(300).get(),
        db.collection('attendanceReviews').where('status', '==', 'PENDING').limit(200).get(),
        db.collection('attendanceCorrections').where('status', '==', 'PENDING').limit(200).get(),
        db.collection('attendanceOvertime').limit(200).get(),
        db.collection('attendanceSites').get(),
      ]);

      let days = daysSnap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
      if (siteId) days = days.filter((d) => String(d.siteId) === siteId);

      const present = days.filter((d) => ['PRESENT', 'LATE', 'EARLY_LEAVE'].includes(String(d.status))).length;
      const late = days.filter((d) => Number(d.lateMin || 0) > 0 || d.status === 'LATE').length;
      const absent = days.filter((d) => d.status === 'ABSENT').length;
      const missingPunches = days.filter((d) => Boolean(d.firstIn) && !d.lastOut).length;
      const pendingOvertime = otSnap.docs.filter((d) => ['PENDING_MANAGER', 'PENDING_HR'].includes(String(d.data().status))).length;

      res.json({
        date,
        present,
        late,
        absent,
        missingPunches,
        reviewQueue: reviewsSnap.size,
        pendingApprovals: corrSnap.size + pendingOvertime,
        sites: sitesSnap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) })),
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Sites CRUD
  app.get('/api/attendance/sites', requireAuth, requireModulePerm('attendance', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('attendanceSites').get();
      res.json({ sites: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/sites', requireAuth, requireModulePerm('attendance', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        code: z.string().min(1).max(32),
        nameEn: z.string().min(1).max(160),
        nameAr: z.string().min(1).max(160),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        radiusMeters: z.number().min(20).max(5000).default(200),
        managerEmpId: z.string().max(128).optional(),
        foremanPin: z.string().max(12).optional(),
        outsideRule: z.enum(['REJECT', 'FLAG']).default('FLAG'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
        return;
      }
      const now = new Date().toISOString();
      const data = { ...parsed.data, active: true, createdAt: now, updatedAt: now };
      const ref = await db.collection('attendanceSites').add(data);
      await writeAuditLog(user, 'attendance.site.created', 'attendanceSites', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/attendance/sites/:id', requireAuth, requireModulePerm('attendance', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const ref = db.collection('attendanceSites').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const updates = { ...req.body, updatedAt: new Date().toISOString() };
      delete updates.id;
      await ref.set(updates, { merge: true });
      await writeAuditLog(user, 'attendance.site.updated', 'attendanceSites', id, before, { ...before, ...updates });
      res.json({ id, ...before, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.delete('/api/attendance/sites/:id', requireAuth, requireModulePerm('attendance', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const ref = db.collection('attendanceSites').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      await ref.delete();
      await writeAuditLog(user, 'attendance.site.deleted', 'attendanceSites', id, before, null);
      res.json({ ok: true, id });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Schedules & Assignments
  app.get('/api/attendance/schedules', requireAuth, requireModulePerm('attendance', 'view'), async (_req, res) => {
    try {
      const [sSnap, aSnap] = await Promise.all([
        db.collection('attendanceSchedules').get(),
        db.collection('attendanceAssignments').get(),
      ]);
      res.json({
        schedules: sSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        assignments: aSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/schedules', requireAuth, requireModulePerm('attendance', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        nameEn: z.string().min(1).max(160),
        nameAr: z.string().min(1).max(160),
        pattern: z.enum(['DAY', 'NIGHT', 'ROTATING']).default('DAY'),
        startTime: z.string().min(4).max(8),
        endTime: z.string().min(4).max(8),
        breakMinutes: z.number().int().min(0).max(180).default(30),
        graceMinutes: z.number().int().min(0).max(60).default(10),
        fullDayHours: z.number().min(1).max(16).default(8),
        halfDayHours: z.number().min(1).max(12).default(4),
        weekendDays: z.array(z.number().int().min(0).max(6)).default([5]),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const data = { ...parsed.data, active: true };
      const ref = await db.collection('attendanceSchedules').add(data);
      await writeAuditLog(user, 'attendance.schedule.created', 'attendanceSchedules', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Devices (phones & kiosks)
  app.get('/api/attendance/devices', requireAuth, requireModulePerm('attendance', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('attendanceDevices').limit(200).get();
      res.json({ devices: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/attendance/devices/:id', requireAuth, requireModulePerm('attendance', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const ref = db.collection('attendanceDevices').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const status = req.body?.status;
      if (!['ACTIVE', 'LOCKED', 'REVOKED'].includes(status)) {
        res.status(400).json({ error: 'INVALID_STATUS' });
        return;
      }
      const before = snap.data()!;
      await ref.set({ status }, { merge: true });
      await writeAuditLog(user, 'attendance.device.status', 'attendanceDevices', id, before, { ...before, status });
      res.json({ id, ...before, status });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Enrollment (stores descriptors in attendanceFaceProfiles, consent timestamp)
  app.get('/api/attendance/face-profiles', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!hasFacePerm(user)) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'Requires attendance.face permission.' });
        return;
      }
      const siteId = String(req.query.siteId || '');
      const snap = await db.collection('attendanceFaceProfiles').limit(300).get();
      let profiles = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((p) => p.status !== 'DELETED');
      if (siteId) profiles = profiles.filter((p) => !p.siteId || String(p.siteId) === siteId);
      res.json({ profiles });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/enroll', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        empId: z.string().min(1).max(128),
        siteId: z.string().max(128).optional(),
        descriptors: z.array(z.array(z.number()).min(16).max(512)).min(1).max(5),
        refPhotoUrl: z.string().max(500_000).optional(),
        consentAccepted: z.boolean(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success || !parsed.data.consentAccepted) {
        res.status(400).json({ error: 'INVALID_ENROLLMENT', message: 'Consent and at least one face descriptor are required.' });
        return;
      }
      const isSelf = user.claims.empId === parsed.data.empId;
      if (!isSelf && !hasFacePerm(user)) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'Requires attendance.face permission.' });
        return;
      }
      const now = new Date().toISOString();
      const empSnap = await db.collection('employees').doc(parsed.data.empId).get();
      const emp = empSnap.exists ? empSnap.data()! : {};
      const profileData = {
        empId: parsed.data.empId,
        empNo: String(emp.empNo || ''),
        empNameEn: String(emp.nameEn || ''),
        empNameAr: String(emp.nameAr || emp.nameEn || ''),
        siteId: parsed.data.siteId || '',
        descriptors: parsed.data.descriptors,
        refPhotoUrl: parsed.data.refPhotoUrl || '',
        consentAccepted: true,
        consentAt: now,
        enrolledBy: user.uid,
        status: 'ACTIVE',
        updatedAt: now,
      };
      const ref = db.collection('attendanceFaceProfiles').doc(parsed.data.empId);
      const before = (await ref.get()).data() || null;
      await ref.set(profileData);
      await writeAuditLog(user, 'attendance.face.enrolled', 'attendanceFaceProfiles', parsed.data.empId, before ? { status: before.status } : null, {
        status: 'ACTIVE',
        descriptorCount: parsed.data.descriptors.length,
      });
      res.status(201).json({ id: ref.id, ...profileData, descriptors: undefined, descriptorCount: parsed.data.descriptors.length });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/face-profiles/:empId/status', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!hasFacePerm(user)) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'Requires attendance.face permission.' });
        return;
      }
      const empId = String(req.params.empId);
      const status = String(req.body?.status || '');
      if (!['ACTIVE', 'DISABLED', 'DELETED'].includes(status)) {
        res.status(400).json({ error: 'INVALID_STATUS' });
        return;
      }
      const ref = db.collection('attendanceFaceProfiles').doc(empId);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const patch =
        status === 'DELETED'
          ? { status: 'DELETED', descriptors: [], refPhotoUrl: '', updatedAt: new Date().toISOString() }
          : { status, updatedAt: new Date().toISOString() };
      await ref.set(patch, { merge: true });
      await writeAuditLog(user, `attendance.face.${status.toLowerCase()}`, 'attendanceFaceProfiles', empId, null, { status });
      res.json({ ok: true, status });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Staff Phone Punch (1:1 verification, device binding max 2, GPS geofence, liveness)
  app.post('/api/attendance/punch', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const empId = user.claims.empId || String(req.body?.empId || '');
      if (!empId) {
        res.status(400).json({ error: 'NO_EMPLOYEE_LINKED', message: 'Your account is not linked to an employee record.' });
        return;
      }
      const schema = z.object({
        type: z.enum(['IN', 'OUT']),
        siteId: z.string().min(1).max(128),
        deviceId: z.string().min(1).max(128),
        clientTime: z.string().min(10).max(40),
        lat: z.number().min(-90).max(90).optional(),
        lng: z.number().min(-180).max(180).optional(),
        accuracy: z.number().min(0).max(10000).optional(),
        descriptor: z.array(z.number()).min(16).max(512).optional(),
        liveness: z.boolean().default(false),
        selfieUrl: z.string().max(300_000).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
        return;
      }

      const settings = await getSettings(db);
      const now = new Date().toISOString();
      const flags: string[] = [];
      let result: 'ACCEPTED' | 'REVIEW' | 'REJECTED' = 'ACCEPTED';

      // Device binding (max 2 active phones per person)
      const devSnap = await db.collection('attendanceDevices').where('empId', '==', empId).where('type', '==', 'PHONE').get();
      const existingDev = devSnap.docs.find((d) => d.data().deviceId === parsed.data.deviceId);
      if (!existingDev) {
        const activeCount = devSnap.docs.filter((d) => d.data().status === 'ACTIVE').length;
        if (activeCount >= 2) {
          flags.push('DEVICE_LIMIT_EXCEEDED');
          result = 'REVIEW';
        } else {
          await db.collection('attendanceDevices').add({
            empId,
            type: 'PHONE',
            deviceId: parsed.data.deviceId,
            label: 'Staff Browser Phone',
            status: 'ACTIVE',
            lastSeenAt: now,
            createdAt: now,
          });
        }
      } else if (existingDev.data().status === 'LOCKED' || existingDev.data().status === 'REVOKED') {
        res.status(403).json({ error: 'DEVICE_BLOCKED', message: 'This device is locked or revoked by HR.' });
        return;
      } else {
        await existingDev.ref.set({ lastSeenAt: now }, { merge: true });
      }

      // Liveness check
      if (!parsed.data.liveness) {
        flags.push('LIVENESS_FAILED');
        result = 'REJECTED';
      }

      // Geofence + GPS accuracy + 300m nearest-site hard limit
      let distanceMeters: number | undefined;
      let nearestDistanceMeters: number | undefined;
      const allSitesSnap = await db.collection('attendanceSites').get();
      const allSites = allSitesSnap.docs.map((d) => ({ id: d.id, ...d.data() } as AnyDoc));
      const selectedSite = allSites.find((s) => s.id === parsed.data.siteId);

      if (parsed.data.accuracy && parsed.data.accuracy > Number(settings.gpsAccuracyLimitMeters || 150)) {
        flags.push('LOW_GPS_ACCURACY');
        if (result === 'ACCEPTED') result = 'REVIEW';
      }

      if (parsed.data.lat !== undefined && parsed.data.lng !== undefined) {
        for (const s of allSites) {
          if (typeof s.lat !== 'number' || typeof s.lng !== 'number') continue;
          const d = haversineMeters(parsed.data.lat, parsed.data.lng, Number(s.lat), Number(s.lng));
          if (nearestDistanceMeters === undefined || d < nearestDistanceMeters) {
            nearestDistanceMeters = d;
          }
        }
        if (selectedSite && typeof selectedSite.lat === 'number' && typeof selectedSite.lng === 'number') {
          distanceMeters = haversineMeters(parsed.data.lat, parsed.data.lng, Number(selectedSite.lat), Number(selectedSite.lng));
        } else {
          distanceMeters = nearestDistanceMeters;
        }

        if (nearestDistanceMeters !== undefined && nearestDistanceMeters > 300) {
          distanceMeters = nearestDistanceMeters;
          flags.push('OUTSIDE_PERMITTED_RANGE');
          result = 'REJECTED';
        } else if (selectedSite && distanceMeters !== undefined && distanceMeters > Number(selectedSite.radiusMeters || 200)) {
          flags.push('OUTSIDE_GEOFENCE');
          if (selectedSite.outsideRule === 'REJECT') result = 'REJECTED';
          else if (result === 'ACCEPTED') result = 'REVIEW';
        }
      }

      // 1:1 Face verification
      let faceScore: number | undefined;
      const faceSnap = await db.collection('attendanceFaceProfiles').doc(empId).get();
      if (faceSnap.exists && faceSnap.data()?.status === 'ACTIVE' && parsed.data.descriptor) {
        faceScore = minDescriptorDistance(parsed.data.descriptor, faceSnap.data()?.descriptors || []);
        const threshold = Number(settings.faceThreshold || 0.52);
        const margin = Number(settings.faceReviewMargin || 0.08);
        if (faceScore > threshold + margin) {
          flags.push('FACE_MISMATCH');
          result = 'REJECTED';
        } else if (faceScore > threshold) {
          flags.push('FACE_BORDERLINE');
          if (result === 'ACCEPTED') result = 'REVIEW';
        }
      } else if (!faceSnap.exists) {
        flags.push('NO_FACE_PROFILE');
        if (result === 'ACCEPTED') result = 'REVIEW';
      }

      const empSnap = await db.collection('employees').doc(empId).get();
      const emp = empSnap.exists ? empSnap.data()! : {};
      const retentionDays = Number(settings.selfieRetentionDays || 90);
      const punchData = {
        empId,
        empNo: String(emp.empNo || ''),
        empNameEn: String(emp.nameEn || ''),
        empNameAr: String(emp.nameAr || emp.nameEn || ''),
        siteId: parsed.data.siteId,
        type: parsed.data.type,
        source: 'PHONE',
        deviceId: parsed.data.deviceId,
        clientTime: parsed.data.clientTime,
        serverTime: now,
        lat: parsed.data.lat ?? null,
        lng: parsed.data.lng ?? null,
        accuracy: parsed.data.accuracy ?? null,
        distanceMeters: distanceMeters ?? null,
        faceScore: faceScore ?? null,
        liveness: parsed.data.liveness,
        result,
        flags,
        selfieUrl: parsed.data.selfieUrl || '',
        selfieExpiresAt: addDays(todayIso(), retentionDays),
        supersededBy: '',
      };

      const punchRef = await db.collection('attendancePunches').add(punchData);
      if (result === 'REVIEW') {
        await db.collection('attendanceReviews').add({
          punchId: punchRef.id,
          empId,
          empNameEn: punchData.empNameEn,
          empNameAr: punchData.empNameAr,
          siteId: parsed.data.siteId,
          date: parsed.data.clientTime.slice(0, 10),
          flags,
          faceScore: faceScore ?? null,
          distanceMeters: distanceMeters ?? null,
          selfieUrl: punchData.selfieUrl,
          refPhotoUrl: faceSnap.exists ? String(faceSnap.data()?.refPhotoUrl || '') : '',
          lat: punchData.lat,
          lng: punchData.lng,
          status: 'PENDING',
          createdAt: now,
        });
      }

      if (result !== 'REJECTED') {
        await recomputeAttendanceDay(db, empId, parsed.data.clientTime.slice(0, 10), parsed.data.siteId);
      }

      await writeAuditLog(user, `attendance.punch.${result.toLowerCase()}`, 'attendancePunches', punchRef.id, null, {
        empId,
        type: parsed.data.type,
        result,
        flags,
      });

      const reasonMsg = flags.includes('OUTSIDE_PERMITTED_RANGE')
        ? 'The current location is outside the permitted range.'
        : result === 'REJECTED'
          ? `Punch rejected: ${flags.join(', ') || 'Verification failed'}`
          : result === 'REVIEW'
            ? `Saved for HR review: ${flags.join(', ')}`
            : '';
      const punchObj = { id: punchRef.id, ...punchData, reason: reasonMsg };
      res.status(201).json({ ...punchObj, punch: punchObj, message: reasonMsg });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Kiosk Punch & Offline Batch Sync
  const handleKioskRecord = async (user: AuthedUserLike, body: Record<string, unknown>) => {
    const settings = await getSettings(db);
    const now = new Date().toISOString();
    const offlineId = String(body.offlineId || '');
    if (offlineId) {
      const dup = await db.collection('attendancePunches').where('offlineId', '==', offlineId).limit(1).get();
      if (!dup.empty) {
        return { duplicate: true, id: dup.docs[0].id, ...dup.docs[0].data() };
      }
    }

    let empId = String(body.empId || '');
    const workerName = String(body.workerName || '').trim();
    const nationalId = String(body.nationalId || '').trim();
    const projectName = String(body.projectName || '').trim();
    const siteId = String(body.siteId || '');
    const clientTime = String(body.clientTime || now);
    const flags: string[] = [];
    let result: 'ACCEPTED' | 'REVIEW' | 'REJECTED' = 'ACCEPTED';

    // Check clock drift
    const driftSec = Math.abs(Date.now() - new Date(clientTime).getTime()) / 1000;
    if (driftSec > Number(settings.clockDriftLimitSeconds || 180)) {
      flags.push('CLOCK_DRIFT');
      result = 'REVIEW';
    }

    let faceScore: number | undefined;
    if (Array.isArray(body.descriptor) && empId) {
      const fp = await db.collection('attendanceFaceProfiles').doc(empId).get();
      if (fp.exists && fp.data()?.status === 'ACTIVE') {
        faceScore = minDescriptorDistance(body.descriptor as number[], fp.data()?.descriptors || []);
        const threshold = Number(settings.faceThreshold || 0.52);
        if (faceScore > threshold + Number(settings.faceReviewMargin || 0.08)) {
          flags.push('FACE_MISMATCH');
          result = 'REJECTED';
        } else if (faceScore > threshold) {
          flags.push('FACE_BORDERLINE');
          if (result === 'ACCEPTED') result = 'REVIEW';
        }
      }
    }

    // If manual kiosk worker (not tied to HR employees list), ensure kioskWorkers entry exists
    if (!empId && workerName) {
      const slug = workerName.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || String(Date.now());
      const workerRef = db.collection('kioskWorkers').doc(`kw_${slug}`);
      const existingWorker = await workerRef.get();
      if (!existingWorker.exists) {
        await workerRef.set({
          name: workerName,
          nationalId,
          projectName,
          siteId,
          status: 'ACTIVE',
          createdAt: now,
          updatedAt: now,
        });
      } else if (existingWorker.data()?.status === 'SUSPENDED') {
        throw Object.assign(new Error('This kiosk worker is suspended.'), { status: 403, code: 'WORKER_SUSPENDED' });
      }
      empId = workerRef.id;
    }

    const empSnap = empId && !empId.startsWith('kw_') ? await db.collection('employees').doc(empId).get() : null;
    const emp = empSnap?.exists ? empSnap.data()! : {};
    const punchData = {
      empId,
      empNo: String(emp.empNo || ''),
      empNameEn: String(emp.nameEn || workerName || ''),
      empNameAr: String(emp.nameAr || emp.nameEn || workerName || ''),
      siteId,
      ...(projectName ? { projectName } : {}),
      ...(nationalId ? { nationalId } : {}),
      type: body.type === 'OUT' ? 'OUT' : 'IN',
      source: 'KIOSK',
      deviceId: String(body.deviceId || 'KIOSK'),
      clientTime,
      serverTime: now,
      faceScore: faceScore ?? null,
      liveness: true,
      result,
      flags,
      offlineId,
      selfieUrl: String(body.selfieUrl || ''),
      selfieExpiresAt: addDays(todayIso(), Number(settings.selfieRetentionDays || 90)),
      supersededBy: '',
    };

    const ref = await db.collection('attendancePunches').add(punchData);
    if (result === 'REVIEW') {
      await db.collection('attendanceReviews').add({
        punchId: ref.id,
        empId,
        empNameEn: punchData.empNameEn,
        empNameAr: punchData.empNameAr,
        siteId,
        date: clientTime.slice(0, 10),
        flags,
        faceScore: faceScore ?? null,
        status: 'PENDING',
        createdAt: now,
      });
    }
    if (result !== 'REJECTED' && empId) {
      await recomputeAttendanceDay(db, empId, clientTime.slice(0, 10), siteId);
    }
    await writeAuditLog(user, 'attendance.kiosk.punch', 'attendancePunches', ref.id, null, { empId, siteId, result, flags });
    return { duplicate: false, id: ref.id, ...punchData };
  };

  app.post('/api/attendance/kiosk/punch', requireAuth, async (req, res) => {
    try {
      const rec = await handleKioskRecord(req.user as AuthedUserLike, req.body || {});
      res.status(201).json(rec);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/kiosk/sync', requireAuth, async (req, res) => {
    try {
      const items = Array.isArray(req.body?.punches) ? req.body.punches : [];
      const results = [];
      for (const item of items) {
        results.push(await handleKioskRecord(req.user as AuthedUserLike, item));
      }
      res.json({ ok: true, synced: results.length, results });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Kiosk Projects CRUD
  app.get('/api/attendance/kiosk/projects', requireAuth, async (_req, res) => {
    try {
      const snap = await db.collection('kioskProjects').limit(300).get();
      const projects = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      res.json({ projects });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/kiosk/projects', requireAuth, async (req, res) => {
    try {
      const name = String(req.body?.name || '').trim();
      if (!name) {
        res.status(400).json({ error: 'NAME_REQUIRED', message: 'Project name is required.' });
        return;
      }
      const now = new Date().toISOString();
      const data = { name, status: 'ACTIVE', createdAt: now, updatedAt: now };
      const ref = await db.collection('kioskProjects').add(data);
      await writeAuditLog(req.user as AuthedUserLike, 'attendance.kiosk_project.create', 'kioskProjects', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/attendance/kiosk/projects/:id', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      const ref = db.collection('kioskProjects').doc(id);
      const prev = await ref.get();
      if (!prev.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Project not found.' });
        return;
      }
      const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
      if (typeof req.body?.name === 'string' && req.body.name.trim()) patch.name = req.body.name.trim();
      if (req.body?.status === 'ACTIVE' || req.body?.status === 'SUSPENDED') patch.status = req.body.status;
      await ref.update(patch);
      const next = { id, ...prev.data(), ...patch };
      await writeAuditLog(req.user as AuthedUserLike, 'attendance.kiosk_project.update', 'kioskProjects', id, prev.data() || null, next);
      res.json(next);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.delete('/api/attendance/kiosk/projects/:id', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      const ref = db.collection('kioskProjects').doc(id);
      const prev = await ref.get();
      if (!prev.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Project not found.' });
        return;
      }
      await ref.delete();
      await writeAuditLog(req.user as AuthedUserLike, 'attendance.kiosk_project.delete', 'kioskProjects', id, prev.data() || null, null);
      res.json({ ok: true, id });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Kiosk Workers CRUD
  app.get('/api/attendance/kiosk/workers', requireAuth, async (_req, res) => {
    try {
      const snap = await db.collection('kioskWorkers').limit(500).get();
      const workers = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      res.json({ workers });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/kiosk/workers', requireAuth, async (req, res) => {
    try {
      const name = String(req.body?.name || '').trim();
      if (!name) {
        res.status(400).json({ error: 'NAME_REQUIRED', message: 'Worker name is required.' });
        return;
      }
      const now = new Date().toISOString();
      const data = {
        name,
        nationalId: String(req.body?.nationalId || '').trim(),
        projectName: String(req.body?.projectName || '').trim(),
        siteId: String(req.body?.siteId || '').trim(),
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      const ref = await db.collection('kioskWorkers').add(data);
      await writeAuditLog(req.user as AuthedUserLike, 'attendance.kiosk_worker.create', 'kioskWorkers', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/attendance/kiosk/workers/:id', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      const ref = db.collection('kioskWorkers').doc(id);
      const prev = await ref.get();
      if (!prev.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Worker not found.' });
        return;
      }
      const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
      if (typeof req.body?.name === 'string' && req.body.name.trim()) patch.name = req.body.name.trim();
      if (typeof req.body?.nationalId === 'string') patch.nationalId = req.body.nationalId.trim();
      if (typeof req.body?.projectName === 'string') patch.projectName = req.body.projectName.trim();
      if (typeof req.body?.siteId === 'string') patch.siteId = req.body.siteId.trim();
      if (req.body?.status === 'ACTIVE' || req.body?.status === 'SUSPENDED') patch.status = req.body.status;
      await ref.update(patch);
      const next = { id, ...prev.data(), ...patch };
      await writeAuditLog(req.user as AuthedUserLike, 'attendance.kiosk_worker.update', 'kioskWorkers', id, prev.data() || null, next);
      res.json(next);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.delete('/api/attendance/kiosk/workers/:id', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      const ref = db.collection('kioskWorkers').doc(id);
      const prev = await ref.get();
      if (!prev.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Worker not found.' });
        return;
      }
      await ref.delete();
      await writeAuditLog(req.user as AuthedUserLike, 'attendance.kiosk_worker.delete', 'kioskWorkers', id, prev.data() || null, null);
      res.json({ ok: true, id });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Register (computed days)
  app.get('/api/attendance/days', requireAuth, requireModulePerm('attendance', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const date = String(req.query.date || '');
      const siteId = String(req.query.siteId || '');
      const deptId = String(req.query.deptId || '');
      const jobTypeId = String(req.query.jobTypeId || '');

      const q = date
        ? db.collection('attendanceDays').where('date', '==', date).limit(300)
        : db.collection('attendanceDays').limit(300);
      const snap = await q.get();
      let days = snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
      if (!isSuperAdmin(user) && user.claims.perms?.attendance?.scope === 'own' && user.claims.empId) {
        days = days.filter((d) => d.empId === user.claims.empId);
      }
      if (siteId) days = days.filter((d) => String(d.siteId) === siteId);
      if (deptId) days = days.filter((d) => String(d.deptId) === deptId);
      if (jobTypeId) days = days.filter((d) => String(d.jobTypeId) === jobTypeId);
      res.json({ days });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Reviews Queue
  app.get('/api/attendance/reviews', requireAuth, requireModulePerm('attendance', 'view'), async (req, res) => {
    try {
      const status = String(req.query.status || 'PENDING');
      const snap = await db.collection('attendanceReviews').where('status', '==', status).limit(200).get();
      res.json({ reviews: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/reviews/:id/decide', requireAuth, requireModulePerm('attendance', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const decision = req.body?.decision === 'REJECTED' ? 'REJECTED' : 'APPROVED';
      const reason = String(req.body?.reason || '').trim();
      const ref = db.collection('attendanceReviews').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const r = snap.data()!;
      const now = new Date().toISOString();
      await ref.set({ status: decision, decidedBy: user.uid, decidedAt: now, reason }, { merge: true });
      await db.collection('attendancePunches').doc(String(r.punchId)).set(
        { result: decision === 'APPROVED' ? 'ACCEPTED' : 'REJECTED', reason },
        { merge: true }
      );
      await recomputeAttendanceDay(db, String(r.empId), String(r.date), String(r.siteId || ''));
      await writeAuditLog(user, `attendance.review.${decision.toLowerCase()}`, 'attendanceReviews', id, r, { ...r, status: decision, reason });
      res.json({ ok: true, status: decision });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Corrections, Weather Stoppage, Leave/Mission hooks, Foreman manual entry
  app.get('/api/attendance/corrections', requireAuth, requireModulePerm('attendance', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('attendanceCorrections').limit(200).get();
      res.json({ corrections: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/corrections', requireAuth, requireModulePerm('attendance', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        empId: z.string().min(1).max(128),
        siteId: z.string().max(128).default(''),
        date: z.string().min(8).max(20),
        type: z.enum(['IN', 'OUT', 'MISSING_PUNCH', 'WEATHER_STOPPAGE', 'SITE_CLOSURE', 'MANUAL_ENTRY', 'LEAVE', 'MISSION']),
        requestedTime: z.string().max(40).optional(),
        reason: z.string().min(1).max(500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD', message: 'Reason is required.' });
        return;
      }
      const empSnap = await db.collection('employees').doc(parsed.data.empId).get();
      const emp = empSnap.exists ? empSnap.data()! : {};
      const now = new Date().toISOString();
      const data = {
        ...parsed.data,
        empNameEn: String(emp.nameEn || ''),
        empNameAr: String(emp.nameAr || emp.nameEn || ''),
        status: 'PENDING',
        requestedBy: user.uid,
        createdAt: now,
      };
      const ref = await db.collection('attendanceCorrections').add(data);

      // Leave / Mission / Closure HR quick-mark hook
      if (['LEAVE', 'MISSION', 'WEATHER_STOPPAGE', 'SITE_CLOSURE'].includes(parsed.data.type) && hasPerm(user.claims.perms, 'attendance', 'approve')) {
        const dayStatus = parsed.data.type === 'LEAVE' ? 'LEAVE' : parsed.data.type === 'MISSION' ? 'MISSION' : 'CLOSURE';
        await db.collection('attendanceDays').doc(`${parsed.data.empId}_${parsed.data.date}`).set(
          {
            empId: parsed.data.empId,
            empNo: String(emp.empNo || ''),
            empNameEn: data.empNameEn,
            empNameAr: data.empNameAr,
            date: parsed.data.date,
            siteId: parsed.data.siteId,
            status: dayStatus,
            dayUnits: 1,
            hours: 0,
            lateMin: 0,
            earlyMin: 0,
            overtimeMin: 0,
            locked: false,
            notes: parsed.data.reason,
            updatedAt: now,
          },
          { merge: true }
        );
        await ref.set({ status: 'APPROVED', decidedBy: user.uid, decidedAt: now }, { merge: true });
      }

      await writeAuditLog(user, 'attendance.correction.created', 'attendanceCorrections', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Overtime request & two-step approval (Site Manager -> HR)
  app.get('/api/attendance/overtime', requireAuth, requireModulePerm('attendance', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('attendanceOvertime').limit(200).get();
      res.json({ overtime: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/overtime', requireAuth, requireModulePerm('attendance', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        empId: z.string().min(1).max(128),
        siteId: z.string().max(128).default(''),
        date: z.string().min(8).max(20),
        hours: z.number().positive().max(16),
        rateType: z.enum(['WEEKDAY', 'REST_DAY', 'HOLIDAY']).default('WEEKDAY'),
        reason: z.string().min(1).max(500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const settings = await getSettings(db);
      const mult =
        parsed.data.rateType === 'HOLIDAY'
          ? Number(settings.overtimeHolidayMultiplier || 2)
          : parsed.data.rateType === 'REST_DAY'
          ? Number(settings.overtimeRestDayMultiplier || 1.7)
          : Number(settings.overtimeWeekdayMultiplier || 1.35);
      const empSnap = await db.collection('employees').doc(parsed.data.empId).get();
      const emp = empSnap.exists ? empSnap.data()! : {};
      const now = new Date().toISOString();
      const data = {
        ...parsed.data,
        empNameEn: String(emp.nameEn || ''),
        empNameAr: String(emp.nameAr || emp.nameEn || ''),
        multiplier: mult,
        status: 'PENDING_MANAGER',
        createdAt: now,
      };
      const ref = await db.collection('attendanceOvertime').add(data);
      await writeAuditLog(user, 'attendance.overtime.requested', 'attendanceOvertime', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/overtime/:id/decide', requireAuth, requireModulePerm('attendance', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const decision = req.body?.decision === 'REJECT' ? 'REJECT' : 'APPROVE';
      const ref = db.collection('attendanceOvertime').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const now = new Date().toISOString();
      let patch: Record<string, unknown>;
      if (decision === 'REJECT') {
        patch = { status: 'REJECTED', rejectReason: String(req.body?.reason || ''), hrDecisionBy: user.uid, hrDecisionAt: now };
      } else if (before.status === 'PENDING_MANAGER' && !isHrOrAdmin(user)) {
        patch = { status: 'PENDING_HR', managerDecisionBy: user.uid, managerDecisionAt: now };
      } else {
        patch = { status: 'APPROVED', hrDecisionBy: user.uid, hrDecisionAt: now };
      }
      await ref.set(patch, { merge: true });
      await writeAuditLog(user, `attendance.overtime.${decision.toLowerCase()}`, 'attendanceOvertime', id, before, { ...before, ...patch });
      res.json({ id, ...before, ...patch });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Project Allocations
  app.get('/api/attendance/allocations', requireAuth, requireModulePerm('attendance', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('attendanceAllocations').limit(200).get();
      res.json({ allocations: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/allocations', requireAuth, requireModulePerm('attendance', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        empId: z.string().min(1).max(128),
        date: z.string().min(8).max(20),
        projectCode: z.string().min(1).max(60),
        costCode: z.string().min(1).max(60),
        hours: z.number().positive().max(24),
        notes: z.string().max(300).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const data = { ...parsed.data, createdBy: user.uid, createdAt: new Date().toISOString() };
      const ref = await db.collection('attendanceAllocations').add(data);
      await writeAuditLog(user, 'attendance.allocation.created', 'attendanceAllocations', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Periods (close guard: no pending reviews; adjust closed periods with audit log)
  app.get('/api/attendance/periods', requireAuth, requireModulePerm('attendance', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('attendancePeriods').limit(100).get();
      res.json({ periods: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/periods/:id/close', requireAuth, requireModulePerm('attendance', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const ref = db.collection('attendancePeriods').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const period = snap.data()!;
      const revSnap = await db.collection('attendanceReviews').where('status', '==', 'PENDING').get();
      const blocking = revSnap.docs.filter((d) => {
        const dt = String(d.data().date || '');
        return dt >= String(period.startDate) && dt <= String(period.endDate);
      });
      if (blocking.length > 0) {
        res.status(400).json({
          error: 'PENDING_REVIEWS',
          message: `Cannot close period: ${blocking.length} pending review(s) remain.`,
        });
        return;
      }
      const now = new Date().toISOString();
      await ref.set({ status: 'CLOSED', closedBy: user.uid, closedAt: now }, { merge: true });
      const daysSnap = await db.collection('attendanceDays').limit(500).get();
      const batch = db.batch();
      for (const d of daysSnap.docs) {
        const dt = String(d.data().date || '');
        if (dt >= String(period.startDate) && dt <= String(period.endDate)) {
          batch.set(d.ref, { locked: true, periodId: id }, { merge: true });
        }
      }
      await batch.commit();
      await writeAuditLog(user, 'attendance.period.closed', 'attendancePeriods', id, period, { ...period, status: 'CLOSED' });
      res.json({ ok: true, status: 'CLOSED' });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/periods/:id/adjust', requireAuth, requireModulePerm('attendance', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const { empId, date, field, newValue, reason } = req.body || {};
      if (!empId || !date || !field || !reason) {
        res.status(400).json({ error: 'INVALID_PAYLOAD', message: 'empId, date, field, newValue, and reason are required.' });
        return;
      }
      const periodRef = db.collection('attendancePeriods').doc(id);
      const periodSnap = await periodRef.get();
      if (!periodSnap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const dayRef = db.collection('attendanceDays').doc(`${empId}_${date}`);
      const daySnap = await dayRef.get();
      const oldValue = daySnap.exists ? daySnap.data()?.[field] : null;
      const now = new Date().toISOString();
      await dayRef.set({ [field]: newValue, updatedAt: now }, { merge: true });
      const existingAdj = Array.isArray(periodSnap.data()?.adjustments) ? periodSnap.data()!.adjustments : [];
      const adjEntry = { empId, date, field, oldValue: oldValue ?? null, newValue, reason, by: user.uid, at: now };
      await periodRef.set({ adjustments: [...existingAdj, adjEntry] }, { merge: true });
      await writeAuditLog(user, 'attendance.period.adjusted', 'attendancePeriods', id, { [field]: oldValue }, adjEntry);
      res.json({ ok: true, adjustment: adjEntry });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Payroll Export JSON (client converts to XLSX cleanly)
  app.get('/api/attendance/export', requireAuth, requireModulePerm('attendance', 'export'), async (req, res) => {
    try {
      const start = String(req.query.start || '');
      const end = String(req.query.end || '');
      const snap = await db.collection('attendanceDays').limit(1000).get();
      let rows = snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
      if (start) rows = rows.filter((r) => String(r.date) >= start);
      if (end) rows = rows.filter((r) => String(r.date) <= end);
      res.json({ rows });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Settings + Selfie Retention Cleanup
  app.get('/api/attendance/settings', requireAuth, requireModulePerm('attendance', 'view'), async (_req, res) => {
    try {
      const settings = await getSettings(db);
      res.json({ settings });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.put('/api/attendance/settings', requireAuth, requireModulePerm('attendance', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const ref = db.collection('attendanceSettings').doc('default');
      const before = (await ref.get()).data() || null;
      const after = { ...DEFAULT_ATTENDANCE_SETTINGS, ...(before || {}), ...req.body, updatedAt: new Date().toISOString() };
      await ref.set(after, { merge: true });
      await writeAuditLog(user, 'attendance.settings.updated', 'attendanceSettings', 'default', before, after);
      res.json(after);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/attendance/cleanup', requireAuth, requireModulePerm('attendance', 'edit'), async (req, res) => {
    try {
      const today = todayIso();
      const snap = await db.collection('attendancePunches').limit(500).get();
      const batch = db.batch();
      let cleaned = 0;
      for (const d of snap.docs) {
        const p = d.data();
        if (p.selfieUrl && p.selfieExpiresAt && String(p.selfieExpiresAt) < today) {
          batch.set(d.ref, { selfieUrl: '' }, { merge: true });
          cleaned++;
        }
      }
      if (cleaned > 0) await batch.commit();
      await writeAuditLog(req.user as AuthedUserLike, 'attendance.cleanup.selfies', 'attendancePunches', 'batch', null, { cleaned });
      res.json({ ok: true, cleaned });
    } catch (err) {
      handleServerError(res, err);
    }
  });
}
