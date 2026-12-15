import type { Express, Request, Response, NextFunction } from 'express';
import type { Firestore } from 'firebase-admin/firestore';

type AnyDoc = Record<string, any>;

export interface AuthedUserLike {
  uid: string;
  email: string;
  claims: {
    empId?: string;
    roles?: string[];
    perms?: Record<string, Record<string, any>>;
  };
}

export interface ShiftsRouteDeps {
  db: Firestore;
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
  requireModulePerm: (moduleKey: string, action: any) => (req: Request, res: Response, next: NextFunction) => void;
  hasPerm: (perms: any, moduleKey: string, action: any) => boolean;
  writeAuditLog: (
    user: AuthedUserLike,
    action: string,
    entity: string,
    entityId: string,
    before: AnyDoc | null,
    after: AnyDoc | null
  ) => Promise<void>;
  handleServerError: (res: Response, err: unknown) => void;
}

const DEFAULT_SHIFT_SETTINGS = {
  publishLeadDays: 7,
  lockWindowHours: 24,
  swapExpiryHours: 48,
  licenceReminderDays: 30,
  defaultHourlyRate: 60,
  nightPremiumRate: 1.35,
  restDayPremiumRate: 2.0,
  overtimePremiumRate: 1.5,
  weeklyHoursStandard: 48,
  timezone: 'Africa/Cairo',
  weatherAlertNote: '',
};

const STARTER_TEMPLATES = [
  { id: 'st_day', code: 'DAY-8', nameEn: 'Day Shift (8h)', nameAr: 'وردية نهارية (8 س)', category: 'DAY', startTime: '07:00', endTime: '15:30', crossesMidnight: false, breakMinutes: 30, graceMinutes: 10, paidHours: 8, nightPremium: false, restDayPremium: false, premiumMultiplier: 1.0, color: '#0F766E', active: true },
  { id: 'st_afternoon', code: 'AFT-8', nameEn: 'Afternoon Shift (8h)', nameAr: 'وردية مسائية (8 س)', category: 'DAY', startTime: '14:00', endTime: '22:30', crossesMidnight: false, breakMinutes: 30, graceMinutes: 10, paidHours: 8, nightPremium: false, restDayPremium: false, premiumMultiplier: 1.0, color: '#2563EB', active: true },
  { id: 'st_night', code: 'NGT-8', nameEn: 'Night Shift (8h)', nameAr: 'وردية ليلية (8 س)', category: 'NIGHT', startTime: '22:00', endTime: '06:30', crossesMidnight: true, breakMinutes: 30, graceMinutes: 10, paidHours: 8, nightPremium: true, restDayPremium: false, premiumMultiplier: 1.35, color: '#4338CA', active: true },
  { id: 'st_12_day', code: 'D12', nameEn: '12-Hour Day Continuous', nameAr: 'وردية 12 ساعة نهارية', category: 'CONT_12H', startTime: '07:00', endTime: '19:00', crossesMidnight: false, breakMinutes: 60, graceMinutes: 15, paidHours: 11, nightPremium: false, restDayPremium: false, premiumMultiplier: 1.0, color: '#0D9488', active: true },
  { id: 'st_12_night', code: 'N12', nameEn: '12-Hour Night Continuous', nameAr: 'وردية 12 ساعة ليلية', category: 'CONT_12H', startTime: '19:00', endTime: '07:00', crossesMidnight: true, breakMinutes: 60, graceMinutes: 15, paidHours: 11, nightPremium: true, restDayPremium: false, premiumMultiplier: 1.35, color: '#3730A3', active: true },
  { id: 'st_split', code: 'SPL-8', nameEn: 'Split Shift (Site Peak)', nameAr: 'وردية مقسمة (ذروة الموقع)', category: 'SPLIT', startTime: '06:00', endTime: '10:00', splitSecondStart: '16:00', splitSecondEnd: '20:00', crossesMidnight: false, breakMinutes: 0, graceMinutes: 10, paidHours: 8, nightPremium: false, restDayPremium: false, premiumMultiplier: 1.0, color: '#D97706', active: true },
  { id: 'st_flex', code: 'FLX-8', nameEn: 'Flexible Office/Site (8h)', nameAr: 'وردية مرنة (8 س)', category: 'FLEXIBLE', startTime: '09:00', endTime: '17:30', crossesMidnight: false, breakMinutes: 30, graceMinutes: 30, paidHours: 8, nightPremium: false, restDayPremium: false, premiumMultiplier: 1.0, color: '#059669', active: true },
  { id: 'st_24h', code: 'C24', nameEn: '24-Hour Standby Continuous', nameAr: 'مناوبة 24 ساعة مستمرة', category: 'CONT_24H', startTime: '07:00', endTime: '07:00', crossesMidnight: true, breakMinutes: 120, graceMinutes: 15, paidHours: 22, nightPremium: true, restDayPremium: false, premiumMultiplier: 1.5, color: '#7C3AED', active: true },
];

const STARTER_PATTERNS = [
  {
    id: 'sp_5_2',
    code: '5/2-STD',
    nameEn: '5 On / 2 Off (Sun–Thu)',
    nameAr: '5 أيام عمل / يومين راحة',
    cycleDays: 7,
    anchorDate: '2026-01-04', // Sunday
    days: [
      { dayIndex: 0, kind: 'SHIFT', templateId: 'st_day' },
      { dayIndex: 1, kind: 'SHIFT', templateId: 'st_day' },
      { dayIndex: 2, kind: 'SHIFT', templateId: 'st_day' },
      { dayIndex: 3, kind: 'SHIFT', templateId: 'st_day' },
      { dayIndex: 4, kind: 'SHIFT', templateId: 'st_day' },
      { dayIndex: 5, kind: 'OFF' },
      { dayIndex: 6, kind: 'OFF' },
    ],
    active: true,
    notes: 'Standard office / supervision week.',
  },
  {
    id: 'sp_6_1',
    code: '6/1-SITE',
    nameEn: '6 On / 1 Off (Fri Rest)',
    nameAr: '6 أيام عمل / الجمعة راحة',
    cycleDays: 7,
    anchorDate: '2026-01-03', // Saturday
    days: [
      { dayIndex: 0, kind: 'SHIFT', templateId: 'st_day' },
      { dayIndex: 1, kind: 'SHIFT', templateId: 'st_day' },
      { dayIndex: 2, kind: 'SHIFT', templateId: 'st_day' },
      { dayIndex: 3, kind: 'SHIFT', templateId: 'st_day' },
      { dayIndex: 4, kind: 'SHIFT', templateId: 'st_day' },
      { dayIndex: 5, kind: 'SHIFT', templateId: 'st_day' },
      { dayIndex: 6, kind: 'OFF' },
    ],
    active: true,
    notes: 'Standard construction site cycle.',
  },
  {
    id: 'sp_4_4',
    code: '4/4-12H',
    nameEn: '4 On / 4 Off (12h Day/Night)',
    nameAr: '4 عمل / 4 راحة (12 ساعة)',
    cycleDays: 8,
    anchorDate: '2026-01-01',
    days: [
      { dayIndex: 0, kind: 'SHIFT', templateId: 'st_12_day' },
      { dayIndex: 1, kind: 'SHIFT', templateId: 'st_12_day' },
      { dayIndex: 2, kind: 'SHIFT', templateId: 'st_12_night' },
      { dayIndex: 3, kind: 'SHIFT', templateId: 'st_12_night' },
      { dayIndex: 4, kind: 'OFF' },
      { dayIndex: 5, kind: 'OFF' },
      { dayIndex: 6, kind: 'OFF' },
      { dayIndex: 7, kind: 'OFF' },
    ],
    active: true,
    notes: 'Continuous plant/tunnel crew.',
  },
  {
    id: 'sp_21_7',
    code: '21/7-ROT',
    nameEn: '21 On / 7 Off (Remote Rotation + Travel)',
    nameAr: '21 عمل / 7 راحة (تناوب مواقع بعيدة + سفر)',
    cycleDays: 28,
    anchorDate: '2026-01-01',
    days: [
      { dayIndex: 0, kind: 'TRAVEL' },
      ...Array.from({ length: 19 }, (_, i) => ({ dayIndex: i + 1, kind: 'SHIFT', templateId: 'st_12_day' })),
      { dayIndex: 20, kind: 'TRAVEL' },
      ...Array.from({ length: 7 }, (_, i) => ({ dayIndex: i + 21, kind: 'OFF' })),
    ],
    active: true,
    notes: 'Remote site rotation with travel days.',
  },
];

const STARTER_RULES = [
  { id: 'sr_max_day', code: 'MAX_DAY_12H', nameEn: 'Max Hours Per Day (Placeholder)', nameAr: 'الحد الأقصى لساعات اليوم (مبدئي)', kind: 'MAX_HOURS_DAY', threshold: 12, severity: 'BLOCK', active: true, note: 'HR must verify against applicable labor law.' },
  { id: 'sr_max_week', code: 'MAX_WK_60H', nameEn: 'Max Hours Per Week (Placeholder)', nameAr: 'الحد الأقصى لساعات الأسبوع (مبدئي)', kind: 'MAX_HOURS_WEEK', threshold: 60, severity: 'WARN', active: true, note: 'Includes overtime ceiling — verify against labor law.' },
  { id: 'sr_min_rest', code: 'MIN_REST_11H', nameEn: 'Min Rest Between Shifts (Placeholder)', nameAr: 'الحد الأدنى للراحة بين الورديات (مبدئي)', kind: 'MIN_REST_HOURS', threshold: 11, severity: 'WARN', active: true, note: 'Minimum rest gap between consecutive shifts.' },
  { id: 'sr_max_consec', code: 'MAX_CONSEC_6D', nameEn: 'Max Consecutive Working Days', nameAr: 'أقصى أيام عمل متتالية', kind: 'MAX_CONSECUTIVE_DAYS', threshold: 6, severity: 'WARN', active: true, note: 'Verify remote rotation exemptions.' },
  { id: 'sr_max_night', code: 'MAX_NIGHT_5', nameEn: 'Max Consecutive Night Shifts', nameAr: 'أقصى ورديات ليلية متتالية', kind: 'MAX_NIGHT_CONSECUTIVE', threshold: 5, severity: 'WARN', active: true, note: 'Fatigue control for night crews.' },
  { id: 'sr_licence', code: 'REQ_LICENCE', nameEn: 'Valid Trade Licence Required', nameAr: 'اشتراط رخصة مهنية سارية', kind: 'REQUIRE_LICENCE', threshold: 1, severity: 'WARN', active: true, note: 'Warns if assigned employee lacks verified unexpired certificate for trade.' },
  { id: 'sr_restricted', code: 'NO_NIGHT_RESTR', nameEn: 'Restricted Duty: No Night Shift', nameAr: 'قيود طبية/خاصة: منع العمل الليلي', kind: 'RESTRICTED_NO_NIGHT', threshold: 1, severity: 'BLOCK', active: true, note: 'Blocks minors, pregnancy, or medical restriction from night shifts.' },
];

const STARTER_SEASONS = [
  { id: 'ssn_ramadan', code: 'RAMADAN', nameEn: 'Ramadan Hours', nameAr: 'مواعيد شهر رمضان', kind: 'RAMADAN', startDate: '2026-02-18', endDate: '2026-03-19', siteIds: [], reducedHoursDelta: -2, overrideStartTime: '09:00', overrideEndTime: '15:00', active: false },
  { id: 'ssn_summer', code: 'SUMMER', nameEn: 'Summer Heat Shift', nameAr: 'مواعيد الصيف (الحرارة)', kind: 'SUMMER', startDate: '2026-06-01', endDate: '2026-09-15', siteIds: [], reducedHoursDelta: 0, overrideStartTime: '06:00', overrideEndTime: '14:30', active: false },
];

// --- Utility helpers ---
function isHrOrAdmin(user: AuthedUserLike): boolean {
  const roles = user.claims?.roles || [];
  return (
    roles.includes('super_admin') ||
    roles.includes('hr_manager') ||
    user.claims?.perms?.shifts?.scope === 'all'
  );
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(iso: string, delta: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  const da = new Date(`${a}T00:00:00Z`).getTime();
  const db = new Date(`${b}T00:00:00Z`).getTime();
  return Math.round((db - da) / 86_400_000);
}

function timeToMin(hhmm: string): number {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function dateTimeToEpochMin(date: string, hhmm: string): number {
  const base = Math.floor(new Date(`${date}T00:00:00Z`).getTime() / 60_000);
  return base + timeToMin(hhmm);
}

function shiftWindowEpochMin(date: string, tpl: AnyDoc): { start: number; end: number } {
  const start = dateTimeToEpochMin(date, String(tpl.startTime || '07:00'));
  let end = dateTimeToEpochMin(date, String(tpl.endTime || '15:00'));
  if (tpl.crossesMidnight || end <= start) end += 1440;
  return { start, end };
}

function windowsOverlap(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end;
}

async function getSettings(db: Firestore): Promise<AnyDoc> {
  const snap = await db.collection('shiftSettings').doc('global').get();
  return { ...DEFAULT_SHIFT_SETTINGS, ...(snap.exists ? snap.data() : {}) };
}

async function notifyUsers(db: Firestore, empIds: string[], titleEn: string, titleAr: string, bodyEn: string, route = '/shifts/my') {
  const unique = Array.from(new Set(empIds.filter(Boolean)));
  const now = new Date().toISOString();
  const batch = db.batch();
  for (const empId of unique.slice(0, 100)) {
    const ref = db.collection('notifications').doc();
    batch.set(ref, {
      empId,
      titleEn,
      titleAr,
      bodyEn,
      route,
      read: false,
      createdAt: now,
    });
  }
  if (unique.length > 0) await batch.commit().catch(() => {});
}

// =========================================================================
// EXPORTED: removeFutureShiftAssignments (called on Employee Termination)
// =========================================================================
export async function removeFutureShiftAssignments(db: Firestore, empId: string, fromDate?: string): Promise<number> {
  const cutoff = fromDate || todayIso();
  const snap = await db.collection('shiftAssignments').where('empId', '==', empId).get();
  const batch = db.batch();
  let removed = 0;
  for (const doc of snap.docs) {
    const d = doc.data();
    if (String(d.date || '') >= cutoff && d.status !== 'CANCELLED') {
      batch.delete(doc.ref);
      removed++;
    }
  }
  if (removed > 0) await batch.commit();
  return removed;
}

// =========================================================================
// EXPORTED: resolveShift(db, empId, date)
// Precedence: LEAVE -> SWAP -> MANUAL -> ROSTER (PUBLISHED/LOCKED) -> PATTERN -> DEFAULT
// =========================================================================
export async function resolveShift(db: Firestore, empId: string, date: string): Promise<AnyDoc> {
  // 1) Approved leave check (Time Off integration)
  try {
    const leaveSnap = await db.collection('leaveRequests').where('empId', '==', empId).get();
    const activeLeave = leaveSnap.docs.find((d) => {
      const lv = d.data();
      if (!['APPROVED', 'IN_PROGRESS', 'COMPLETED'].includes(String(lv.status || ''))) return false;
      return String(lv.startDate || '') <= date && date <= String(lv.endDate || '');
    });
    if (activeLeave) {
      return {
        empId,
        date,
        source: 'LEAVE',
        hasShift: false,
        reason: `Approved leave (${activeLeave.data()?.typeCode || activeLeave.data()?.typeNameEn || 'LEAVE'})`,
      };
    }
  } catch {
    // Time Off collection optional
  }

  // Helper: apply active seasonal profile to template info
  const applySeason = async (base: AnyDoc, siteId?: string): Promise<AnyDoc> => {
    try {
      const sSnap = await db.collection('shiftSeasons').where('active', '==', true).get();
      const hit = sSnap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
        .find((s) => {
          if (String(s.startDate || '') > date || String(s.endDate || '') < date) return false;
          if (Array.isArray(s.siteIds) && s.siteIds.length > 0 && siteId && !s.siteIds.includes(siteId)) return false;
          return true;
        });
      if (!hit) return base;
      const reduced = Number(hit.reducedHoursDelta || 0);
      return {
        ...base,
        startTime: hit.overrideStartTime || base.startTime,
        endTime: hit.overrideEndTime || base.endTime,
        paidHours: Math.max(1, Number(base.paidHours || 8) + reduced),
        seasonApplied: hit.nameEn || hit.code,
      };
    } catch {
      return base;
    }
  };

  // Load templates map
  const tplSnap = await db.collection('shiftTemplates').get();
  const tplMap = new Map<string, AnyDoc>();
  tplSnap.docs.forEach((d) => tplMap.set(d.id, { id: d.id, ...(d.data() as AnyDoc) }));

  // 2, 3, 4) Explicit shiftAssignments document (`${empId}_${date}`)
  const assignSnap = await db.collection('shiftAssignments').doc(`${empId}_${date}`).get();
  if (assignSnap.exists) {
    const a = assignSnap.data() as AnyDoc;
    if (a.status !== 'CANCELLED') {
      if (a.kind === 'OFF' || a.kind === 'TRAVEL') {
        return {
          empId,
          date,
          source: a.kind,
          hasShift: false,
          siteId: a.siteId,
          crewId: a.crewId,
          reason: a.kind === 'TRAVEL' ? 'Travel day' : 'Scheduled day off',
        };
      }
      const tpl = tplMap.get(String(a.templateId || ''));
      if (tpl) {
        const src: string =
          a.source === 'SWAP'
            ? 'SWAP'
            : a.source === 'MANUAL' || a.source === 'OPEN'
              ? 'MANUAL'
              : 'ROSTER';
        return applySeason(
          {
            empId,
            date,
            source: src,
            hasShift: a.status !== 'WEATHER_STOP',
            reason: a.status === 'WEATHER_STOP' ? 'Stopped due to weather contingency' : undefined,
            siteId: a.siteId,
            crewId: a.crewId,
            trade: a.trade,
            templateId: tpl.id,
            templateCode: tpl.code,
            templateNameEn: tpl.nameEn,
            templateNameAr: tpl.nameAr,
            startTime: tpl.startTime,
            endTime: tpl.endTime,
            crossesMidnight: Boolean(tpl.crossesMidnight),
            breakMinutes: Number(tpl.breakMinutes || 0),
            graceMinutes: Number(tpl.graceMinutes ?? 10),
            paidHours: Number(tpl.paidHours || 8),
            nightPremium: Boolean(tpl.nightPremium),
            restDayPremium: Boolean(tpl.restDayPremium),
            premiumMultiplier: Number(tpl.premiumMultiplier || 1),
            color: tpl.color || '#0F766E',
          },
          String(a.siteId || '')
        );
      }
    }
  }

  // 5) Rotation pattern from employee's crew
  try {
    const crewSnap = await db.collection('shiftCrews').where('active', '==', true).get();
    const crew = crewSnap.docs
      .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
      .find((c) => Array.isArray(c.memberEmpIds) && c.memberEmpIds.includes(empId) && c.patternId);
    if (crew) {
      const pSnap = await db.collection('shiftPatterns').doc(String(crew.patternId)).get();
      if (pSnap.exists) {
        const pat = pSnap.data() as AnyDoc;
        const cycle = Math.max(1, Number(pat.cycleDays || 7));
        const offset = Number(crew.patternOffset || 0);
        const diff = daysBetween(String(pat.anchorDate || date), date) + offset;
        const idx = ((diff % cycle) + cycle) % cycle;
        const slot = (pat.days || []).find((d: AnyDoc) => Number(d.dayIndex) === idx);
        if (slot) {
          if (slot.kind === 'OFF' || slot.kind === 'TRAVEL') {
            return { empId, date, source: slot.kind, hasShift: false, siteId: crew.homeSiteId, crewId: crew.id };
          }
          const tpl = tplMap.get(String(slot.templateId || ''));
          if (tpl) {
            return applySeason(
              {
                empId,
                date,
                source: 'PATTERN',
                hasShift: true,
                siteId: crew.homeSiteId,
                crewId: crew.id,
                templateId: tpl.id,
                templateCode: tpl.code,
                templateNameEn: tpl.nameEn,
                templateNameAr: tpl.nameAr,
                startTime: tpl.startTime,
                endTime: tpl.endTime,
                crossesMidnight: Boolean(tpl.crossesMidnight),
                breakMinutes: Number(tpl.breakMinutes || 0),
                graceMinutes: Number(tpl.graceMinutes ?? 10),
                paidHours: Number(tpl.paidHours || 8),
                nightPremium: Boolean(tpl.nightPremium),
                restDayPremium: Boolean(tpl.restDayPremium),
                premiumMultiplier: Number(tpl.premiumMultiplier || 1),
                color: tpl.color || '#0F766E',
              },
              String(crew.homeSiteId || '')
            );
          }
        }
      }
    }
  } catch {
    // Pattern lookup optional
  }

  // 6) Fallback to Attendance default schedule
  try {
    const schedSnap = await db.collection('attendanceSchedules').where('active', '==', true).limit(1).get();
    if (!schedSnap.empty) {
      const s = schedSnap.docs[0].data() as AnyDoc;
      return applySeason({
        empId,
        date,
        source: 'DEFAULT',
        hasShift: true,
        templateCode: String(s.code || 'DEF'),
        templateNameEn: String(s.nameEn || 'Default Schedule'),
        templateNameAr: String(s.nameAr || 'الجدول الافتراضي'),
        startTime: String(s.startTime || '09:00'),
        endTime: String(s.endTime || '17:00'),
        crossesMidnight: false,
        breakMinutes: Number(s.breakMinutes ?? 30),
        graceMinutes: Number(s.graceMinutes ?? 10),
        paidHours: Number(s.fullDayHours ?? 8),
        nightPremium: false,
        restDayPremium: false,
        premiumMultiplier: 1,
        color: '#64748B',
      });
    }
  } catch {
    // Attendance schedule optional
  }

  return {
    empId,
    date,
    source: 'DEFAULT',
    hasShift: true,
    startTime: '09:00',
    endTime: '17:00',
    crossesMidnight: false,
    breakMinutes: 30,
    graceMinutes: 10,
    paidHours: 8,
    nightPremium: false,
    restDayPremium: false,
    premiumMultiplier: 1,
    color: '#64748B',
  };
}

// =========================================================================
// Rule & Overlap Validation Helper
// =========================================================================
async function validateAssignment(
  db: Firestore,
  empId: string,
  date: string,
  templateId: string,
  kind: 'SHIFT' | 'OFF' | 'TRAVEL',
  trade?: string
): Promise<{ blocks: string[]; warns: string[] }> {
  const blocks: string[] = [];
  const warns: string[] = [];
  if (kind !== 'SHIFT' || !templateId) return { blocks, warns };

  // Check approved leave conflict
  try {
    const leaveSnap = await db.collection('leaveRequests').where('empId', '==', empId).get();
    const onLeave = leaveSnap.docs.find((d) => {
      const lv = d.data();
      return ['APPROVED', 'IN_PROGRESS', 'COMPLETED'].includes(String(lv.status || '')) && lv.startDate <= date && date <= lv.endDate;
    });
    if (onLeave) {
      blocks.push(`Employee is on approved leave on ${date}.`);
    }
  } catch {
    // Ignore if Time Off empty
  }

  const tplSnap = await db.collection('shiftTemplates').doc(templateId).get();
  if (!tplSnap.exists) {
    blocks.push('Shift template not found.');
    return { blocks, warns };
  }
  const tpl = tplSnap.data() as AnyDoc;
  const targetWin = shiftWindowEpochMin(date, tpl);

  // Load rules
  const rulesSnap = await db.collection('shiftRules').where('active', '==', true).get();
  const rules = rulesSnap.docs.map((d) => d.data() as AnyDoc);

  // Load templates map + surrounding assignments (-7 to +2 days)
  const [tplsSnap, empAssignSnap, skillsSnap] = await Promise.all([
    db.collection('shiftTemplates').get(),
    db.collection('shiftAssignments').where('empId', '==', empId).get(),
    db.collection('shiftEmpSkills').where('empId', '==', empId).get(),
  ]);
  const tplMap = new Map<string, AnyDoc>();
  tplsSnap.docs.forEach((d) => tplMap.set(d.id, d.data() as AnyDoc));

  const others = empAssignSnap.docs
    .map((d) => d.data() as AnyDoc)
    .filter((a) => a.date !== date && a.kind === 'SHIFT' && a.status !== 'CANCELLED' && a.status !== 'WEATHER_STOP');

  // Check overlap across adjacent dates (catches crossesMidnight)
  for (const a of others) {
    const diff = Math.abs(daysBetween(String(a.date), date));
    if (diff > 1) continue;
    const otherTpl = tplMap.get(String(a.templateId || ''));
    if (!otherTpl) continue;
    const otherWin = shiftWindowEpochMin(String(a.date), otherTpl);
    if (windowsOverlap(targetWin, otherWin)) {
      blocks.push(`Overlaps with shift on ${a.date} (${otherTpl.code || otherTpl.startTime}–${otherTpl.endTime}).`);
    }
    const minRestRule = rules.find((r) => r.kind === 'MIN_REST_HOURS');
    if (minRestRule) {
      const restMin = otherWin.end <= targetWin.start ? targetWin.start - otherWin.end : targetWin.end <= otherWin.start ? otherWin.start - targetWin.end : 9999;
      if (restMin < Number(minRestRule.threshold || 11) * 60) {
        const msg = `Rest gap ${(restMin / 60).toFixed(1)}h < minimum ${minRestRule.threshold}h (${a.date}).`;
        if (minRestRule.severity === 'BLOCK') blocks.push(msg);
        else warns.push(msg);
      }
    }
  }

  // Max hours per day
  const maxDayRule = rules.find((r) => r.kind === 'MAX_HOURS_DAY');
  if (maxDayRule && Number(tpl.paidHours || 0) > Number(maxDayRule.threshold || 12)) {
    const msg = `Shift ${tpl.paidHours}h exceeds max daily ${maxDayRule.threshold}h.`;
    if (maxDayRule.severity === 'BLOCK') blocks.push(msg);
    else warns.push(msg);
  }

  // Max hours per week
  const maxWeekRule = rules.find((r) => r.kind === 'MAX_HOURS_WEEK');
  if (maxWeekRule) {
    const weekStart = addDays(date, -6);
    let totalH = Number(tpl.paidHours || 0);
    for (const a of others) {
      if (String(a.date) >= weekStart && String(a.date) <= date) {
        totalH += Number(tplMap.get(String(a.templateId || ''))?.paidHours || 0);
      }
    }
    if (totalH > Number(maxWeekRule.threshold || 60)) {
      const msg = `Weekly hours ${totalH}h exceed limit ${maxWeekRule.threshold}h.`;
      if (maxWeekRule.severity === 'BLOCK') blocks.push(msg);
      else warns.push(msg);
    }
  }

  // Max consecutive working days
  const consecRule = rules.find((r) => r.kind === 'MAX_CONSECUTIVE_DAYS');
  if (consecRule) {
    const workedDates = new Set(others.map((a) => String(a.date)));
    workedDates.add(date);
    let streak = 1;
    let d = addDays(date, -1);
    while (workedDates.has(d)) { streak++; d = addDays(d, -1); }
    d = addDays(date, 1);
    while (workedDates.has(d)) { streak++; d = addDays(d, 1); }
    if (streak > Number(consecRule.threshold || 6)) {
      const msg = `Consecutive working days (${streak}) exceed limit ${consecRule.threshold}.`;
      if (consecRule.severity === 'BLOCK') blocks.push(msg);
      else warns.push(msg);
    }
  }

  // Restricted duty + night shifts
  const skills = skillsSnap.docs.map((d) => d.data() as AnyDoc);
  const restricted = skills.find((s) => s.restrictedDuty && s.restrictedDuty !== '');
  const restrRule = rules.find((r) => r.kind === 'RESTRICTED_NO_NIGHT');
  if (restrRule && restricted && tpl.nightPremium) {
    const msg = `Restricted duty (${restricted.restrictedDuty}) cannot work night shifts.`;
    if (restrRule.severity === 'BLOCK') blocks.push(msg);
    else warns.push(msg);
  }

  // Licence check
  const licRule = rules.find((r) => r.kind === 'REQUIRE_LICENCE');
  if (licRule && trade) {
    const hasValid = skills.some(
      (s) =>
        String(s.trade || '').toLowerCase() === trade.toLowerCase() &&
        (!s.expiryDate || String(s.expiryDate) >= date)
    );
    if (!hasValid) {
      const msg = `Missing valid licence/certificate for trade "${trade}".`;
      if (licRule.severity === 'BLOCK') blocks.push(msg);
      else warns.push(msg);
    }
  }

  return { blocks, warns };
}

// =========================================================================
// ROUTE REGISTRATION
// =========================================================================
export function registerShiftsRoutes(app: Express, deps: ShiftsRouteDeps) {
  const { db, requireAuth, requireModulePerm, writeAuditLog, handleServerError } = deps;

  // --- Resolve Shift (consumed by Attendance & external integrations) ---
  app.get('/api/shifts/resolve', requireAuth, async (req, res) => {
    try {
      const empId = String(req.query.empId || (req.user as AuthedUserLike).claims?.empId || '');
      const date = String(req.query.date || todayIso());
      if (!empId) {
        res.status(400).json({ error: 'EMP_REQUIRED', message: 'empId is required.' });
        return;
      }
      const resolved = await resolveShift(db, empId, date);
      res.json({ shift: resolved });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Seed starter data ---
  app.post('/api/shifts/seed', requireAuth, requireModulePerm('shifts', 'edit'), async (req, res) => {
    try {
      const now = new Date().toISOString();
      const batch = db.batch();
      for (const t of STARTER_TEMPLATES) {
        batch.set(db.collection('shiftTemplates').doc(t.id), { ...t, updatedAt: now }, { merge: true });
      }
      for (const p of STARTER_PATTERNS) {
        batch.set(db.collection('shiftPatterns').doc(p.id), { ...p, updatedAt: now }, { merge: true });
      }
      for (const r of STARTER_RULES) {
        batch.set(db.collection('shiftRules').doc(r.id), { ...r, updatedAt: now }, { merge: true });
      }
      for (const s of STARTER_SEASONS) {
        batch.set(db.collection('shiftSeasons').doc(s.id), { ...s, updatedAt: now }, { merge: true });
      }
      batch.set(db.collection('shiftSettings').doc('global'), { ...DEFAULT_SHIFT_SETTINGS, updatedAt: now }, { merge: true });
      await batch.commit();
      await writeAuditLog(req.user as AuthedUserLike, 'shifts.seed', 'shiftSettings', 'global', null, { templates: STARTER_TEMPLATES.length, patterns: STARTER_PATTERNS.length, rules: STARTER_RULES.length });
      res.json({ ok: true, templates: STARTER_TEMPLATES.length, patterns: STARTER_PATTERNS.length, rules: STARTER_RULES.length, seasons: STARTER_SEASONS.length });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Dashboard ---
  app.get('/api/shifts/dashboard', requireAuth, requireModulePerm('shifts', 'view'), async (_req, res) => {
    try {
      const today = todayIso();
      const end7 = addDays(today, 6);
      const [assignSnap, demandSnap, swapsSnap, rostersSnap, openSnap, skillsSnap, sitesSnap] = await Promise.all([
        db.collection('shiftAssignments').where('date', '>=', today).where('date', '<=', end7).limit(500).get().catch(() => ({ docs: [] as any[] })),
        db.collection('shiftDemand').where('date', '>=', today).where('date', '<=', end7).limit(300).get().catch(() => ({ docs: [] as any[] })),
        db.collection('shiftSwaps').where('status', 'in', ['REQUESTED', 'PEER_ACCEPTED', 'MANAGER_APPROVED']).limit(200).get().catch(() => ({ docs: [] as any[] })),
        db.collection('shiftRosters').where('status', 'in', ['DRAFT', 'REVIEW']).limit(100).get().catch(() => ({ docs: [] as any[] })),
        db.collection('shiftOpenShifts').where('status', '==', 'OPEN').limit(100).get().catch(() => ({ docs: [] as any[] })),
        db.collection('shiftEmpSkills').limit(300).get().catch(() => ({ docs: [] as any[] })),
        db.collection('attendanceSites').limit(100).get().catch(() => ({ docs: [] as any[] })),
      ]);

      const assigns = assignSnap.docs.map((d: any) => d.data() as AnyDoc).filter((a) => a.kind === 'SHIFT' && a.status !== 'CANCELLED');
      const demands = demandSnap.docs.map((d: any) => d.data() as AnyDoc);
      const sites = sitesSnap.docs.map((d: any) => ({ id: d.id, ...(d.data() as AnyDoc) }));

      const requiredTotal = demands.reduce((s, d) => s + Number(d.requiredCount || 0), 0);
      const assignedTotal = assigns.length;
      const unfilledSlots = Math.max(0, requiredTotal - assignedTotal);
      const warnExpiryDate = addDays(today, 30);
      const expiringLicences = skillsSnap.docs
        .map((d: any) => d.data() as AnyDoc)
        .filter((s) => s.expiryDate && s.expiryDate >= today && s.expiryDate <= warnExpiryDate).length;

      // On-site now from Attendance punches (today IN without subsequent OUT)
      let onSiteNow = 0;
      try {
        const pSnap = await db.collection('attendancePunches').limit(300).get();
        const latestByEmp = new Map<string, string>();
        for (const doc of pSnap.docs) {
          const p = doc.data();
          const pDate = String(p.clientTime || p.serverTime || '').slice(0, 10);
          if (pDate !== today || p.result === 'REJECTED') continue;
          latestByEmp.set(String(p.empId), String(p.type));
        }
        for (const t of latestByEmp.values()) if (t === 'IN') onSiteNow++;
      } catch {
        onSiteNow = 0;
      }

      // 7-day coverage strip
      const days: Array<{ date: string; assigned: number; required: number; open: number }> = [];
      for (let i = 0; i < 7; i++) {
        const dt = addDays(today, i);
        const aCount = assigns.filter((a) => a.date === dt).length;
        const rCount = demands.filter((d) => d.date === dt).reduce((s, d) => s + Number(d.requiredCount || 0), 0);
        const oCount = openSnap.docs.map((d: any) => d.data()).filter((o: AnyDoc) => o.date === dt).reduce((s: number, o: AnyDoc) => s + Math.max(0, Number(o.slots || 0) - (o.filledEmpIds?.length || 0)), 0);
        days.push({ date: dt, assigned: aCount, required: rCount, open: oCount });
      }

      res.json({
        today,
        kpis: {
          assignedToday: assigns.filter((a) => a.date === today).length,
          assignedWeek: assignedTotal,
          requiredWeek: requiredTotal,
          unfilledSlots,
          pendingSwaps: swapsSnap.docs.length,
          rostersAwaitingPublish: rostersSnap.docs.length,
          openShiftsCount: openSnap.docs.length,
          expiringLicences,
          onSiteNow,
        },
        coverage7Days: days,
        sitesCount: sites.length,
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Generic CRUD helper for simple collections ---
  const mountCrud = (pathBase: string, collection: string, auditPrefix: string) => {
    app.get(pathBase, requireAuth, requireModulePerm('shifts', 'view'), async (_req, res) => {
      try {
        const snap = await db.collection(collection).limit(400).get();
        const items = snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }));
        res.json({ items });
      } catch (err) {
        handleServerError(res, err);
      }
    });

    app.post(pathBase, requireAuth, requireModulePerm('shifts', 'create'), async (req, res) => {
      try {
        const now = new Date().toISOString();
        const payload = { ...(req.body || {}), createdAt: now, updatedAt: now };
        const id = typeof payload.id === 'string' && payload.id.trim() ? payload.id.trim() : '';
        delete payload.id;
        const ref = id ? db.collection(collection).doc(id) : db.collection(collection).doc();
        await ref.set(payload, { merge: true });
        await writeAuditLog(req.user as AuthedUserLike, `${auditPrefix}.create`, collection, ref.id, null, payload);
        res.status(201).json({ id: ref.id, ...payload });
      } catch (err) {
        handleServerError(res, err);
      }
    });

    app.patch(`${pathBase}/:id`, requireAuth, requireModulePerm('shifts', 'edit'), async (req, res) => {
      try {
        const id = String(req.params.id);
        const ref = db.collection(collection).doc(id);
        const prev = await ref.get();
        if (!prev.exists) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'Record not found.' });
          return;
        }
        const patch = { ...(req.body || {}), updatedAt: new Date().toISOString() };
        delete patch.id;
        await ref.set(patch, { merge: true });
        const next = { id, ...prev.data(), ...patch };
        await writeAuditLog(req.user as AuthedUserLike, `${auditPrefix}.update`, collection, id, prev.data() || null, next);
        res.json(next);
      } catch (err) {
        handleServerError(res, err);
      }
    });

    app.delete(`${pathBase}/:id`, requireAuth, requireModulePerm('shifts', 'edit'), async (req, res) => {
      try {
        const id = String(req.params.id);
        const ref = db.collection(collection).doc(id);
        const prev = await ref.get();
        if (!prev.exists) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'Record not found.' });
          return;
        }
        await ref.delete();
        await writeAuditLog(req.user as AuthedUserLike, `${auditPrefix}.delete`, collection, id, prev.data() || null, null);
        res.json({ ok: true, id });
      } catch (err) {
        handleServerError(res, err);
      }
    });
  };

  mountCrud('/api/shifts/templates', 'shiftTemplates', 'shifts.template');
  mountCrud('/api/shifts/patterns', 'shiftPatterns', 'shifts.pattern');
  mountCrud('/api/shifts/crews', 'shiftCrews', 'shifts.crew');
  mountCrud('/api/shifts/demand', 'shiftDemand', 'shifts.demand');
  mountCrud('/api/shifts/skills', 'shiftEmpSkills', 'shifts.skill');
  mountCrud('/api/shifts/rules', 'shiftRules', 'shifts.rule');
  mountCrud('/api/shifts/seasons', 'shiftSeasons', 'shifts.season');

  // --- Generate assignments from a Pattern ---
  app.post('/api/shifts/patterns/:id/generate', requireAuth, requireModulePerm('shifts', 'create'), async (req, res) => {
    try {
      const patternId = String(req.params.id);
      const { startDate, endDate, siteId, crewId, empIds, offset = 0 } = req.body || {};
      if (!startDate || !endDate) {
        res.status(400).json({ error: 'DATE_RANGE_REQUIRED', message: 'startDate and endDate are required.' });
        return;
      }
      const pSnap = await db.collection('shiftPatterns').doc(patternId).get();
      if (!pSnap.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Pattern not found.' });
        return;
      }
      const pat = pSnap.data() as AnyDoc;
      let targetEmpIds: string[] = Array.isArray(empIds) ? empIds : [];
      let effectiveSiteId = String(siteId || '');
      let effectiveOffset = Number(offset || 0);

      if (crewId) {
        const cSnap = await db.collection('shiftCrews').doc(String(crewId)).get();
        if (cSnap.exists) {
          const crew = cSnap.data() as AnyDoc;
          if (!targetEmpIds.length) targetEmpIds = crew.memberEmpIds || [];
          if (!effectiveSiteId) effectiveSiteId = String(crew.homeSiteId || '');
          effectiveOffset += Number(crew.patternOffset || 0);
        }
      }
      if (!targetEmpIds.length) {
        res.status(400).json({ error: 'EMPLOYEES_REQUIRED', message: 'Select employees or a crew with members.' });
        return;
      }

      const empSnap = await db.collection('employees').limit(500).get();
      const empMap = new Map<string, AnyDoc>();
      empSnap.docs.forEach((d) => empMap.set(d.id, d.data() as AnyDoc));

      const span = Math.min(62, Math.max(0, daysBetween(String(startDate), String(endDate))) + 1);
      const cycle = Math.max(1, Number(pat.cycleDays || 7));
      const now = new Date().toISOString();
      const batch = db.batch();
      let created = 0;

      for (const empId of targetEmpIds) {
        const emp = empMap.get(empId) || {};
        for (let i = 0; i < span; i++) {
          const date = addDays(String(startDate), i);
          const diff = daysBetween(String(pat.anchorDate || startDate), date) + effectiveOffset;
          const idx = ((diff % cycle) + cycle) % cycle;
          const slot = (pat.days || []).find((d: AnyDoc) => Number(d.dayIndex) === idx);
          if (!slot) continue;
          const id = `${empId}_${date}`;
          batch.set(db.collection('shiftAssignments').doc(id), {
            empId,
            empNo: String(emp.empNo || ''),
            empNameEn: String(emp.nameEn || empId),
            empNameAr: String(emp.nameAr || emp.nameEn || empId),
            date,
            siteId: effectiveSiteId,
            crewId: crewId ? String(crewId) : '',
            templateId: slot.kind === 'SHIFT' ? String(slot.templateId || '') : '',
            kind: slot.kind || 'SHIFT',
            source: 'PATTERN',
            version: 1,
            status: 'SCHEDULED',
            updatedAt: now,
          }, { merge: true });
          created++;
        }
      }
      await batch.commit();
      await writeAuditLog(req.user as AuthedUserLike, 'shifts.pattern.generate', 'shiftPatterns', patternId, null, { startDate, endDate, crewId, created });
      res.json({ ok: true, created, employees: targetEmpIds.length, days: span });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Rosters ---
  app.get('/api/shifts/rosters', requireAuth, requireModulePerm('shifts', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('shiftRosters').limit(200).get();
      const items = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
        .sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')));
      res.json({ items });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/rosters', requireAuth, requireModulePerm('shifts', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const now = new Date().toISOString();
      const data = {
        siteId: String(req.body?.siteId || ''),
        crewId: String(req.body?.crewId || ''),
        nameEn: String(req.body?.nameEn || 'Roster'),
        nameAr: String(req.body?.nameAr || req.body?.nameEn || 'جدول ورديات'),
        startDate: String(req.body?.startDate || todayIso()),
        endDate: String(req.body?.endDate || addDays(todayIso(), 6)),
        status: 'DRAFT',
        version: 1,
        handoverNote: String(req.body?.handoverNote || ''),
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
      };
      const ref = await db.collection('shiftRosters').add(data);
      await writeAuditLog(user, 'shifts.roster.create', 'shiftRosters', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/rosters/:id/publish', requireAuth, requireModulePerm('shifts', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const ref = db.collection('shiftRosters').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Roster not found.' });
        return;
      }
      const prev = snap.data() as AnyDoc;
      const now = new Date().toISOString();
      const patch = {
        status: 'PUBLISHED',
        version: Number(prev.version || 1) + (prev.status === 'PUBLISHED' ? 1 : 0),
        changeReason: String(req.body?.changeReason || ''),
        publishedAt: now,
        publishedBy: user.uid,
        updatedAt: now,
      };
      await ref.update(patch);

      // Notify assigned employees
      const assignSnap = await db.collection('shiftAssignments').where('date', '>=', prev.startDate).where('date', '<=', prev.endDate).get().catch(() => ({ docs: [] as any[] }));
      const empIds = assignSnap.docs
        .map((d: any) => d.data() as AnyDoc)
        .filter((a) => !prev.siteId || a.siteId === prev.siteId)
        .map((a) => String(a.empId));
      await notifyUsers(db, empIds, 'New shift roster published', 'تم نشر جدول ورديات جديد', `${prev.nameEn} (${prev.startDate} – ${prev.endDate}). Please acknowledge.`);

      await writeAuditLog(user, 'shifts.roster.publish', 'shiftRosters', id, prev, { ...prev, ...patch });
      res.json({ id, ...prev, ...patch });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/rosters/:id/lock', requireAuth, requireModulePerm('shifts', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const ref = db.collection('shiftRosters').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Roster not found.' });
        return;
      }
      const prev = snap.data() as AnyDoc;
      const now = new Date().toISOString();
      const patch = { status: 'LOCKED', lockedAt: now, lockedBy: user.uid, updatedAt: now };
      await ref.update(patch);
      await writeAuditLog(user, 'shifts.roster.lock', 'shiftRosters', id, prev, { ...prev, ...patch });
      res.json({ id, ...prev, ...patch });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Assignments (validated, overlap-rejected) ---
  app.get('/api/shifts/assignments', requireAuth, requireModulePerm('shifts', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const startDate = String(req.query.startDate || '');
      const endDate = String(req.query.endDate || '');
      const siteId = String(req.query.siteId || '');
      const empId = String(req.query.empId || '');

      const snap = await db.collection('shiftAssignments').limit(800).get();
      let items = snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }));
      if (!isHrOrAdmin(user) && user.claims?.perms?.shifts?.scope === 'own' && user.claims?.empId) {
        items = items.filter((a) => a.empId === user.claims.empId);
      }
      if (startDate) items = items.filter((a) => String(a.date) >= startDate);
      if (endDate) items = items.filter((a) => String(a.date) <= endDate);
      if (siteId) items = items.filter((a) => String(a.siteId) === siteId);
      if (empId) items = items.filter((a) => String(a.empId) === empId);
      items.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.empNameEn || '').localeCompare(String(b.empNameEn || '')));
      res.json({ items });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/assignments', requireAuth, requireModulePerm('shifts', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const empId = String(req.body?.empId || '').trim();
      const date = String(req.body?.date || '').trim();
      const siteId = String(req.body?.siteId || '').trim();
      const kind: 'SHIFT' | 'OFF' | 'TRAVEL' = req.body?.kind === 'OFF' ? 'OFF' : req.body?.kind === 'TRAVEL' ? 'TRAVEL' : 'SHIFT';
      const templateId = kind === 'SHIFT' ? String(req.body?.templateId || '').trim() : '';
      const trade = String(req.body?.trade || '').trim();
      if (!empId || !date) {
        res.status(400).json({ error: 'INVALID_INPUT', message: 'empId and date are required.' });
        return;
      }

      const { blocks, warns } = await validateAssignment(db, empId, date, templateId, kind, trade);
      if (blocks.length > 0 && !req.body?.force) {
        res.status(409).json({ error: 'RULE_BLOCK', message: blocks.join(' '), blocks, warns });
        return;
      }

      const empSnap = await db.collection('employees').doc(empId).get();
      const emp = empSnap.exists ? (empSnap.data() as AnyDoc) : {};
      const id = `${empId}_${date}`;
      const ref = db.collection('shiftAssignments').doc(id);
      const prevSnap = await ref.get();
      const now = new Date().toISOString();
      const data = {
        empId,
        empNo: String(emp.empNo || ''),
        empNameEn: String(emp.nameEn || req.body?.empNameEn || empId),
        empNameAr: String(emp.nameAr || emp.nameEn || req.body?.empNameAr || empId),
        date,
        siteId,
        crewId: String(req.body?.crewId || ''),
        templateId,
        kind,
        trade,
        source: (req.body?.source || 'MANUAL') as string,
        rosterId: String(req.body?.rosterId || ''),
        version: prevSnap.exists ? Number(prevSnap.data()?.version || 1) + 1 : 1,
        status: 'SCHEDULED',
        notes: String(req.body?.notes || ''),
        updatedAt: now,
      };
      await ref.set(data, { merge: true });
      await writeAuditLog(user, 'shifts.assignment.upsert', 'shiftAssignments', id, prevSnap.data() || null, data);
      res.status(201).json({ id, ...data, warnings: warns });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.delete('/api/shifts/assignments/:id', requireAuth, requireModulePerm('shifts', 'edit'), async (req, res) => {
    try {
      const id = String(req.params.id);
      const ref = db.collection('shiftAssignments').doc(id);
      const prev = await ref.get();
      if (!prev.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Assignment not found.' });
        return;
      }
      await ref.delete();
      await writeAuditLog(req.user as AuthedUserLike, 'shifts.assignment.delete', 'shiftAssignments', id, prev.data() || null, null);
      res.json({ ok: true, id });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/assignments/:id/ack', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      const ref = db.collection('shiftAssignments').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Assignment not found.' });
        return;
      }
      const now = new Date().toISOString();
      await ref.update({ status: 'ACKNOWLEDGED', acknowledgedAt: now, updatedAt: now });
      res.json({ ok: true, id, acknowledgedAt: now });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/assignments/copy-week', requireAuth, requireModulePerm('shifts', 'create'), async (req, res) => {
    try {
      const { fromStartDate, toStartDate, siteId } = req.body || {};
      if (!fromStartDate || !toStartDate) {
        res.status(400).json({ error: 'DATE_REQUIRED', message: 'fromStartDate and toStartDate are required.' });
        return;
      }
      const fromEnd = addDays(String(fromStartDate), 6);
      const snap = await db.collection('shiftAssignments').where('date', '>=', String(fromStartDate)).where('date', '<=', fromEnd).get();
      const batch = db.batch();
      const now = new Date().toISOString();
      let copied = 0;
      for (const doc of snap.docs) {
        const a = doc.data() as AnyDoc;
        if (siteId && a.siteId !== siteId) continue;
        const offset = daysBetween(String(fromStartDate), String(a.date));
        const nextDate = addDays(String(toStartDate), offset);
        const nextId = `${a.empId}_${nextDate}`;
        batch.set(db.collection('shiftAssignments').doc(nextId), {
          ...a,
          date: nextDate,
          source: 'MANUAL',
          status: 'SCHEDULED',
          version: 1,
          updatedAt: now,
        }, { merge: true });
        copied++;
      }
      await batch.commit();
      res.json({ ok: true, copied });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/assignments/weather', requireAuth, requireModulePerm('shifts', 'approve'), async (req, res) => {
    try {
      const { siteId, date, action, note } = req.body || {};
      if (!date || !action) {
        res.status(400).json({ error: 'INVALID_INPUT', message: 'date and action (STOPPED/SHIFTED) are required.' });
        return;
      }
      const snap = await db.collection('shiftAssignments').where('date', '==', String(date)).get();
      const batch = db.batch();
      const empIds: string[] = [];
      for (const doc of snap.docs) {
        const a = doc.data() as AnyDoc;
        if (siteId && a.siteId !== siteId) continue;
        empIds.push(String(a.empId));
        batch.update(doc.ref, {
          status: action === 'STOPPED' ? 'WEATHER_STOP' : a.status,
          weatherFlag: action,
          notes: String(note || `Weather contingency: ${action}`),
          updatedAt: new Date().toISOString(),
        });
      }
      await batch.commit();
      await notifyUsers(
        db,
        empIds,
        `Weather alert: ${action}`,
        `تنبيه طقس: ${action}`,
        String(note || `Shift status updated for ${date}.`)
      );
      await writeAuditLog(req.user as AuthedUserLike, 'shifts.weather', 'shiftAssignments', `${siteId || 'ALL'}_${date}`, null, { siteId, date, action, note, affected: empIds.length });
      res.json({ ok: true, affected: empIds.length });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Coverage & Auto-Suggest ---
  app.get('/api/shifts/coverage', requireAuth, requireModulePerm('shifts', 'view'), async (req, res) => {
    try {
      const startDate = String(req.query.startDate || todayIso());
      const endDate = String(req.query.endDate || addDays(startDate, 6));
      const siteId = String(req.query.siteId || '');

      const [dSnap, aSnap] = await Promise.all([
        db.collection('shiftDemand').where('date', '>=', startDate).where('date', '<=', endDate).get(),
        db.collection('shiftAssignments').where('date', '>=', startDate).where('date', '<=', endDate).get(),
      ]);
      const demands = dSnap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) })).filter((d) => !siteId || d.siteId === siteId);
      const assigns = aSnap.docs.map((d) => d.data() as AnyDoc).filter((a) => a.kind === 'SHIFT' && a.status !== 'CANCELLED' && (!siteId || a.siteId === siteId));

      const rows = demands.map((d) => {
        const filled = assigns.filter(
          (a) =>
            a.date === d.date &&
            a.siteId === d.siteId &&
            (!d.templateId || a.templateId === d.templateId) &&
            (!d.trade || !a.trade || String(a.trade).toLowerCase() === String(d.trade).toLowerCase())
        ).length;
        const gap = Math.max(0, Number(d.requiredCount || 0) - filled);
        return { ...d, filled, gap };
      });
      res.json({ rows });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.get('/api/shifts/suggest', requireAuth, requireModulePerm('shifts', 'view'), async (req, res) => {
    try {
      const date = String(req.query.date || todayIso());
      const trade = String(req.query.trade || '').toLowerCase();
      const [empSnap, assignSnap, skillSnap] = await Promise.all([
        db.collection('employees').limit(200).get(),
        db.collection('shiftAssignments').where('date', '>=', addDays(date, -6)).where('date', '<=', date).get(),
        db.collection('shiftEmpSkills').limit(400).get(),
      ]);
      const assigns = assignSnap.docs.map((d) => d.data() as AnyDoc);
      const skills = skillSnap.docs.map((d) => d.data() as AnyDoc);
      const candidates = empSnap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
        .filter((e) => e.status === 'ACTIVE')
        .map((e) => {
          const alreadyToday = assigns.some((a) => a.empId === e.id && a.date === date && a.kind === 'SHIFT');
          const shiftsLast7 = assigns.filter((a) => a.empId === e.id && a.kind === 'SHIFT').length;
          const hasSkill = trade ? skills.some((s) => s.empId === e.id && String(s.trade || '').toLowerCase() === trade && (!s.expiryDate || s.expiryDate >= date)) : true;
          const score = (alreadyToday ? -100 : 50) + (hasSkill ? 30 : 0) + Math.max(0, 20 - shiftsLast7 * 3);
          return {
            empId: e.id,
            empNo: e.empNo,
            nameEn: e.nameEn,
            nameAr: e.nameAr,
            alreadyToday,
            shiftsLast7,
            hasValidSkill: hasSkill,
            score,
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);
      res.json({ candidates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Swaps ---
  app.get('/api/shifts/swaps', requireAuth, requireModulePerm('shifts', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('shiftSwaps').limit(200).get();
      const items = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      res.json({ items });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/swaps', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const settings = await getSettings(db);
      const requesterEmpId = String(req.body?.requesterEmpId || user.claims?.empId || '');
      const targetEmpId = String(req.body?.targetEmpId || '');
      const requesterDate = String(req.body?.requesterDate || todayIso());
      const requesterTemplateId = String(req.body?.requesterTemplateId || '');
      const kind = req.body?.kind || 'SWAP';

      const { warns, blocks } = targetEmpId
        ? await validateAssignment(db, targetEmpId, requesterDate, requesterTemplateId, 'SHIFT')
        : { warns: [], blocks: [] };
      const needsHrApproval = blocks.length > 0 || warns.length > 0;
      const now = new Date().toISOString();
      const empSnap = await db.collection('employees').limit(300).get();
      const empMap = new Map<string, AnyDoc>();
      empSnap.docs.forEach((d) => empMap.set(d.id, d.data() as AnyDoc));
      const reqEmp = empMap.get(requesterEmpId) || {};
      const tgtEmp = empMap.get(targetEmpId) || {};

      const data = {
        kind,
        requesterEmpId,
        requesterNameEn: String(reqEmp.nameEn || requesterEmpId),
        requesterNameAr: String(reqEmp.nameAr || reqEmp.nameEn || requesterEmpId),
        requesterDate,
        requesterTemplateId,
        targetEmpId,
        targetNameEn: targetEmpId ? String(tgtEmp.nameEn || targetEmpId) : '',
        targetNameAr: targetEmpId ? String(tgtEmp.nameAr || tgtEmp.nameEn || targetEmpId) : '',
        targetDate: String(req.body?.targetDate || requesterDate),
        targetTemplateId: String(req.body?.targetTemplateId || ''),
        siteId: String(req.body?.siteId || ''),
        reason: String(req.body?.reason || ''),
        status: kind === 'CHANGE' ? 'PEER_ACCEPTED' : 'REQUESTED',
        needsHrApproval,
        validationWarnings: [...blocks, ...warns],
        expiresAt: new Date(Date.now() + Number(settings.swapExpiryHours || 48) * 3_600_000).toISOString(),
        createdAt: now,
        updatedAt: now,
      };
      const ref = await db.collection('shiftSwaps').add(data);
      if (targetEmpId) {
        await notifyUsers(db, [targetEmpId], 'Shift swap requested', 'طلب تبديل وردية', `${data.requesterNameEn} requested a ${kind} for ${requesterDate}.`, '/shifts/swaps');
      }
      await writeAuditLog(user, 'shifts.swap.create', 'shiftSwaps', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/swaps/:id/decide', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const { action, note } = req.body || {}; // PEER_ACCEPT | MANAGER_APPROVE | HR_APPROVE | REJECT
      const ref = db.collection('shiftSwaps').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Swap not found.' });
        return;
      }
      const prev = snap.data() as AnyDoc;
      const now = new Date().toISOString();
      let status = prev.status;
      const patch: AnyDoc = { updatedAt: now };

      if (action === 'REJECT') {
        if (!String(note || '').trim()) {
          res.status(400).json({ error: 'REASON_REQUIRED', message: 'Rejection reason is required.' });
          return;
        }
        status = 'REJECTED';
        patch.rejectReason = String(note).trim();
      } else if (action === 'PEER_ACCEPT') {
        status = 'PEER_ACCEPTED';
        patch.peerNote = String(note || '');
      } else if (action === 'MANAGER_APPROVE') {
        patch.managerNote = String(note || '');
        status = prev.needsHrApproval ? 'MANAGER_APPROVED' : 'APPLIED';
      } else if (action === 'HR_APPROVE') {
        patch.hrNote = String(note || '');
        status = 'APPLIED';
      }
      patch.status = status;
      await ref.update(patch);

      // Apply swap to shiftAssignments when APPLIED
      if (status === 'APPLIED' && prev.targetEmpId) {
        const reqAssignId = `${prev.requesterEmpId}_${prev.requesterDate}`;
        const tgtAssignId = `${prev.targetEmpId}_${prev.requesterDate}`;
        await db.collection('shiftAssignments').doc(tgtAssignId).set({
          empId: prev.targetEmpId,
          empNameEn: prev.targetNameEn,
          empNameAr: prev.targetNameAr,
          date: prev.requesterDate,
          siteId: prev.siteId,
          templateId: prev.requesterTemplateId,
          kind: 'SHIFT',
          source: 'SWAP',
          version: 1,
          status: 'SCHEDULED',
          updatedAt: now,
        }, { merge: true });
        if (prev.kind === 'SWAP' && prev.targetTemplateId) {
          await db.collection('shiftAssignments').doc(reqAssignId).set({
            empId: prev.requesterEmpId,
            empNameEn: prev.requesterNameEn,
            empNameAr: prev.requesterNameAr,
            date: prev.requesterDate,
            siteId: prev.siteId,
            templateId: prev.targetTemplateId,
            kind: 'SHIFT',
            source: 'SWAP',
            version: 1,
            status: 'SCHEDULED',
            updatedAt: now,
          }, { merge: true });
        } else {
          await db.collection('shiftAssignments').doc(reqAssignId).set({ kind: 'OFF', templateId: '', source: 'SWAP', status: 'SWAPPED', updatedAt: now }, { merge: true });
        }
        await notifyUsers(db, [prev.requesterEmpId, prev.targetEmpId], 'Shift swap applied', 'تم تطبيق تبديل الوردية', `Swap for ${prev.requesterDate} is now applied.`);
      }

      await writeAuditLog(user, `shifts.swap.${String(action).toLowerCase()}`, 'shiftSwaps', id, prev, { ...prev, ...patch });
      res.json({ id, ...prev, ...patch });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Open Shifts & Standby ---
  app.get('/api/shifts/open', requireAuth, requireModulePerm('shifts', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('shiftOpenShifts').limit(200).get();
      const items = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
        .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      res.json({ items });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/open', requireAuth, requireModulePerm('shifts', 'create'), async (req, res) => {
    try {
      const now = new Date().toISOString();
      const data = {
        siteId: String(req.body?.siteId || ''),
        date: String(req.body?.date || todayIso()),
        templateId: String(req.body?.templateId || ''),
        trade: String(req.body?.trade || ''),
        slots: Math.max(1, Number(req.body?.slots || 1)),
        filledEmpIds: [],
        claims: [],
        standbyEmpIds: Array.isArray(req.body?.standbyEmpIds) ? req.body.standbyEmpIds : [],
        isEmergencyCallout: Boolean(req.body?.isEmergencyCallout),
        responseTracking: [],
        notes: String(req.body?.notes || ''),
        status: 'OPEN',
        createdAt: now,
        updatedAt: now,
      };
      const ref = await db.collection('shiftOpenShifts').add(data);
      if (data.isEmergencyCallout && data.standbyEmpIds.length > 0) {
        await notifyUsers(db, data.standbyEmpIds, 'Emergency Call-out', 'استدعاء طارئ', `Emergency shift on ${data.date} (${data.trade}). Please respond.`, '/shifts/open');
      }
      await writeAuditLog(req.user as AuthedUserLike, 'shifts.open.create', 'shiftOpenShifts', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/open/:id/claim', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const empId = String(req.body?.empId || user.claims?.empId || '');
      if (!empId) {
        res.status(400).json({ error: 'EMP_REQUIRED', message: 'empId is required.' });
        return;
      }
      const ref = db.collection('shiftOpenShifts').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Open shift not found.' });
        return;
      }
      const prev = snap.data() as AnyDoc;
      const empSnap = await db.collection('employees').doc(empId).get();
      const emp = empSnap.exists ? (empSnap.data() as AnyDoc) : {};
      const claims = Array.isArray(prev.claims) ? [...prev.claims] : [];
      if (!claims.some((c: AnyDoc) => c.empId === empId)) {
        claims.push({
          empId,
          empNameEn: String(emp.nameEn || empId),
          empNameAr: String(emp.nameAr || emp.nameEn || empId),
          claimedAt: new Date().toISOString(),
          status: 'PENDING',
        });
      }
      await ref.update({ claims, updatedAt: new Date().toISOString() });
      res.json({ ok: true, claims });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/open/:id/decide', requireAuth, requireModulePerm('shifts', 'approve'), async (req, res) => {
    try {
      const id = String(req.params.id);
      const { empId, approve } = req.body || {};
      const ref = db.collection('shiftOpenShifts').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Open shift not found.' });
        return;
      }
      const prev = snap.data() as AnyDoc;
      const now = new Date().toISOString();
      const claims = (prev.claims || []).map((c: AnyDoc) =>
        c.empId === empId ? { ...c, status: approve ? 'APPROVED' : 'REJECTED' } : c
      );
      const filled = new Set<string>(prev.filledEmpIds || []);
      if (approve) {
        filled.add(String(empId));
        await db.collection('shiftAssignments').doc(`${empId}_${prev.date}`).set({
          empId: String(empId),
          empNameEn: claims.find((c: AnyDoc) => c.empId === empId)?.empNameEn || empId,
          empNameAr: claims.find((c: AnyDoc) => c.empId === empId)?.empNameAr || empId,
          date: prev.date,
          siteId: prev.siteId,
          templateId: prev.templateId,
          kind: 'SHIFT',
          trade: prev.trade,
          source: 'OPEN',
          version: 1,
          status: 'SCHEDULED',
          updatedAt: now,
        }, { merge: true });
      }
      const status = filled.size >= Number(prev.slots || 1) ? 'FILLED' : 'OPEN';
      await ref.update({ claims, filledEmpIds: Array.from(filled), status, updatedAt: now });
      res.json({ ok: true, status, filledEmpIds: Array.from(filled), claims });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Forecast (projected OT, premiums, cost; supports whatIf) ---
  app.get('/api/shifts/forecast', requireAuth, requireModulePerm('shifts', 'view'), async (req, res) => {
    try {
      const startDate = String(req.query.startDate || todayIso());
      const endDate = String(req.query.endDate || addDays(startDate, 6));
      const siteId = String(req.query.siteId || '');
      const extraRate = Number(req.query.whatIfRate || 0);
      const settings = await getSettings(db);
      const hourlyRate = extraRate > 0 ? extraRate : Number(settings.defaultHourlyRate || 60);

      const [aSnap, tSnap] = await Promise.all([
        db.collection('shiftAssignments').where('date', '>=', startDate).where('date', '<=', endDate).get(),
        db.collection('shiftTemplates').get(),
      ]);
      const tMap = new Map<string, AnyDoc>();
      tSnap.docs.forEach((d) => tMap.set(d.id, d.data() as AnyDoc));

      const assigns = aSnap.docs
        .map((d) => d.data() as AnyDoc)
        .filter((a) => a.kind === 'SHIFT' && a.status !== 'CANCELLED' && (!siteId || a.siteId === siteId));

      let totalHours = 0;
      let nightHours = 0;
      let restDayHours = 0;
      let estimatedCost = 0;
      const byEmp = new Map<string, { name: string; hours: number; night: number; weekend: number; cost: number }>();

      for (const a of assigns) {
        const tpl = tMap.get(String(a.templateId || ''));
        const h = Number(tpl?.paidHours || 8);
        const dow = new Date(`${a.date}T00:00:00Z`).getUTCDay();
        const isRest = dow === 5; // Friday default
        const isNight = Boolean(tpl?.nightPremium);
        const mult = isRest
          ? Number(settings.restDayPremiumRate || 2)
          : isNight
            ? Number(settings.nightPremiumRate || 1.35)
            : Number(tpl?.premiumMultiplier || 1);
        const cost = h * hourlyRate * mult;
        totalHours += h;
        if (isNight) nightHours += h;
        if (isRest) restDayHours += h;
        estimatedCost += cost;

        const key = String(a.empId);
        const prev = byEmp.get(key) || { name: String(a.empNameEn || key), hours: 0, night: 0, weekend: 0, cost: 0 };
        prev.hours += h;
        if (isNight) prev.night += h;
        if (isRest) prev.weekend += h;
        prev.cost += cost;
        byEmp.set(key, prev);
      }

      const stdWeekly = Number(settings.weeklyHoursStandard || 48);
      let overtimeHours = 0;
      const fairness = Array.from(byEmp.entries()).map(([empId, v]) => {
        const ot = Math.max(0, v.hours - stdWeekly);
        overtimeHours += ot;
        return { empId, ...v, overtimeHours: ot };
      }).sort((a, b) => b.hours - a.hours);

      res.json({
        startDate,
        endDate,
        hourlyRate,
        summary: {
          shifts: assigns.length,
          totalHours: Number(totalHours.toFixed(1)),
          overtimeHours: Number(overtimeHours.toFixed(1)),
          nightHours: Number(nightHours.toFixed(1)),
          restDayHours: Number(restDayHours.toFixed(1)),
          estimatedCost: Math.round(estimatedCost),
        },
        fairness,
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Emergency Muster List (expected vs live punches) ---
  app.get('/api/shifts/muster', requireAuth, requireModulePerm('shifts', 'view'), async (req, res) => {
    try {
      const date = String(req.query.date || todayIso());
      const siteId = String(req.query.siteId || '');
      const [aSnap, pSnap] = await Promise.all([
        db.collection('shiftAssignments').where('date', '==', date).get(),
        db.collection('attendancePunches').limit(300).get().catch(() => ({ docs: [] as any[] })),
      ]);
      const latestPunch = new Map<string, AnyDoc>();
      for (const d of pSnap.docs) {
        const p = d.data() as AnyDoc;
        if (String(p.clientTime || p.serverTime || '').slice(0, 10) !== date || p.result === 'REJECTED') continue;
        const prev = latestPunch.get(String(p.empId));
        if (!prev || String(p.clientTime || '') > String(prev.clientTime || '')) {
          latestPunch.set(String(p.empId), p);
        }
      }
      const list = aSnap.docs
        .map((d) => d.data() as AnyDoc)
        .filter((a) => a.kind === 'SHIFT' && a.status !== 'CANCELLED' && (!siteId || a.siteId === siteId))
        .map((a) => {
          const p = latestPunch.get(String(a.empId));
          return {
            empId: a.empId,
            empNameEn: a.empNameEn,
            empNameAr: a.empNameAr,
            siteId: a.siteId,
            templateId: a.templateId,
            checkedIn: p?.type === 'IN',
            lastPunchType: p?.type || 'NONE',
            lastPunchTime: p?.clientTime || '',
          };
        });
      res.json({ date, list, onSite: list.filter((x) => x.checkedIn).length, expected: list.length });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Settings ---
  app.get('/api/shifts/settings', requireAuth, requireModulePerm('shifts', 'view'), async (_req, res) => {
    try {
      res.json({ settings: await getSettings(db) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/shifts/settings', requireAuth, requireModulePerm('shifts', 'edit'), async (req, res) => {
    try {
      const ref = db.collection('shiftSettings').doc('global');
      const prev = await getSettings(db);
      const next = { ...prev, ...(req.body || {}), updatedAt: new Date().toISOString() };
      await ref.set(next, { merge: true });
      await writeAuditLog(req.user as AuthedUserLike, 'shifts.settings.update', 'shiftSettings', 'global', prev, next);
      res.json({ settings: next });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Import / Export ---
  app.post('/api/shifts/import', requireAuth, requireModulePerm('shifts', 'create'), async (req, res) => {
    try {
      const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      const batch = db.batch();
      const errors: string[] = [];
      let imported = 0;
      const now = new Date().toISOString();
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i] || {};
        if (!r.empId || !r.date) {
          errors.push(`Row ${i + 1}: missing empId or date`);
          continue;
        }
        batch.set(db.collection('shiftAssignments').doc(`${r.empId}_${r.date}`), {
          empId: String(r.empId),
          empNameEn: String(r.empNameEn || r.empId),
          empNameAr: String(r.empNameAr || r.empNameEn || r.empId),
          date: String(r.date),
          siteId: String(r.siteId || ''),
          templateId: String(r.templateId || ''),
          kind: r.kind || 'SHIFT',
          trade: String(r.trade || ''),
          source: 'MANUAL',
          version: 1,
          status: 'SCHEDULED',
          updatedAt: now,
        }, { merge: true });
        imported++;
      }
      if (imported > 0) await batch.commit();
      res.json({ ok: true, imported, errors });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.get('/api/shifts/export', requireAuth, requireModulePerm('shifts', 'export'), async (req, res) => {
    try {
      const startDate = String(req.query.startDate || addDays(todayIso(), -7));
      const endDate = String(req.query.endDate || addDays(todayIso(), 14));
      const snap = await db.collection('shiftAssignments').where('date', '>=', startDate).where('date', '<=', endDate).get();
      const header = 'empId,empName,date,siteId,crewId,templateId,kind,trade,source,status';
      const lines = snap.docs.map((d) => {
        const a = d.data() as AnyDoc;
        const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        return [a.empId, a.empNameEn, a.date, a.siteId, a.crewId, a.templateId, a.kind, a.trade, a.source, a.status].map(esc).join(',');
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="shifts_roster_${startDate}_${endDate}.csv"`);
      res.send([header, ...lines].join('\n'));
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Scheduled Jobs ---
  app.post('/api/shifts/jobs/swap-expiry', requireAuth, requireModulePerm('shifts', 'edit'), async (_req, res) => {
    try {
      const now = new Date().toISOString();
      const snap = await db.collection('shiftSwaps').where('status', '==', 'REQUESTED').get();
      const batch = db.batch();
      let expired = 0;
      for (const doc of snap.docs) {
        const s = doc.data();
        if (s.expiresAt && String(s.expiresAt) < now) {
          batch.update(doc.ref, { status: 'EXPIRED', updatedAt: now });
          expired++;
        }
      }
      if (expired > 0) await batch.commit();
      res.json({ ok: true, expired });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/shifts/jobs/licence-reminders', requireAuth, requireModulePerm('shifts', 'edit'), async (_req, res) => {
    try {
      const settings = await getSettings(db);
      const today = todayIso();
      const cutoff = addDays(today, Number(settings.licenceReminderDays || 30));
      const snap = await db.collection('shiftEmpSkills').get();
      const empIds: string[] = [];
      const batch = db.batch();
      const now = new Date().toISOString();
      for (const doc of snap.docs) {
        const s = doc.data();
        if (s.expiryDate && s.expiryDate >= today && s.expiryDate <= cutoff && !s.reminderSentAt) {
          empIds.push(String(s.empId));
          batch.update(doc.ref, { reminderSentAt: now });
        }
      }
      if (empIds.length > 0) {
        await batch.commit();
        await notifyUsers(db, empIds, 'Licence expiring soon', 'رخصة/شهادة قريبة من الانتهاء', `One or more of your trade licences expire within ${settings.licenceReminderDays || 30} days.`, '/shifts/skills');
      }
      res.json({ ok: true, reminded: empIds.length });
    } catch (err) {
      handleServerError(res, err);
    }
  });
}
