import type { Express, Request, Response, NextFunction } from 'express';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  DEFAULT_HOLIDAY_CALENDAR,
  DEFAULT_LEAVE_SETTINGS,
  DEFAULT_LEAVE_TYPES,
  DEFAULT_MODULES,
} from './seedData.ts';
import type {
  LeaveLedgerKind,
  LeaveRequestStatus,
  LeaveStep,
  ModulePermission,
  PermissionMap,
} from '../src/types.ts';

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

export interface LeaveRouteDeps {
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

// --- Integration Hooks (with clear TODOs for connected modules) ---

/** TODO(Attendance): Mark approved/active leave days in attendanceDays as status='LEAVE'. */
export async function syncLeaveToAttendanceHook(
  db: Firestore,
  request: AnyDoc,
  action: 'APPROVE' | 'CANCEL' | 'RECALL'
): Promise<void> {
  // Best-effort non-blocking integration marker; Attendance reconciliation can consume this.
  try {
    await db.collection('auditLogs').add({
      actorUid: 'system',
      actorEmail: 'system@hr-main.local',
      action: `leave.hook.attendance.${action.toLowerCase()}`,
      entityType: 'leaveRequests',
      entityId: request.id,
      before: null,
      after: {
        empId: request.empId,
        startDate: request.startDate,
        endDate: request.endDate,
        workingDays: request.workingDays,
        todo: 'Update attendanceDays status=LEAVE and reconcile actuals',
      },
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Non-blocking
  }
}

/** TODO(Payroll): Push finalized unpaid days, sick pay tier breakdowns, and encashments to Payroll run. */
export async function sendUnpaidToPayrollHook(
  db: Firestore,
  payload: { empId: string; requestId?: string; days: number; type: 'UNPAID' | 'SICK_TIER' | 'ENCASHMENT'; summary?: string }
): Promise<void> {
  try {
    await db.collection('auditLogs').add({
      actorUid: 'system',
      actorEmail: 'system@hr-main.local',
      action: `leave.hook.payroll.${payload.type.toLowerCase()}`,
      entityType: 'payrollHandoff',
      entityId: payload.requestId || payload.empId,
      before: null,
      after: { ...payload, todo: 'Consume in Payroll calculation engine' },
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Non-blocking
  }
}

/** TODO(Missions): Query Missions collection for overlapping travel/site missions before approving leave. */
export async function checkMissionOverlapHook(
  _db: Firestore,
  _empId: string,
  _startDate: string,
  _endDate: string
): Promise<{ hasOverlap: boolean; message?: string }> {
  return { hasOverlap: false };
}

// --- Date & Calculation Helpers ---

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function currentYear(): number {
  return new Date().getUTCFullYear();
}

function toYear(dateStr: string): number {
  const y = Number(String(dateStr || '').slice(0, 4));
  return Number.isFinite(y) && y > 1990 ? y : currentYear();
}

function isIsoDate(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v);
}

function addDays(dateStr: string, offset: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return todayIso();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

function datesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

function monthsBetween(fromIso: string | undefined, toDateIso: string): number {
  if (!fromIso || !isIsoDate(fromIso)) return 120; // if hireDate not set, don't block
  const a = new Date(`${fromIso}T00:00:00Z`);
  const b = new Date(`${toDateIso}T00:00:00Z`);
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
}

/** Exact completed age in years as of asOfIso, or null if birthDate is missing/invalid. */
function computeAgeYears(birthDate: string | undefined, asOfIso: string): number | null {
  if (!birthDate || !isIsoDate(birthDate)) return null;
  const b = new Date(`${birthDate}T00:00:00Z`);
  const a = new Date(`${asOfIso}T00:00:00Z`);
  if (Number.isNaN(b.getTime()) || Number.isNaN(a.getTime())) return null;
  let age = a.getUTCFullYear() - b.getUTCFullYear();
  const mDiff = a.getUTCMonth() - b.getUTCMonth();
  if (mDiff < 0 || (mDiff === 0 && a.getUTCDate() < b.getUTCDate())) {
    age -= 1;
  }
  return age;
}

/** Resolves an employee's effective yearly entitlement considering base cap, service threshold, and age threshold (e.g. 50+ -> 23 Annual / 7 Casual). */
function resolveEmployeeEntitlement(emp: AnyDoc | null, type: AnyDoc, asOfIso: string): number {
  let cap = Number(type.yearlyCap || 0);
  if (!emp) return cap;

  const serviceYears = emp.hireDate ? monthsBetween(String(emp.hireDate), asOfIso) / 12 : 0;
  if (type.serviceThresholdYears && type.higherEntitlement && serviceYears >= Number(type.serviceThresholdYears)) {
    cap = Math.max(cap, Number(type.higherEntitlement));
  }

  const age = computeAgeYears(String(emp.birthDate || ''), asOfIso);
  if (age !== null && type.ageThresholdYears && type.ageEntitlement && age >= Number(type.ageThresholdYears)) {
    cap = Math.max(cap, Number(type.ageEntitlement));
  }

  return cap;
}

/** Resolves how a leave type deducts: from leave balance, from salary (Payroll), or no deduction. */
function getDeductionMode(type: AnyDoc): 'BALANCE' | 'SALARY' | 'NONE' {
  const m = String(type.deductionMode || '').toUpperCase();
  if (m === 'BALANCE' || m === 'SALARY' || m === 'NONE') return m;
  if (type.category === 'UNPAID') return 'SALARY';
  if (type.skipBalanceDeduction) return 'NONE';
  return 'BALANCE';
}

/** A yearlyCap of 0 indicates an unlimited leave type (no cap enforcement). */
function isUnlimitedType(type: AnyDoc): boolean {
  return Number(type.yearlyCap || 0) === 0;
}

function isSuperAdmin(user: AuthedUserLike): boolean {
  return user.claims.roleIds.includes('super_admin');
}

function isHrUser(user: AuthedUserLike): boolean {
  if (isSuperAdmin(user)) return true;
  if (user.claims.roleIds.includes('hr_manager')) return true;
  return Boolean(user.claims.perms?.leave?.view) && user.claims.perms?.leave?.scope === 'all';
}

function isManagerOrHr(user: AuthedUserLike): boolean {
  if (isHrUser(user)) return true;
  return Boolean(user.claims.perms?.leave?.approve);
}

function balanceDocId(empId: string, typeId: string, year: number): string {
  return `${empId}_${typeId}_${year}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function createNotification(
  db: Firestore,
  payload: {
    empId?: string;
    userId?: string;
    titleEn: string;
    titleAr: string;
    bodyEn: string;
    bodyAr: string;
    route?: string;
  }
): Promise<void> {
  try {
    await db.collection('notifications').add({
      empId: payload.empId || '',
      userId: payload.userId || '',
      type: 'INFO',
      titleEn: payload.titleEn,
      titleAr: payload.titleAr,
      bodyEn: payload.bodyEn,
      bodyAr: payload.bodyAr,
      route: payload.route || '/leave',
      read: false,
      createdAt: new Date().toISOString(),
    });
  } catch {
    // non-blocking
  }
}

async function getLeaveSettings(db: Firestore): Promise<AnyDoc> {
  const snap = await db.collection('leaveSettings').doc('default').get();
  if (!snap.exists) {
    return { id: 'default', ...DEFAULT_LEAVE_SETTINGS };
  }
  return { id: 'default', ...DEFAULT_LEAVE_SETTINGS, ...(snap.data() || {}) };
}

async function getHolidaySet(db: Firestore): Promise<Set<string>> {
  const set = new Set<string>();
  const snap = await db.collection('holidayCalendar').get();
  for (const doc of snap.docs) {
    const d = doc.data();
    if (d.active !== false && typeof d.date === 'string') {
      set.add(d.date);
    }
  }
  // Also merge any holidays stored inside attendanceSettings if holidayCalendar is empty
  if (set.size === 0) {
    const attSnap = await db.collection('attendanceSettings').doc('default').get().catch(() => null);
    const arr = attSnap?.exists ? (attSnap.data()?.holidays as Array<{ date: string }> | undefined) : undefined;
    if (Array.isArray(arr)) {
      for (const h of arr) {
        if (typeof h?.date === 'string') set.add(h.date);
      }
    }
  }
  return set;
}

export function computeWorkingDays(params: {
  startDate: string;
  endDate: string;
  partOfDay: string;
  hours?: number;
  weekendDays: number[];
  holidaySet: Set<string>;
  deductHolidaysInside: boolean;
  unit: string;
}): { workingDays: number; calendarDays: number; holidayDaysInside: number; restDaysInside: number } {
  const { startDate, endDate, partOfDay, hours, weekendDays, holidaySet, deductHolidaysInside, unit } = params;
  if (unit === 'HOURS' || partOfDay === 'HOURS') {
    const h = Math.max(0.5, Number(hours || 1));
    return { workingDays: round2(h), calendarDays: 1, holidayDaysInside: 0, restDaysInside: 0 };
  }
  if (partOfDay === 'AM' || partOfDay === 'PM') {
    return { workingDays: 0.5, calendarDays: 1, holidayDaysInside: 0, restDaysInside: 0 };
  }

  let cur = startDate;
  let calendarDays = 0;
  let workingDays = 0;
  let holidayDaysInside = 0;
  let restDaysInside = 0;
  const maxIter = 400;

  while (cur <= endDate && calendarDays < maxIter) {
    calendarDays += 1;
    const dow = new Date(`${cur}T00:00:00Z`).getUTCDay();
    const isRest = weekendDays.includes(dow);
    const isHoliday = holidaySet.has(cur);

    if (isRest) {
      restDaysInside += 1;
      if (deductHolidaysInside && !isHoliday) {
        workingDays += 1;
      }
    } else if (isHoliday) {
      holidayDaysInside += 1;
      if (deductHolidaysInside) {
        workingDays += 1;
      }
    } else {
      workingDays += 1;
    }
    cur = addDays(cur, 1);
  }

  return { workingDays: round2(workingDays), calendarDays, holidayDaysInside, restDaysInside };
}

function summarizeLedgerEntries(entries: Array<Record<string, unknown>>, fallbackCap: number) {
  let accrued = 0;
  let carried = 0;
  let used = 0;
  let reserved = 0;
  let adjusted = 0;
  let encashed = 0;
  let expired = 0;

  for (const e of entries) {
    const kind = String(e.kind || '');
    const days = Number(e.days || 0);
    if (kind === 'ACCRUAL') accrued += days;
    else if (kind === 'CARRYOVER') carried += days;
    else if (kind === 'USAGE') used += Math.abs(days);
    else if (kind === 'RESERVATION') reserved += days; // +reserve, -release
    else if (kind === 'ADJUSTMENT') adjusted += days;
    else if (kind === 'ENCASHMENT') encashed += Math.abs(days);
    else if (kind === 'EXPIRY') expired += Math.abs(days);
    else if (kind === 'REVERSAL') {
      // Positive reversal restores days back to available
      adjusted += days;
    }
  }

  const entitled = accrued > 0 ? accrued : fallbackCap;
  const available = round2(accrued + carried + adjusted - used - reserved - encashed - expired);
  return {
    entitled: round2(entitled),
    accrued: round2(accrued),
    carried: round2(carried),
    used: round2(used),
    reserved: round2(Math.max(0, reserved)),
    expiring: 0,
    adjusted: round2(adjusted),
    encashed: round2(encashed),
    available,
  };
}

/** Rebuild leaveBalances cache document from append-only leaveLedger inside a Firestore transaction. */
async function rebuildBalanceInTx(
  db: Firestore,
  tx: Transaction,
  emp: AnyDoc | null,
  empId: string,
  type: AnyDoc,
  year: number,
  extraLedgerEntry?: { kind: LeaveLedgerKind; days: number; requestId?: string; note: string; createdBy: string }
): Promise<AnyDoc> {
  const ledgerSnap = await tx.get(
    db.collection('leaveLedger')
      .where('empId', '==', empId)
      .where('typeId', '==', type.id)
      .where('year', '==', year)
  );

  const entries = ledgerSnap.docs.map((d) => d.data() as Record<string, unknown>);
  const now = new Date().toISOString();

  if (extraLedgerEntry) {
    const newLedgerRef = db.collection('leaveLedger').doc();
    const record = {
      empId,
      typeId: type.id,
      year,
      kind: extraLedgerEntry.kind,
      days: round2(extraLedgerEntry.days),
      requestId: extraLedgerEntry.requestId || '',
      note: extraLedgerEntry.note,
      createdBy: extraLedgerEntry.createdBy,
      createdAt: now,
    };
    tx.set(newLedgerRef, record);
    entries.push(record);
  }

  const fallbackCap = resolveEmployeeEntitlement(emp, type, `${year}-12-31`);
  const summary = summarizeLedgerEntries(entries, fallbackCap);

  // If employee has no ledger entries yet and type has a yearlyCap (not sick/unpaid/rotation/injury), display cap if accrued=0?
  // Better: keep ledger strictly append-only; expose available accurately.
  const bId = balanceDocId(empId, type.id, year);
  const balanceDoc: AnyDoc = {
    id: bId,
    empId,
    empNo: String(emp?.empNo || ''),
    empNameEn: String(emp?.nameEn || ''),
    empNameAr: String(emp?.nameAr || ''),
    typeId: type.id,
    year,
    ...summary,
    updatedAt: now,
  };
  tx.set(db.collection('leaveBalances').doc(bId), balanceDoc, { merge: true });
  return balanceDoc;
}

/** Build multi-layer approval chain based on leave type, employee manager, and request size. */
function buildApprovalChain(emp: AnyDoc | null, type: AnyDoc, workingDays: number): LeaveStep[] {
  const baseChain: string[] = Array.isArray(type.approvalChain) && type.approvalChain.length > 0
    ? [...type.approvalChain]
    : ['MANAGER', 'HR_OFFICER'];

  const extraOver = Number(type.extraLayerOverDays || 0);
  if (extraOver > 0 && workingDays > extraOver && !baseChain.includes('DEPT_HEAD')) {
    const hrIdx = baseChain.findIndex((r) => r.startsWith('HR'));
    if (hrIdx >= 0) baseChain.splice(hrIdx, 0, 'DEPT_HEAD');
    else baseChain.push('DEPT_HEAD');
  }

  const managerId = String(emp?.managerId || '');
  const steps: LeaveStep[] = [];
  let level = 1;

  for (const role of baseChain) {
    if (role === 'MANAGER' && !managerId) {
      // No direct manager -> escalate directly to HR_MANAGER
      if (!steps.some((s) => s.role === 'HR_MANAGER')) {
        steps.push({ level: level++, role: 'HR_MANAGER', decision: 'PENDING' });
      }
      continue;
    }
    const normalized = (['MANAGER', 'PROJECT_MANAGER', 'DEPT_HEAD', 'HR_OFFICER', 'HR_MANAGER'].includes(role)
      ? role
      : 'HR_OFFICER') as LeaveStep['role'];
    steps.push({
      level: level++,
      role: normalized,
      approverId: normalized === 'MANAGER' ? managerId : undefined,
      decision: 'PENDING',
    });
  }

  if (steps.length === 0) {
    steps.push({ level: 1, role: 'HR_MANAGER', decision: 'PENDING' });
  }
  return steps;
}

function statusFromNextStep(steps: LeaveStep[], idx: number): LeaveRequestStatus {
  if (idx >= steps.length) return 'APPROVED';
  const role = steps[idx].role;
  return role.startsWith('HR') ? 'PENDING_HR' : 'PENDING_MANAGER';
}

async function getActiveDelegatorsFor(db: Firestore, delegateEmpId: string, dateIso: string): Promise<string[]> {
  if (!delegateEmpId) return [];
  const snap = await db.collection('leaveDelegations')
    .where('delegateEmpId', '==', delegateEmpId)
    .where('active', '==', true)
    .get();
  return snap.docs
    .map((d) => d.data())
    .filter((d) => String(d.startDate) <= dateIso && String(d.endDate) >= dateIso)
    .map((d) => String(d.managerEmpId));
}

async function canActOnStep(
  db: Firestore,
  user: AuthedUserLike,
  step: LeaveStep,
  reqDoc: AnyDoc
): Promise<{ ok: boolean; onBehalfOf?: string }> {
  if (isSuperAdmin(user)) return { ok: true };
  if (step.role.startsWith('HR')) {
    return { ok: isHrUser(user) };
  }
  // HR can also step in on manager steps when escalated or no manager
  if (isHrUser(user)) return { ok: true };

  const myEmpId = user.claims.empId || '';
  if (!myEmpId) return { ok: false };

  // Direct assigned manager
  if (step.approverId && step.approverId === myEmpId) {
    return { ok: true };
  }
  // Fallback: team scope manager for department/project head step
  if ((step.role === 'DEPT_HEAD' || step.role === 'PROJECT_MANAGER') && isManagerOrHr(user)) {
    return { ok: true };
  }
  // Check active delegations
  const delegators = await getActiveDelegatorsFor(db, myEmpId, todayIso());
  if (step.approverId && delegators.includes(step.approverId)) {
    return { ok: true, onBehalfOf: step.approverId };
  }
  if (delegators.length > 0 && reqDoc.empId) {
    const empSnap = await db.collection('employees').doc(String(reqDoc.empId)).get();
    const empMgr = String(empSnap.data()?.managerId || '');
    if (empMgr && delegators.includes(empMgr)) {
      return { ok: true, onBehalfOf: empMgr };
    }
  }
  return { ok: false };
}

// --- Seed Helper ---

export async function seedLeaveInternal(db: Firestore, actor: ActorLike): Promise<{ seeded: boolean; typesCount: number }> {
  const now = new Date().toISOString();
  const batch = db.batch();

  // Ensure moduleRegistry entry for 'leave' is active and routed internally
  const leaveMod = DEFAULT_MODULES.find((m) => m.key === 'leave');
  if (leaveMod) {
    batch.set(db.collection('moduleRegistry').doc('leave'), {
      ...leaveMod,
      internalRoute: '/leave',
      url: '/leave',
      status: 'active',
    }, { merge: true });
  }

  // Settings
  const settingsRef = db.collection('leaveSettings').doc('default');
  const settingsSnap = await settingsRef.get();
  if (!settingsSnap.exists) {
    batch.set(settingsRef, { ...DEFAULT_LEAVE_SETTINGS, updatedAt: now });
  }

  // Leave types (idempotent)
  for (const t of DEFAULT_LEAVE_TYPES) {
    const ref = db.collection('leaveTypes').doc(t.id);
    const snap = await ref.get();
    if (!snap.exists) {
      batch.set(ref, { ...t, updatedAt: now });
    }
  }

  // Holidays
  for (const h of DEFAULT_HOLIDAY_CALENDAR) {
    const ref = db.collection('holidayCalendar').doc(h.id);
    const snap = await ref.get();
    if (!snap.exists) {
      batch.set(ref, h);
    }
  }

  await batch.commit();

  // Seed opening annual/casual/permission balances for active employees if they have zero ledger entries for current year
  const yr = currentYear();
  const empSnap = await db.collection('employees').where('status', 'in', ['ACTIVE', 'ON_LEAVE']).limit(100).get();
  for (const empDoc of empSnap.docs) {
    const emp = { id: empDoc.id, ...empDoc.data() } as AnyDoc;
    for (const typeId of ['lt_annual', 'lt_casual', 'lt_permission']) {
      const existing = await db.collection('leaveLedger')
        .where('empId', '==', emp.id)
        .where('typeId', '==', typeId)
        .where('year', '==', yr)
        .limit(1)
        .get();
      if (existing.empty) {
        const typeDef = DEFAULT_LEAVE_TYPES.find((x) => x.id === typeId);
        if (!typeDef) continue;
        const openingDays = resolveEmployeeEntitlement(emp, typeDef as unknown as AnyDoc, `${yr}-12-31`);
        await db.runTransaction(async (tx) => {
          await rebuildBalanceInTx(db, tx, emp, emp.id, typeDef as unknown as AnyDoc, yr, {
            kind: 'ACCRUAL',
            days: openingDays,
            note: openingDays > typeDef.yearlyCap
              ? `Opening ${yr} balance (age/service threshold applied)`
              : `Opening ${yr} balance (placeholder seed — HR verify)`,
            createdBy: actor.uid,
          });
        });
      }
    }
  }

  return { seeded: true, typesCount: DEFAULT_LEAVE_TYPES.length };
}

// --- Termination Encashment Helper (called from server.ts PATCH /api/employees/:id) ---

export async function createTerminationEncashment(
  db: Firestore,
  empId: string,
  terminationDate: string,
  actor: ActorLike,
  writeAuditLog: LeaveRouteDeps['writeAuditLog']
): Promise<void> {
  const yr = toYear(terminationDate || todayIso());
  const empSnap = await db.collection('employees').doc(empId).get();
  const emp = empSnap.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;
  if (!emp) return;

  const balSnap = await db.collection('leaveBalances')
    .where('empId', '==', empId)
    .where('year', '==', yr)
    .get();

  for (const bDoc of balSnap.docs) {
    const bal = bDoc.data();
    const available = Number(bal.available || 0);
    if (available <= 0) continue;
    const typeSnap = await db.collection('leaveTypes').doc(String(bal.typeId)).get();
    if (!typeSnap.exists) continue;
    const typeData = { id: typeSnap.id, ...typeSnap.data() } as AnyDoc;
    if (typeData.category !== 'PAID' || typeData.unit !== 'DAYS') continue;

    const encRef = db.collection('leaveEncashments').doc();
    const now = new Date().toISOString();
    const record = {
      id: encRef.id,
      empId,
      empNo: String(emp.empNo || ''),
      empNameEn: String(emp.nameEn || ''),
      empNameAr: String(emp.nameAr || ''),
      typeId: typeData.id,
      year: yr,
      days: round2(available),
      trigger: 'TERMINATION',
      status: 'PENDING_PAYROLL',
      terminationDate,
      note: 'Auto-calculated remaining balance upon termination',
      createdBy: actor.uid,
      createdAt: now,
    };

    await db.runTransaction(async (tx) => {
      tx.set(encRef, record);
      await rebuildBalanceInTx(db, tx, emp, empId, typeData, yr, {
        kind: 'ENCASHMENT',
        days: available,
        requestId: encRef.id,
        note: `Termination encashment (${terminationDate})`,
        createdBy: actor.uid,
      });
    });

    await writeAuditLog(actor, 'leave.encashment.termination', 'leaveEncashments', encRef.id, null, record);
    await sendUnpaidToPayrollHook(db, {
      empId,
      requestId: encRef.id,
      days: round2(available),
      type: 'ENCASHMENT',
      summary: `Termination encashment for ${typeData.code}`,
    });
  }
}

// --- Route Registration ---

export function registerLeaveRoutes(app: Express, deps: LeaveRouteDeps): void {
  const { db, requireAuth, requireModulePerm, writeAuditLog, handleServerError } = deps;

  // --- Seed ---
  app.post('/api/leave/seed', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const result = await seedLeaveInternal(db, user);
      await writeAuditLog(user, 'leave.seed', 'leaveSettings', 'default', null, result);
      res.json(result);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Dashboard ---
  app.get('/api/leave/dashboard', requireAuth, requireModulePerm('leave', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const myEmpId = user.claims.empId || '';
      const hr = isHrUser(user);
      const today = todayIso();
      const weekEnd = addDays(today, 7);
      const yr = currentYear();

      const [reqSnap, balSnap, typesSnap, delSnap] = await Promise.all([
        db.collection('leaveRequests').limit(400).get(),
        myEmpId
          ? db.collection('leaveBalances').where('empId', '==', myEmpId).where('year', '==', yr).get()
          : db.collection('leaveBalances').where('year', '==', yr).limit(50).get(),
        db.collection('leaveTypes').get(),
        myEmpId
          ? db.collection('leaveDelegations').where('delegateEmpId', '==', myEmpId).where('active', '==', true).get()
          : Promise.resolve({ docs: [] }),
      ]);

      const requests = reqSnap.docs.map((d) => ({ id: d.id, ...d.data() } as AnyDoc));
      const typesMap = new Map<string, AnyDoc>(typesSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
      const activeDelegators = delSnap.docs
        .map((d) => d.data())
        .filter((d) => String(d.startDate) <= today && String(d.endDate) >= today)
        .map((d) => String(d.managerEmpId));

      const myBalances = balSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as AnyDoc))
        .filter((b) => !myEmpId || b.empId === myEmpId)
        .map((b) => ({
          ...b,
          typeNameEn: typesMap.get(String(b.typeId))?.nameEn || b.typeId,
          typeNameAr: typesMap.get(String(b.typeId))?.nameAr || b.typeId,
          color: typesMap.get(String(b.typeId))?.color || '#0F766E',
          unit: typesMap.get(String(b.typeId))?.unit || 'DAYS',
        }));

      const nextLeave = requests
        .filter((r) => r.empId === myEmpId && ['APPROVED', 'IN_PROGRESS', 'PENDING_MANAGER', 'PENDING_HR'].includes(String(r.status)) && String(r.endDate) >= today)
        .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)))[0] || null;

      const outToday = requests.filter((r) =>
        ['APPROVED', 'IN_PROGRESS'].includes(String(r.status)) &&
        String(r.startDate) <= today && String(r.endDate) >= today
      );
      const outThisWeek = requests.filter((r) =>
        ['APPROVED', 'IN_PROGRESS'].includes(String(r.status)) &&
        datesOverlap(String(r.startDate), String(r.endDate), today, weekEnd)
      );

      const pendingManager = requests.filter((r) => r.status === 'PENDING_MANAGER');
      const pendingHr = requests.filter((r) => r.status === 'PENDING_HR');
      const myPendingApprovals = requests.filter((r) => {
        if (r.status !== 'PENDING_MANAGER' && r.status !== 'PENDING_HR') return false;
        const steps = (r.steps as LeaveStep[]) || [];
        const step = steps[Number(r.currentStepIndex || 0)];
        if (!step) return false;
        if (hr && step.role.startsWith('HR')) return true;
        if (hr) return true;
        if (step.approverId && (step.approverId === myEmpId || activeDelegators.includes(step.approverId))) return true;
        return false;
      });

      const overstayCount = requests.filter((r) => Boolean(r.overstayFlag) || Boolean(r.noReturnFlag)).length;
      const expiringBalances = hr
        ? (await db.collection('leaveBalances').where('year', '==', yr).where('expiring', '>', 0).limit(50).get()).size
        : 0;

      res.json({
        roleView: hr ? 'HR' : isManagerOrHr(user) ? 'MANAGER' : 'EMPLOYEE',
        myBalances,
        nextLeave,
        pendingApprovalsCount: myPendingApprovals.length,
        pendingManagerCount: pendingManager.length,
        pendingHrCount: pendingHr.length,
        outToday: outToday.slice(0, 12),
        outThisWeek: outThisWeek.slice(0, 20),
        overstayCount,
        expiringBalances,
        typesCount: typesSnap.size,
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Settings ---
  app.get('/api/leave/settings', requireAuth, requireModulePerm('leave', 'view'), async (_req, res) => {
    try {
      res.json({ settings: await getLeaveSettings(db) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.put('/api/leave/settings', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const schema = z.object({
        weekendDays: z.array(z.number().int().min(0).max(6)).optional(),
        defaultTimezone: z.string().min(1).optional(),
        escalationHours: z.number().min(1).max(720).optional(),
        reminderHours: z.number().min(1).max(720).optional(),
        yearEndWarnDays: z.number().min(1).max(120).optional(),
        hideLeaveTypeOnCalendar: z.boolean().optional(),
        allowSelfCancelPending: z.boolean().optional(),
        rotationDefaultOnDays: z.number().min(1).max(180).optional(),
        rotationDefaultOffDays: z.number().min(1).max(180).optional(),
      });
      const parsed = schema.parse(req.body);
      const before = await getLeaveSettings(db);
      const after = { ...before, ...parsed, updatedAt: new Date().toISOString() };
      await db.collection('leaveSettings').doc('default').set(after, { merge: true });
      await writeAuditLog(user, 'leave.settings.update', 'leaveSettings', 'default', before, after);
      res.json({ settings: after });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Leave Types & Policies ---
  app.get('/api/leave/types', requireAuth, requireModulePerm('leave', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('leaveTypes').get();
      const types = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AnyDoc))
        .sort((a, b) => String(a.code || '').localeCompare(String(b.code || '')));
      res.json({ types });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/leave/types', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const schema = z.object({
        id: z.string().optional(),
        code: z.string().min(2).max(32),
        nameEn: z.string().min(2).max(120),
        nameAr: z.string().min(2).max(120),
        category: z.enum(['PAID', 'UNPAID', 'SPECIAL', 'SICK', 'COMP_OFF', 'ROTATION', 'PERMISSION']).default('PAID'),
        color: z.string().default('#0F766E'),
        unit: z.enum(['DAYS', 'HOURS']).default('DAYS'),
        yearlyCap: z.number().min(0).max(366),
        monthlyCapHours: z.number().min(0).max(100).optional(),
        accrualMode: z.enum(['MONTHLY', 'YEARLY', 'NONE']).default('NONE'),
        startAfterProbation: z.boolean().default(false),
        serviceThresholdYears: z.number().min(0).optional(),
        higherEntitlement: z.number().min(0).optional(),
        ageThresholdYears: z.number().min(0).max(120).optional(),
        ageEntitlement: z.number().min(0).max(366).optional(),
        carryOverCap: z.number().min(0).default(0),
        allowNegative: z.boolean().default(false),
        negativeLimit: z.number().min(0).default(0),
        deductHolidaysInside: z.boolean().default(false),
        requireAttachment: z.boolean().default(false),
        attachmentAfterDays: z.number().min(0).optional(),
        onceInService: z.boolean().optional(),
        minServiceMonths: z.number().min(0).default(0),
        eligibleGender: z.enum(['ALL', 'MALE', 'FEMALE']).default('ALL'),
        excludeDailyWageProject: z.boolean().default(false),
        showNameOnCalendar: z.boolean().default(false),
        hrCreatedOnly: z.boolean().optional(),
        deductionMode: z.enum(['BALANCE', 'SALARY', 'NONE']).optional(),
        skipBalanceDeduction: z.boolean().optional(),
        extraLayerOverDays: z.number().min(0).optional(),
        approvalChain: z.array(z.string()).default(['MANAGER', 'HR_OFFICER']),
        isPlaceholder: z.boolean().optional(),
        active: z.boolean().default(true),
      });
      const data = schema.parse(req.body);
      const id = data.id || `lt_${data.code.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
      const ref = db.collection('leaveTypes').doc(id);
      const beforeSnap = await ref.get();
      const deductionMode = data.deductionMode
        || (data.category === 'UNPAID' ? 'SALARY' : data.skipBalanceDeduction ? 'NONE' : 'BALANCE');
      const record = {
        ...data,
        id,
        code: data.code.toUpperCase(),
        deductionMode,
        skipBalanceDeduction: deductionMode !== 'BALANCE',
        updatedAt: new Date().toISOString(),
      };
      await ref.set(record, { merge: true });
      await writeAuditLog(user, beforeSnap.exists ? 'leave.type.update' : 'leave.type.create', 'leaveTypes', id, beforeSnap.exists ? beforeSnap.data() || null : null, record);
      res.json({ type: record });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.delete('/api/leave/types/:id', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const id = req.params.id;
      const ref = db.collection('leaveTypes').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      await ref.delete();
      await writeAuditLog(user, 'leave.type.delete', 'leaveTypes', id, snap.data() || null, null);
      res.json({ deleted: true, id });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Shared Holiday Calendar ---
  app.get('/api/leave/holidays', requireAuth, requireModulePerm('leave', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('holidayCalendar').get();
      const holidays = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AnyDoc))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
      res.json({ holidays });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/leave/holidays', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const schema = z.object({
        id: z.string().optional(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        nameEn: z.string().min(2).max(120),
        nameAr: z.string().min(2).max(120),
        country: z.string().default('EG'),
        isPaid: z.boolean().default(true),
        active: z.boolean().default(true),
      });
      const data = schema.parse(req.body);
      const id = data.id || `hol_${data.date.replace(/-/g, '_')}`;
      const ref = db.collection('holidayCalendar').doc(id);
      const record = { ...data, id };
      await ref.set(record, { merge: true });
      await writeAuditLog(user, 'leave.holiday.save', 'holidayCalendar', id, null, record);
      res.json({ holiday: record });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.delete('/api/leave/holidays/:id', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const id = req.params.id;
      const ref = db.collection('holidayCalendar').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      await ref.delete();
      await writeAuditLog(user, 'leave.holiday.delete', 'holidayCalendar', id, snap.data() || null, null);
      res.json({ deleted: true, id });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Preview (working days, balance after, blackouts, conflicts, eligibility) ---
  app.post('/api/leave/preview', requireAuth, requireModulePerm('leave', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        empId: z.string().optional(),
        typeId: z.string().min(1),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        partOfDay: z.enum(['FULL', 'AM', 'PM', 'HOURS']).default('FULL'),
        hours: z.number().optional(),
      });
      const input = schema.parse(req.body);
      const empId = (isHrUser(user) && input.empId) ? input.empId : (user.claims.empId || input.empId || '');

      const [settings, holidaySet, typeSnap, empSnap, balSnap, reqSnap, blackoutsSnap] = await Promise.all([
        getLeaveSettings(db),
        getHolidaySet(db),
        db.collection('leaveTypes').doc(input.typeId).get(),
        empId ? db.collection('employees').doc(empId).get() : Promise.resolve(null),
        empId ? db.collection('leaveBalances').doc(balanceDocId(empId, input.typeId, toYear(input.startDate))).get() : Promise.resolve(null),
        empId ? db.collection('leaveRequests').where('empId', '==', empId).get() : Promise.resolve({ docs: [] }),
        db.collection('leaveBlackouts').where('active', '==', true).get(),
      ]);

      if (!typeSnap.exists) {
        res.status(404).json({ error: 'LEAVE_TYPE_NOT_FOUND' });
        return;
      }
      const type = { id: typeSnap.id, ...typeSnap.data() } as AnyDoc;
      const emp = empSnap?.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;

      const calc = computeWorkingDays({
        startDate: input.startDate,
        endDate: input.endDate,
        partOfDay: input.partOfDay,
        hours: input.hours,
        weekendDays: (settings.weekendDays as number[]) || [5],
        holidaySet,
        deductHolidaysInside: Boolean(type.deductHolidaysInside),
        unit: String(type.unit || 'DAYS'),
      });

      const deductionMode = getDeductionMode(type);
      const unlimited = isUnlimitedType(type);
      const currentAvailable = balSnap?.exists ? Number(balSnap.data()?.available || 0) : 0;
      const balanceAfter = (deductionMode !== 'BALANCE' || unlimited)
        ? currentAvailable
        : round2(currentAvailable - calc.workingDays);

      const warnings: string[] = [];
      const blockers: string[] = [];

      if (input.endDate < input.startDate) blockers.push('End date must be on or after start date.');
      if (calc.workingDays <= 0) blockers.push('Selected dates contain zero working days.');

      // Eligibility checks
      if (emp) {
        if (type.excludeDailyWageProject && String(emp.typeId || '').toLowerCase() === 'project') {
          blockers.push('Daily-wage PROJECT workers are not eligible for this leave type by default.');
        }
        const gender = String(emp.gender || '').toUpperCase();
        if (type.eligibleGender && type.eligibleGender !== 'ALL' && gender && gender !== type.eligibleGender) {
          blockers.push(`This leave type is restricted to ${type.eligibleGender} employees.`);
        }
        const minM = Number(type.minServiceMonths || 0);
        if (minM > 0 && monthsBetween(String(emp.hireDate || ''), input.startDate) < minM) {
          blockers.push(`Requires at least ${minM} months of service.`);
        }
      }

      if (type.hrCreatedOnly && !isHrUser(user)) {
        blockers.push('Only HR can create this leave type.');
      }
      if (balSnap?.exists && (balSnap.data()?.suspended || balSnap.data()?.status === 'SUSPENDED')) {
        blockers.push('This leave balance is currently suspended by HR.');
      }

      // Balance check / salary notice / unlimited
      if (deductionMode === 'SALARY') {
        warnings.push('This leave type deducts from salary (sent to Payroll on approval).');
      } else if (deductionMode === 'BALANCE' && !unlimited) {
        const minAllowed = type.allowNegative ? -Number(type.negativeLimit || 0) : 0;
        if (balanceAfter < minAllowed) {
          blockers.push(`Insufficient balance (available: ${currentAvailable}, required: ${calc.workingDays}).`);
        }
      }

      // Overlapping own requests
      const overlaps = reqSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as AnyDoc))
        .filter((r) =>
          !['REJECTED', 'WITHDRAWN', 'CANCELLED', 'RECALLED'].includes(String(r.status)) &&
          datesOverlap(String(r.startDate), String(r.endDate), input.startDate, input.endDate)
        );
      if (overlaps.length > 0) {
        blockers.push(`Overlaps with ${overlaps.length} existing leave request(s).`);
      }

      // Attachment requirement check
      if (type.requireAttachment && calc.workingDays > Number(type.attachmentAfterDays ?? -1)) {
        warnings.push('Supporting document / certificate is required for this request.');
      }

      // Blackouts
      for (const bDoc of blackoutsSnap.docs) {
        const b = bDoc.data();
        if (!datesOverlap(String(b.startDate), String(b.endDate), input.startDate, input.endDate)) continue;
        const applies = b.scopeType === 'ALL'
          || (b.scopeType === 'DEPT' && emp && emp.deptId === b.scopeId);
        if (!applies) continue;
        if (b.mode === 'BLOCK') blockers.push(`Blackout period: ${b.nameEn} (${b.startDate} to ${b.endDate})`);
        else warnings.push(`Blackout warning: ${b.nameEn} (${b.startDate} to ${b.endDate})`);
      }

      // Mission overlap hook
      const missionCheck = await checkMissionOverlapHook(db, empId, input.startDate, input.endDate);
      if (missionCheck.hasOverlap && missionCheck.message) warnings.push(missionCheck.message);

      res.json({
        ...calc,
        unit: type.unit || 'DAYS',
        isUnlimited: unlimited,
        currentAvailable,
        balanceAfter,
        warnings,
        blockers,
        approvalChain: buildApprovalChain(emp, type, calc.workingDays),
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- List & Create Requests ---
  app.get('/api/leave/requests', requireAuth, requireModulePerm('leave', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const myEmpId = user.claims.empId || '';
      const hr = isHrUser(user);
      const mine = req.query.mine === 'true';
      const pendingInbox = req.query.inbox === 'true';
      const statusFilter = String(req.query.status || '');

      const snap = await db.collection('leaveRequests').limit(400).get();
      let items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AnyDoc));

      if (mine) {
        items = items.filter((r) => r.empId === myEmpId);
      } else if (pendingInbox) {
        const delegators = await getActiveDelegatorsFor(db, myEmpId, todayIso());
        items = items.filter((r) => {
          if (r.status !== 'PENDING_MANAGER' && r.status !== 'PENDING_HR') return false;
          const steps = (r.steps as LeaveStep[]) || [];
          const step = steps[Number(r.currentStepIndex || 0)];
          if (!step) return false;
          if (hr) return true;
          if (step.approverId && (step.approverId === myEmpId || delegators.includes(step.approverId))) return true;
          if ((step.role === 'DEPT_HEAD' || step.role === 'PROJECT_MANAGER') && isManagerOrHr(user)) return true;
          return false;
        });
      } else if (!hr) {
        // Non-HR sees own + team requests
        if (isManagerOrHr(user)) {
          const teamSnap = myEmpId
            ? await db.collection('employees').where('managerId', '==', myEmpId).get()
            : { docs: [] };
          const teamIds = new Set([myEmpId, ...teamSnap.docs.map((d) => d.id)]);
          items = items.filter((r) => teamIds.has(String(r.empId)) || r.delegateEmpId === myEmpId);
        } else {
          items = items.filter((r) => r.empId === myEmpId || r.delegateEmpId === myEmpId);
        }
      }

      if (statusFilter) {
        items = items.filter((r) => r.status === statusFilter);
      }

      items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      res.json({ requests: items });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/leave/requests', requireAuth, requireModulePerm('leave', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        empId: z.string().optional(),
        typeId: z.string().min(1),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        partOfDay: z.enum(['FULL', 'AM', 'PM', 'HOURS']).default('FULL'),
        hours: z.number().optional(),
        reason: z.string().max(1000).default(''),
        attachmentUrl: z.string().max(1000).optional(),
        attachmentName: z.string().max(255).optional(),
        delegateEmpId: z.string().optional(),
        handoverNote: z.string().max(1000).optional(),
        asDraft: z.boolean().default(false),
      });
      const input = schema.parse(req.body);
      const hr = isHrUser(user);
      const empId = (hr && input.empId) ? input.empId : (user.claims.empId || input.empId || '');
      if (!empId) {
        res.status(400).json({ error: 'EMP_ID_REQUIRED', message: 'Your account is not linked to an employee profile.' });
        return;
      }

      const [settings, holidaySet, typeSnap, empSnap] = await Promise.all([
        getLeaveSettings(db),
        getHolidaySet(db),
        db.collection('leaveTypes').doc(input.typeId).get(),
        db.collection('employees').doc(empId).get(),
      ]);

      if (!typeSnap.exists) {
        res.status(404).json({ error: 'LEAVE_TYPE_NOT_FOUND' });
        return;
      }
      const type = { id: typeSnap.id, ...typeSnap.data() } as AnyDoc;
      const emp = empSnap.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;

      if (type.hrCreatedOnly && !hr) {
        res.status(403).json({ error: 'HR_ONLY_LEAVE_TYPE' });
        return;
      }

      const calc = computeWorkingDays({
        startDate: input.startDate,
        endDate: input.endDate,
        partOfDay: input.partOfDay,
        hours: input.hours,
        weekendDays: (settings.weekendDays as number[]) || [5],
        holidaySet,
        deductHolidaysInside: Boolean(type.deductHolidaysInside),
        unit: String(type.unit || 'DAYS'),
      });

      if (calc.workingDays <= 0) {
        res.status(400).json({ error: 'ZERO_WORKING_DAYS', message: 'Selected dates have zero working days.' });
        return;
      }

      // Hard blackout enforcement
      if (!input.asDraft && !hr) {
        const blackoutsSnap = await db.collection('leaveBlackouts').where('active', '==', true).get();
        for (const bDoc of blackoutsSnap.docs) {
          const b = bDoc.data();
          if (b.mode !== 'BLOCK') continue;
          if (!datesOverlap(String(b.startDate), String(b.endDate), input.startDate, input.endDate)) continue;
          if (b.scopeType === 'ALL' || (b.scopeType === 'DEPT' && emp && emp.deptId === b.scopeId)) {
            res.status(409).json({ error: 'BLACKOUT_BLOCK', message: `Blocked by blackout period: ${b.nameEn}` });
            return;
          }
        }
      }

      const steps = buildApprovalChain(emp, type, calc.workingDays);
      const status: LeaveRequestStatus = input.asDraft ? 'DRAFT' : statusFromNextStep(steps, 0);
      const yr = toYear(input.startDate);
      const now = new Date().toISOString();
      const reqRef = db.collection('leaveRequests').doc();

      const requestDoc: AnyDoc = {
        id: reqRef.id,
        empId,
        empNo: String(emp?.empNo || ''),
        empNameEn: String(emp?.nameEn || user.displayName || user.email),
        empNameAr: String(emp?.nameAr || ''),
        deptId: String(emp?.deptId || ''),
        typeId: type.id,
        typeCode: String(type.code || ''),
        typeNameEn: String(type.nameEn || ''),
        typeNameAr: String(type.nameAr || ''),
        startDate: input.startDate,
        endDate: input.endDate,
        partOfDay: input.partOfDay,
        hours: input.hours || 0,
        workingDays: calc.workingDays,
        holidayDaysInside: calc.holidayDaysInside,
        restDaysInside: calc.restDaysInside,
        reason: input.reason,
        attachmentUrl: input.attachmentUrl || '',
        attachmentName: input.attachmentName || '',
        delegateEmpId: input.delegateEmpId || '',
        handoverNote: input.handoverNote || '',
        status,
        steps,
        currentStepIndex: 0,
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
      };

      // Transactional reservation so two simultaneous requests cannot overdraw a balance
      await db.runTransaction(async (tx) => {
        const balDocSnap = await tx.get(db.collection('leaveBalances').doc(balanceDocId(empId, type.id, yr)));
        if (balDocSnap.exists && (balDocSnap.data()?.suspended || balDocSnap.data()?.status === 'SUSPENDED')) {
          throw new Error('BALANCE_SUSPENDED');
        }
        if (!input.asDraft && getDeductionMode(type) === 'BALANCE' && !isUnlimitedType(type)) {
          const bal = await rebuildBalanceInTx(db, tx, emp, empId, type, yr);
          const minAllowed = type.allowNegative ? -Number(type.negativeLimit || 0) : 0;
          if (Number(bal.available) - calc.workingDays < minAllowed) {
            throw new Error(`INSUFFICIENT_BALANCE:${bal.available}`);
          }
          await rebuildBalanceInTx(db, tx, emp, empId, type, yr, {
            kind: 'RESERVATION',
            days: calc.workingDays,
            requestId: reqRef.id,
            note: `Reserved for ${type.code} (${input.startDate} → ${input.endDate})`,
            createdBy: user.uid,
          });
        }
        tx.set(reqRef, requestDoc);
      });

      await writeAuditLog(user, input.asDraft ? 'leave.request.draft' : 'leave.request.submit', 'leaveRequests', reqRef.id, null, requestDoc);

      if (!input.asDraft) {
        await createNotification(db, {
          empId: steps[0]?.approverId || '',
          titleEn: 'New Leave Request Pending',
          titleAr: 'طلب إجازة جديد بانتظار الموافقة',
          bodyEn: `${requestDoc.empNameEn} requested ${calc.workingDays} ${type.unit === 'HOURS' ? 'hours' : 'day(s)'} (${type.nameEn}).`,
          bodyAr: `طلب ${requestDoc.empNameAr || requestDoc.empNameEn} إجازة (${type.nameAr}) لمدة ${calc.workingDays}.`,
          route: '/leave/approvals',
        });
      }

      res.status(201).json({ request: requestDoc });
    } catch (err) {
      if (err instanceof Error && err.message === 'BALANCE_SUSPENDED') {
        res.status(409).json({
          error: 'BALANCE_SUSPENDED',
          message: 'This leave balance is currently suspended by HR.',
        });
        return;
      }
      if (err instanceof Error && err.message.startsWith('INSUFFICIENT_BALANCE:')) {
        res.status(409).json({
          error: 'INSUFFICIENT_BALANCE',
          message: `Insufficient leave balance (available: ${err.message.split(':')[1]}).`,
        });
        return;
      }
      handleServerError(res, err);
    }
  });

  // --- Decide (Approve / Reject step) ---
  app.post('/api/leave/requests/:id/decide', requireAuth, requireModulePerm('leave', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        decision: z.enum(['APPROVED', 'REJECTED']),
        note: z.string().max(500).default(''),
      });
      const { decision, note } = schema.parse(req.body);
      const id = req.params.id;
      const ref = db.collection('leaveRequests').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = { id: snap.id, ...snap.data() } as AnyDoc;
      if (!['PENDING_MANAGER', 'PENDING_HR'].includes(String(before.status))) {
        res.status(409).json({ error: 'NOT_PENDING', message: 'Request is not awaiting approval.' });
        return;
      }
      if (decision === 'REJECTED' && !note.trim()) {
        res.status(400).json({ error: 'REASON_REQUIRED', message: 'Rejection reason is required.' });
        return;
      }

      const steps = [...((before.steps as LeaveStep[]) || [])];
      const idx = Number(before.currentStepIndex || 0);
      const step = steps[idx];
      if (!step) {
        res.status(409).json({ error: 'INVALID_STEP' });
        return;
      }

      const authCheck = await canActOnStep(db, user, step, before);
      if (!authCheck.ok) {
        res.status(403).json({ error: 'FORBIDDEN_APPROVER' });
        return;
      }

      const now = new Date().toISOString();
      steps[idx] = {
        ...step,
        decision,
        actedBy: user.email || user.uid,
        onBehalfOf: authCheck.onBehalfOf,
        note,
        at: now,
      };

      const nextIdx = decision === 'APPROVED' ? idx + 1 : idx;
      const nextStatus: LeaveRequestStatus = decision === 'REJECTED'
        ? 'REJECTED'
        : statusFromNextStep(steps, nextIdx);

      const typeSnap = await db.collection('leaveTypes').doc(String(before.typeId)).get();
      const type = { id: typeSnap.id, ...typeSnap.data() } as AnyDoc;
      const empSnap = await db.collection('employees').doc(String(before.empId)).get();
      const emp = empSnap.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;
      const yr = toYear(String(before.startDate));
      const days = Number(before.workingDays || 0);

      const after: AnyDoc = {
        ...before,
        steps,
        currentStepIndex: nextIdx,
        status: nextStatus,
        updatedAt: now,
      };

      await db.runTransaction(async (tx) => {
        if (getDeductionMode(type) === 'BALANCE' && !isUnlimitedType(type) && days > 0) {
          if (nextStatus === 'REJECTED') {
            await rebuildBalanceInTx(db, tx, emp, String(before.empId), type, yr, {
              kind: 'RESERVATION',
              days: -days,
              requestId: id,
              note: `Released reservation on rejection: ${note}`,
              createdBy: user.uid,
            });
          } else if (nextStatus === 'APPROVED') {
            await rebuildBalanceInTx(db, tx, emp, String(before.empId), type, yr, {
              kind: 'RESERVATION',
              days: -days,
              requestId: id,
              note: `Converted reservation to usage`,
              createdBy: user.uid,
            });
            await rebuildBalanceInTx(db, tx, emp, String(before.empId), type, yr, {
              kind: 'USAGE',
              days: days,
              requestId: id,
              note: `Approved ${type.code} (${before.startDate} → ${before.endDate})`,
              createdBy: user.uid,
            });
          }
        }
        tx.set(ref, after, { merge: true });
      });

      await writeAuditLog(user, `leave.request.${decision.toLowerCase()}`, 'leaveRequests', id, before, after);

      if (nextStatus === 'APPROVED') {
        await syncLeaveToAttendanceHook(db, after, 'APPROVE');
        if (getDeductionMode(type) === 'SALARY') {
          await sendUnpaidToPayrollHook(db, { empId: String(before.empId), requestId: id, days, type: 'UNPAID' });
        }
      }

      await createNotification(db, {
        empId: String(before.empId),
        titleEn: `Leave Request ${nextStatus}`,
        titleAr: nextStatus === 'APPROVED' ? 'تمت الموافقة على طلب الإجازة' : nextStatus === 'REJECTED' ? 'تم رفض طلب الإجازة' : 'تم تحديث طلب الإجازة',
        bodyEn: `${type.nameEn} (${before.startDate} → ${before.endDate})${note ? ` — ${note}` : ''}`,
        bodyAr: `${type.nameAr} (${before.startDate} → ${before.endDate})`,
        route: '/leave/my',
      });

      res.json({ request: after });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Withdraw ---
  app.post('/api/leave/requests/:id/withdraw', requireAuth, requireModulePerm('leave', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = req.params.id;
      const ref = db.collection('leaveRequests').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = { id: snap.id, ...snap.data() } as AnyDoc;
      if (before.empId !== user.claims.empId && !isHrUser(user)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      if (!['DRAFT', 'PENDING_MANAGER', 'PENDING_HR'].includes(String(before.status))) {
        res.status(409).json({ error: 'CANNOT_WITHDRAW' });
        return;
      }

      const wasPending = before.status !== 'DRAFT';
      const typeSnap = await db.collection('leaveTypes').doc(String(before.typeId)).get();
      const type = { id: typeSnap.id, ...typeSnap.data() } as AnyDoc;
      const empSnap = await db.collection('employees').doc(String(before.empId)).get();
      const emp = empSnap.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;
      const yr = toYear(String(before.startDate));
      const now = new Date().toISOString();
      const after = { ...before, status: 'WITHDRAWN', updatedAt: now };

      await db.runTransaction(async (tx) => {
        if (wasPending && getDeductionMode(type) === 'BALANCE' && Number(before.workingDays || 0) > 0) {
          await rebuildBalanceInTx(db, tx, emp, String(before.empId), type, yr, {
            kind: 'RESERVATION',
            days: -Number(before.workingDays || 0),
            requestId: id,
            note: 'Released reservation on withdrawal',
            createdBy: user.uid,
          });
        }
        tx.set(ref, after, { merge: true });
      });

      await writeAuditLog(user, 'leave.request.withdraw', 'leaveRequests', id, before, after);
      res.json({ request: after });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Cancel approved leave (HR reversal) ---
  app.post('/api/leave/requests/:id/cancel', requireAuth, requireModulePerm('leave', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const { reason = '' } = z.object({ reason: z.string().max(500).default('') }).parse(req.body || {});
      const id = req.params.id;
      const ref = db.collection('leaveRequests').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = { id: snap.id, ...snap.data() } as AnyDoc;
      if (!['APPROVED', 'IN_PROGRESS'].includes(String(before.status))) {
        res.status(409).json({ error: 'NOT_APPROVED' });
        return;
      }

      const typeSnap = await db.collection('leaveTypes').doc(String(before.typeId)).get();
      const type = { id: typeSnap.id, ...typeSnap.data() } as AnyDoc;
      const empSnap = await db.collection('employees').doc(String(before.empId)).get();
      const emp = empSnap.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;
      const yr = toYear(String(before.startDate));
      const now = new Date().toISOString();
      const after = { ...before, status: 'CANCELLED', cancelReason: reason, updatedAt: now };

      await db.runTransaction(async (tx) => {
        if (getDeductionMode(type) === 'BALANCE' && Number(before.workingDays || 0) > 0) {
          await rebuildBalanceInTx(db, tx, emp, String(before.empId), type, yr, {
            kind: 'REVERSAL',
            days: Number(before.workingDays || 0),
            requestId: id,
            note: `Reversal on cancellation: ${reason}`,
            createdBy: user.uid,
          });
        }
        tx.set(ref, after, { merge: true });
      });

      await writeAuditLog(user, 'leave.request.cancel', 'leaveRequests', id, before, after);
      await syncLeaveToAttendanceHook(db, after, 'CANCEL');
      res.json({ request: after });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Recall employee to site (restores only unused days) ---
  app.post('/api/leave/requests/:id/recall', requireAuth, requireModulePerm('leave', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const schema = z.object({
        actualDays: z.number().min(0),
        note: z.string().max(500).default('Recalled to site'),
      });
      const { actualDays, note } = schema.parse(req.body);
      const id = req.params.id;
      const ref = db.collection('leaveRequests').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = { id: snap.id, ...snap.data() } as AnyDoc;
      const approvedDays = Number(before.workingDays || 0);
      const unused = round2(Math.max(0, approvedDays - actualDays));

      const typeSnap = await db.collection('leaveTypes').doc(String(before.typeId)).get();
      const type = { id: typeSnap.id, ...typeSnap.data() } as AnyDoc;
      const empSnap = await db.collection('employees').doc(String(before.empId)).get();
      const emp = empSnap.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;
      const yr = toYear(String(before.startDate));
      const now = new Date().toISOString();
      const after = {
        ...before,
        status: 'RECALLED',
        actualDays: round2(actualDays),
        returnedAt: now,
        recalledAt: now,
        updatedAt: now,
      };

      await db.runTransaction(async (tx) => {
        if (getDeductionMode(type) === 'BALANCE' && unused > 0) {
          await rebuildBalanceInTx(db, tx, emp, String(before.empId), type, yr, {
            kind: 'REVERSAL',
            days: unused,
            requestId: id,
            note: `Recall to site — restored ${unused} unused day(s). ${note}`,
            createdBy: user.uid,
          });
        }
        tx.set(ref, after, { merge: true });
      });

      await writeAuditLog(user, 'leave.request.recall', 'leaveRequests', id, before, after);
      await syncLeaveToAttendanceHook(db, after, 'RECALL');
      res.json({ request: after, restoredDays: unused });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Actuals Confirmation / Return-to-Work Reconciliation ---
  app.post('/api/leave/actuals/:id/confirm', requireAuth, requireModulePerm('leave', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const schema = z.object({
        actualDays: z.number().min(0),
        returnedAt: z.string().optional(),
        overstayFlag: z.boolean().optional(),
        noReturnFlag: z.boolean().optional(),
        note: z.string().max(500).default(''),
      });
      const data = schema.parse(req.body);
      const id = req.params.id;
      const ref = db.collection('leaveRequests').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = { id: snap.id, ...snap.data() } as AnyDoc;
      const approvedDays = Number(before.workingDays || 0);
      const delta = round2(approvedDays - data.actualDays); // positive = early return (restore), negative = overstay (deduct)
      const now = new Date().toISOString();

      const typeSnap = await db.collection('leaveTypes').doc(String(before.typeId)).get();
      const type = { id: typeSnap.id, ...typeSnap.data() } as AnyDoc;
      const empSnap = await db.collection('employees').doc(String(before.empId)).get();
      const emp = empSnap.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;
      const yr = toYear(String(before.startDate));

      const after = {
        ...before,
        status: 'COMPLETED',
        actualDays: round2(data.actualDays),
        returnedAt: data.returnedAt || now,
        overstayFlag: Boolean(data.overstayFlag ?? data.actualDays > approvedDays),
        noReturnFlag: Boolean(data.noReturnFlag ?? false),
        updatedAt: now,
      };

      await db.runTransaction(async (tx) => {
        if (getDeductionMode(type) === 'BALANCE' && delta !== 0) {
          await rebuildBalanceInTx(db, tx, emp, String(before.empId), type, yr, {
            kind: 'ADJUSTMENT',
            days: delta,
            requestId: id,
            note: `Actuals reconciliation (approved ${approvedDays}, actual ${data.actualDays}). ${data.note}`,
            createdBy: user.uid,
          });
        }
        tx.set(ref, after, { merge: true });
      });

      await writeAuditLog(user, 'leave.actuals.confirm', 'leaveRequests', id, before, after);
      res.json({ request: after, balanceDelta: delta });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Balances & Ledger ---
  app.get('/api/leave/balances', requireAuth, requireModulePerm('leave', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const yr = Number(req.query.year || currentYear());
      const empIdFilter = String(req.query.empId || '');
      const hr = isHrUser(user);

      let q = db.collection('leaveBalances').where('year', '==', yr);
      if (!hr && !isManagerOrHr(user)) {
        q = q.where('empId', '==', user.claims.empId || '__none__');
      } else if (empIdFilter) {
        q = q.where('empId', '==', empIdFilter);
      }

      const [balSnap, typesSnap] = await Promise.all([q.limit(500).get(), db.collection('leaveTypes').get()]);
      const typesMap = new Map<string, AnyDoc>(typesSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));

      const balances = balSnap.docs.map((d) => {
        const data = d.data();
        const t = typesMap.get(String(data.typeId));
        return {
          id: d.id,
          ...data,
          typeNameEn: t?.nameEn || data.typeId,
          typeNameAr: t?.nameAr || data.typeId,
          typeCode: t?.code || '',
          unit: t?.unit || 'DAYS',
          color: t?.color || '#0F766E',
        };
      });

      res.json({ balances, year: yr });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.get('/api/leave/ledger', requireAuth, requireModulePerm('leave', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const empId = String(req.query.empId || user.claims.empId || '');
      const typeId = String(req.query.typeId || '');
      const year = req.query.year ? Number(req.query.year) : undefined;

      if (!isHrUser(user) && empId !== user.claims.empId) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }

      let q = db.collection('leaveLedger').where('empId', '==', empId);
      if (typeId) q = q.where('typeId', '==', typeId);
      if (year) q = q.where('year', '==', year);

      const snap = await q.limit(300).get();
      const entries = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as AnyDoc))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      res.json({ entries });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/leave/balances/adjust', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const schema = z.object({
        empId: z.string().min(1),
        typeId: z.string().min(1),
        year: z.number().int().min(2020).max(2040).default(currentYear()),
        days: z.number().refine((v) => v !== 0, 'Adjustment cannot be zero'),
        kind: z.enum(['ADJUSTMENT', 'ACCRUAL', 'CARRYOVER', 'EXPIRY']).default('ADJUSTMENT'),
        note: z.string().max(500).optional().default(''),
      });
      const data = schema.parse(req.body);
      const effectiveNote = data.note?.trim() || 'By law / HR adjustment';

      const [empSnap, typeSnap] = await Promise.all([
        db.collection('employees').doc(data.empId).get(),
        db.collection('leaveTypes').doc(data.typeId).get(),
      ]);
      if (!typeSnap.exists) {
        res.status(404).json({ error: 'LEAVE_TYPE_NOT_FOUND' });
        return;
      }
      const emp = empSnap.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;
      const type = { id: typeSnap.id, ...typeSnap.data() } as AnyDoc;

      const updated = await db.runTransaction(async (tx) => {
        return rebuildBalanceInTx(db, tx, emp, data.empId, type, data.year, {
          kind: data.kind,
          days: data.days,
          note: effectiveNote,
          createdBy: user.email || user.uid,
        });
      });

      await writeAuditLog(user, 'leave.balance.adjust', 'leaveBalances', updated.id, null, { ...data, available: updated.available });
      res.json({ balance: updated });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/leave/balances/:id', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const id = req.params.id;
      const schema = z.object({
        available: z.number().optional(),
        suspended: z.boolean().optional(),
        note: z.string().max(500).optional().default(''),
      });
      const data = schema.parse(req.body);
      const ref = db.collection('leaveBalances').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = { id: snap.id, ...snap.data() } as AnyDoc;
      const now = new Date().toISOString();
      let after: AnyDoc = { ...before, updatedAt: now };

      if (typeof data.available === 'number') {
        const delta = round2(data.available - Number(before.available || 0));
        if (delta !== 0) {
          const [empSnap, typeSnap] = await Promise.all([
            db.collection('employees').doc(String(before.empId)).get(),
            db.collection('leaveTypes').doc(String(before.typeId)).get(),
          ]);
          const emp = empSnap.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;
          const type = typeSnap.exists
            ? ({ id: typeSnap.id, ...typeSnap.data() } as AnyDoc)
            : ({ id: String(before.typeId), yearlyCap: 0 } as AnyDoc);
          after = await db.runTransaction(async (tx) => {
            return rebuildBalanceInTx(db, tx, emp, String(before.empId), type, Number(before.year), {
              kind: 'ADJUSTMENT',
              days: delta,
              note: data.note?.trim() || 'Balance updated by HR',
              createdBy: user.email || user.uid,
            });
          });
        }
      }

      if (typeof data.suspended === 'boolean') {
        after = {
          ...after,
          suspended: data.suspended,
          status: data.suspended ? 'SUSPENDED' : 'ACTIVE',
          updatedAt: now,
        };
        await ref.set({ suspended: data.suspended, status: after.status, updatedAt: now }, { merge: true });
      }

      await writeAuditLog(user, 'leave.balance.update', 'leaveBalances', id, before, after);
      res.json({ balance: after });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.delete('/api/leave/balances/:id', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const id = req.params.id;
      const ref = db.collection('leaveBalances').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = { id: snap.id, ...snap.data() } as AnyDoc;
      // Delete matching ledger rows so balance doesn't reappear on rebuild
      const ledgerSnap = await db.collection('leaveLedger')
        .where('empId', '==', before.empId)
        .where('typeId', '==', before.typeId)
        .where('year', '==', before.year)
        .get();
      const batch = db.batch();
      ledgerSnap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(ref);
      await batch.commit();
      await writeAuditLog(user, 'leave.balance.delete', 'leaveBalances', id, before, null);
      res.json({ deleted: true, id });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/leave/balances/bulk-add', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const schema = z.object({
        empIds: z.array(z.string().min(1)).min(1),
        typeIds: z.array(z.string().min(1)).min(1),
        year: z.number().int().min(2020).max(2040).default(currentYear()),
        useTypeDefault: z.boolean().default(true),
        days: z.number().optional(),
        note: z.string().max(500).optional().default(''),
      });
      const data = schema.parse(req.body);
      const effectiveNote = data.note?.trim() || 'By law / Bulk balance assignment';
      const asOf = `${data.year}-12-31`;

      const [empDocs, typeDocs] = await Promise.all([
        Promise.all(data.empIds.map((id) => db.collection('employees').doc(id).get())),
        Promise.all(data.typeIds.map((id) => db.collection('leaveTypes').doc(id).get())),
      ]);

      const validEmps = empDocs.filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() } as AnyDoc));
      const validTypes = typeDocs.filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() } as AnyDoc));

      if (validEmps.length === 0 || validTypes.length === 0) {
        res.status(400).json({ error: 'INVALID_SELECTION', message: 'Select at least one valid employee and one leave type.' });
        return;
      }

      let count = 0;
      let skipped = 0;

      for (const emp of validEmps) {
        for (const t of validTypes) {
          const amount = data.useTypeDefault
            ? resolveEmployeeEntitlement(emp, t, asOf)
            : Number(data.days ?? 0);

          if (data.useTypeDefault && amount <= 0) {
            skipped += 1;
            continue;
          }
          if (!data.useTypeDefault && amount === 0) {
            skipped += 1;
            continue;
          }

          await db.runTransaction(async (tx) => {
            await rebuildBalanceInTx(db, tx, emp, emp.id, t, data.year, {
              kind: 'ACCRUAL',
              days: amount,
              note: effectiveNote,
              createdBy: user.email || user.uid,
            });
          });
          count += 1;
        }
      }

      await writeAuditLog(user, 'leave.balance.bulk_add', 'leaveBalances', `${data.year}`, null, {
        empCount: validEmps.length,
        typeCount: validTypes.length,
        count,
        skipped,
        useTypeDefault: data.useTypeDefault,
      });

      res.json({ ok: true, count, skipped, year: data.year });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Delegations ---
  app.get('/api/leave/delegations', requireAuth, requireModulePerm('leave', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const snap = await db.collection('leaveDelegations').limit(200).get();
      let items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AnyDoc));
      if (!isHrUser(user)) {
        const myEmpId = user.claims.empId || '';
        items = items.filter((d) => d.managerEmpId === myEmpId || d.delegateEmpId === myEmpId);
      }
      items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      res.json({ delegations: items });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/leave/delegations', requireAuth, requireModulePerm('leave', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        managerEmpId: z.string().optional(),
        delegateEmpId: z.string().min(1),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        note: z.string().max(300).optional(),
      });
      const data = schema.parse(req.body);
      const managerEmpId = (isHrUser(user) && data.managerEmpId) ? data.managerEmpId : (user.claims.empId || data.managerEmpId || '');
      if (!managerEmpId || managerEmpId === data.delegateEmpId) {
        res.status(400).json({ error: 'INVALID_DELEGATION', message: 'Substitute must be a different employee.' });
        return;
      }

      const [mgrSnap, delSnap] = await Promise.all([
        db.collection('employees').doc(managerEmpId).get(),
        db.collection('employees').doc(data.delegateEmpId).get(),
      ]);

      const ref = db.collection('leaveDelegations').doc();
      const record = {
        id: ref.id,
        managerEmpId,
        managerNameEn: String(mgrSnap.data()?.nameEn || managerEmpId),
        managerNameAr: String(mgrSnap.data()?.nameAr || ''),
        delegateEmpId: data.delegateEmpId,
        delegateNameEn: String(delSnap.data()?.nameEn || data.delegateEmpId),
        delegateNameAr: String(delSnap.data()?.nameAr || ''),
        startDate: data.startDate,
        endDate: data.endDate,
        note: data.note || '',
        active: true,
        createdBy: user.uid,
        createdAt: new Date().toISOString(),
      };
      await ref.set(record);
      await writeAuditLog(user, 'leave.delegation.create', 'leaveDelegations', ref.id, null, record);
      res.status(201).json({ delegation: record });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Blackouts, Coverage Rules, Annual Plans ---
  app.get('/api/leave/blackouts', requireAuth, requireModulePerm('leave', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('leaveBlackouts').get();
      res.json({ blackouts: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/leave/blackouts', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const schema = z.object({
        nameEn: z.string().min(2).max(120),
        nameAr: z.string().min(2).max(120),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        scopeType: z.enum(['ALL', 'SITE', 'DEPT', 'ROLE']).default('ALL'),
        scopeId: z.string().optional(),
        mode: z.enum(['BLOCK', 'WARN']).default('WARN'),
        reason: z.string().max(400).optional(),
      });
      const data = schema.parse(req.body);
      const ref = db.collection('leaveBlackouts').doc();
      const record = { ...data, id: ref.id, active: true, createdAt: new Date().toISOString() };
      await ref.set(record);
      await writeAuditLog(user, 'leave.blackout.create', 'leaveBlackouts', ref.id, null, record);
      res.status(201).json({ blackout: record });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.get('/api/leave/coverage-rules', requireAuth, requireModulePerm('leave', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('leaveCoverageRules').get();
      res.json({ rules: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/leave/coverage-rules', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const schema = z.object({
        nameEn: z.string().min(2).max(120),
        nameAr: z.string().min(2).max(120),
        scopeType: z.enum(['SITE', 'DEPT', 'ROLE']),
        scopeId: z.string().min(1),
        minPct: z.number().min(0).max(100).optional(),
        minHeadcount: z.number().min(0).optional(),
      });
      const data = schema.parse(req.body);
      const ref = db.collection('leaveCoverageRules').doc();
      const record = { ...data, id: ref.id, active: true, createdAt: new Date().toISOString() };
      await ref.set(record);
      await writeAuditLog(user, 'leave.coverage.create', 'leaveCoverageRules', ref.id, null, record);
      res.status(201).json({ rule: record });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.get('/api/leave/plans', requireAuth, requireModulePerm('leave', 'view'), async (req, res) => {
    try {
      const yr = Number(req.query.year || currentYear());
      const snap = await db.collection('leavePlans').where('year', '==', yr).get();
      res.json({ plans: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/leave/plans', requireAuth, requireModulePerm('leave', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        empId: z.string().optional(),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        days: z.number().min(1),
        notes: z.string().max(300).optional(),
      });
      const data = schema.parse(req.body);
      const empId = (isHrUser(user) && data.empId) ? data.empId : (user.claims.empId || data.empId || '');
      const empSnap = empId ? await db.collection('employees').doc(empId).get() : null;
      const ref = db.collection('leavePlans').doc();
      const record = {
        id: ref.id,
        empId,
        empNameEn: String(empSnap?.data()?.nameEn || ''),
        empNameAr: String(empSnap?.data()?.nameAr || ''),
        deptId: String(empSnap?.data()?.deptId || ''),
        year: toYear(data.startDate),
        startDate: data.startDate,
        endDate: data.endDate,
        days: data.days,
        status: 'PLANNED',
        notes: data.notes || '',
        createdAt: new Date().toISOString(),
      };
      await ref.set(record);
      await writeAuditLog(user, 'leave.plan.create', 'leavePlans', ref.id, null, record);
      res.status(201).json({ plan: record });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Compensatory Time Off ---
  app.get('/api/leave/comp-off', requireAuth, requireModulePerm('leave', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('leaveCompOff').limit(200).get();
      const items = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as AnyDoc))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      res.json({ compOff: items });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/leave/comp-off', requireAuth, requireModulePerm('leave', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        empId: z.string().optional(),
        workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        reasonType: z.enum(['REST_DAY', 'HOLIDAY']).default('REST_DAY'),
        daysEarned: z.number().min(0.5).max(5).default(1),
        expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        reason: z.string().min(2).max(400),
      });
      const data = schema.parse(req.body);
      const empId = (isHrUser(user) && data.empId) ? data.empId : (user.claims.empId || data.empId || '');
      const empSnap = await db.collection('employees').doc(empId).get();
      const emp = empSnap.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;
      const ref = db.collection('leaveCompOff').doc();
      const now = new Date().toISOString();
      const record = {
        id: ref.id,
        empId,
        empNameEn: String(emp?.nameEn || ''),
        empNameAr: String(emp?.nameAr || ''),
        workDate: data.workDate,
        reasonType: data.reasonType,
        daysEarned: data.daysEarned,
        expiresAt: data.expiresAt || addDays(data.workDate, 90),
        reason: data.reason,
        source: 'MANUAL',
        status: isHrUser(user) ? 'APPROVED' : 'PENDING',
        createdAt: now,
      };
      await ref.set(record);

      // If created & approved by HR immediately, credit COMP_OFF ledger
      if (isHrUser(user)) {
        const compTypeSnap = await db.collection('leaveTypes').doc('lt_comp_off').get();
        if (compTypeSnap.exists) {
          const compType = { id: compTypeSnap.id, ...compTypeSnap.data() } as AnyDoc;
          await db.runTransaction(async (tx) => {
            await rebuildBalanceInTx(db, tx, emp, empId, compType, toYear(data.workDate), {
              kind: 'ACCRUAL',
              days: data.daysEarned,
              requestId: ref.id,
              note: `Comp-off earned for ${data.reasonType} work on ${data.workDate}`,
              createdBy: user.uid,
            });
          });
        }
      }

      await writeAuditLog(user, 'leave.comp_off.create', 'leaveCompOff', ref.id, null, record);
      res.status(201).json({ compOff: record });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Encashment ---
  app.post('/api/leave/encash', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const schema = z.object({
        empId: z.string().min(1),
        typeId: z.string().default('lt_annual'),
        year: z.number().int().default(currentYear()),
        days: z.number().min(0.5),
        note: z.string().max(400).default('Manual leave encashment'),
      });
      const data = schema.parse(req.body);
      const [empSnap, typeSnap] = await Promise.all([
        db.collection('employees').doc(data.empId).get(),
        db.collection('leaveTypes').doc(data.typeId).get(),
      ]);
      if (!typeSnap.exists) {
        res.status(404).json({ error: 'LEAVE_TYPE_NOT_FOUND' });
        return;
      }
      const emp = empSnap.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;
      const type = { id: typeSnap.id, ...typeSnap.data() } as AnyDoc;
      const encRef = db.collection('leaveEncashments').doc();
      const record = {
        id: encRef.id,
        empId: data.empId,
        empNo: String(emp?.empNo || ''),
        empNameEn: String(emp?.nameEn || ''),
        empNameAr: String(emp?.nameAr || ''),
        typeId: data.typeId,
        year: data.year,
        days: data.days,
        trigger: 'MANUAL',
        status: 'PENDING_PAYROLL',
        note: data.note,
        createdBy: user.uid,
        createdAt: new Date().toISOString(),
      };

      await db.runTransaction(async (tx) => {
        tx.set(encRef, record);
        await rebuildBalanceInTx(db, tx, emp, data.empId, type, data.year, {
          kind: 'ENCASHMENT',
          days: data.days,
          requestId: encRef.id,
          note: data.note,
          createdBy: user.uid,
        });
      });

      await writeAuditLog(user, 'leave.encashment.manual', 'leaveEncashments', encRef.id, null, record);
      await sendUnpaidToPayrollHook(db, { empId: data.empId, requestId: encRef.id, days: data.days, type: 'ENCASHMENT', summary: data.note });
      res.status(201).json({ encashment: record });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Export CSV (Excel/XLSX compatible UTF-8 BOM) ---
  app.get('/api/leave/export', requireAuth, requireModulePerm('leave', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const kind = String(req.query.kind || 'requests');
      if (kind === 'balances') {
        const yr = Number(req.query.year || currentYear());
        const snap = await db.collection('leaveBalances').where('year', '==', yr).get();
        const rows = [['EmpNo', 'Employee', 'TypeId', 'Year', 'Entitled', 'Accrued', 'Carried', 'Used', 'Reserved', 'Adjusted', 'Encashed', 'Available']];
        for (const d of snap.docs) {
          const b = d.data();
          rows.push([
            String(b.empNo || ''), String(b.empNameEn || b.empId), String(b.typeId), String(b.year),
            String(b.entitled ?? 0), String(b.accrued ?? 0), String(b.carried ?? 0), String(b.used ?? 0),
            String(b.reserved ?? 0), String(b.adjusted ?? 0), String(b.encashed ?? 0), String(b.available ?? 0),
          ]);
        }
        const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="leave-balances-${yr}.csv"`);
        res.send(csv);
        return;
      }

      const snap = await db.collection('leaveRequests').limit(500).get();
      const rows = [['EmpNo', 'Employee', 'Type', 'Start', 'End', 'Part', 'WorkingDays', 'ActualDays', 'Status', 'Reason']];
      for (const d of snap.docs) {
        const r = d.data();
        rows.push([
          String(r.empNo || ''), String(r.empNameEn || r.empId), String(r.typeNameEn || r.typeCode || ''),
          String(r.startDate || ''), String(r.endDate || ''), String(r.partOfDay || 'FULL'),
          String(r.workingDays ?? 0), String(r.actualDays ?? ''), String(r.status || ''), String(r.reason || ''),
        ]);
      }
      const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="leave-requests.csv"');
      res.send(csv);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Scheduled Job Endpoints (Accrual, Year-End, Escalation, Reminders) ---
  app.post('/api/leave/jobs/accrual', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const yr = Number(req.body?.year || currentYear());
      const today = todayIso();
      const [empSnap, typesSnap] = await Promise.all([
        db.collection('employees').where('status', 'in', ['ACTIVE', 'ON_LEAVE']).get(),
        db.collection('leaveTypes').where('active', '==', true).get(),
      ]);
      const monthlyTypes = typesSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as AnyDoc))
        .filter((t) => t.accrualMode === 'MONTHLY');

      let credited = 0;
      for (const eDoc of empSnap.docs) {
        const emp = { id: eDoc.id, ...eDoc.data() } as AnyDoc;
        for (const t of monthlyTypes) {
          if (t.excludeDailyWageProject && String(emp.typeId || '').toLowerCase() === 'project') continue;
          if (t.startAfterProbation && emp.probationEnd && String(emp.probationEnd) > today) continue;
          const annualCap = resolveEmployeeEntitlement(emp, t, today);
          const monthlyAmount = round2(annualCap / 12);
          if (monthlyAmount <= 0) continue;

          await db.runTransaction(async (tx) => {
            await rebuildBalanceInTx(db, tx, emp, emp.id, t, yr, {
              kind: 'ACCRUAL',
              days: monthlyAmount,
              note: `Monthly accrual (${today.slice(0, 7)})`,
              createdBy: user.uid,
            });
          });
          credited += 1;
        }
      }
      await writeAuditLog(user, 'leave.job.accrual', 'leaveLedger', String(yr), null, { credited });
      res.json({ ok: true, credited, year: yr });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Idempotent Age-Based Entitlement Top-Up (e.g. 50+ -> 23 Annual / 7 Casual) ---
  app.post('/api/leave/jobs/age-entitlement', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const yr = Number(req.body?.year || currentYear());
      const asOf = `${yr}-12-31`;
      const [empSnap, typesSnap] = await Promise.all([
        db.collection('employees').where('status', 'in', ['ACTIVE', 'ON_LEAVE']).get(),
        db.collection('leaveTypes').where('active', '==', true).get(),
      ]);

      const ageTypes = typesSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as AnyDoc))
        .filter((t) => Number(t.ageThresholdYears || 0) > 0 && Number(t.ageEntitlement || 0) > 0);

      let adjusted = 0;
      const details: Array<{ empId: string; typeId: string; delta: number; age: number }> = [];

      for (const eDoc of empSnap.docs) {
        const emp = { id: eDoc.id, ...eDoc.data() } as AnyDoc;
        const age = computeAgeYears(String(emp.birthDate || ''), asOf);
        if (age === null) continue;

        for (const t of ageTypes) {
          if (age < Number(t.ageThresholdYears)) continue;
          const targetCap = resolveEmployeeEntitlement(emp, t, asOf);
          const ledgerSnap = await db.collection('leaveLedger')
            .where('empId', '==', emp.id)
            .where('typeId', '==', t.id)
            .where('year', '==', yr)
            .get();

          const currentEntitled = ledgerSnap.docs.reduce((sum, d) => {
            const row = d.data();
            if (row.kind === 'ACCRUAL') return sum + Number(row.days || 0);
            if (row.kind === 'ADJUSTMENT' && String(row.note || '').includes('Age 50+')) {
              return sum + Number(row.days || 0);
            }
            return sum;
          }, 0);

          const delta = round2(targetCap - currentEntitled);
          if (delta <= 0) continue;

          await db.runTransaction(async (tx) => {
            await rebuildBalanceInTx(db, tx, emp, emp.id, t, yr, {
              kind: 'ADJUSTMENT',
              days: delta,
              note: `Age 50+ entitlement top-up (age ${age}, target ${targetCap})`,
              createdBy: user.uid,
            });
          });
          adjusted += 1;
          details.push({ empId: emp.id, typeId: t.id, delta, age });
        }
      }

      await writeAuditLog(user, 'leave.job.age_entitlement', 'leaveLedger', String(yr), null, { adjusted, details });
      res.json({ ok: true, year: yr, adjusted, details });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/leave/jobs/year-end', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const fromYear = Number(req.body?.fromYear || currentYear());
      const toY = fromYear + 1;
      const [balSnap, typesSnap] = await Promise.all([
        db.collection('leaveBalances').where('year', '==', fromYear).get(),
        db.collection('leaveTypes').get(),
      ]);
      const typesMap = new Map<string, AnyDoc>(typesSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));

      let processed = 0;
      for (const bDoc of balSnap.docs) {
        const b = bDoc.data();
        const avail = Number(b.available || 0);
        if (avail <= 0) continue;
        const t = typesMap.get(String(b.typeId));
        if (!t) continue;
        const cap = Number(t.carryOverCap || 0);
        const carry = round2(Math.min(avail, cap));
        const expire = round2(Math.max(0, avail - carry));
        const empSnap = await db.collection('employees').doc(String(b.empId)).get();
        const emp = empSnap.exists ? ({ id: empSnap.id, ...empSnap.data() } as AnyDoc) : null;

        await db.runTransaction(async (tx) => {
          if (expire > 0) {
            await rebuildBalanceInTx(db, tx, emp, String(b.empId), t, fromYear, {
              kind: 'EXPIRY',
              days: expire,
              note: `Year-end expiry from ${fromYear}`,
              createdBy: user.uid,
            });
          }
          if (carry > 0) {
            await rebuildBalanceInTx(db, tx, emp, String(b.empId), t, toY, {
              kind: 'CARRYOVER',
              days: carry,
              note: `Carried over from ${fromYear}`,
              createdBy: user.uid,
            });
          }
        });
        processed += 1;
      }
      await writeAuditLog(user, 'leave.job.year_end', 'leaveLedger', `${fromYear}_${toY}`, null, { processed });
      res.json({ ok: true, processed, fromYear, toYear: toY });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/leave/jobs/escalation', requireAuth, requireModulePerm('leave', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrUser(user)) {
        res.status(403).json({ error: 'HR_REQUIRED' });
        return;
      }
      const settings = await getLeaveSettings(db);
      const escHours = Number(settings.escalationHours || 48);
      const remHours = Number(settings.reminderHours || 24);
      const nowMs = Date.now();
      const snap = await db.collection('leaveRequests').where('status', 'in', ['PENDING_MANAGER', 'PENDING_HR']).get();

      let reminded = 0;
      let escalated = 0;
      for (const d of snap.docs) {
        const r = { id: d.id, ...d.data() } as AnyDoc;
        const ageHours = (nowMs - new Date(String(r.createdAt)).getTime()) / 3600000;
        if (ageHours >= escHours && !r.escalatedAt && r.status === 'PENDING_MANAGER') {
          await d.ref.set({ status: 'PENDING_HR', escalatedAt: new Date().toISOString() }, { merge: true });
          escalated += 1;
          await createNotification(db, {
            titleEn: 'Escalated Leave Request',
            titleAr: 'تصعيد طلب إجازة',
            bodyEn: `${r.empNameEn} leave request escalated to HR after ${escHours}h.`,
            bodyAr: `تم تصعيد طلب إجازة ${r.empNameAr || r.empNameEn} إلى الموارد البشرية.`,
            route: '/leave/approvals',
          });
        } else if (ageHours >= remHours && !r.remindedAt) {
          await d.ref.set({ remindedAt: new Date().toISOString() }, { merge: true });
          reminded += 1;
        }
      }
      res.json({ ok: true, reminded, escalated });
    } catch (err) {
      handleServerError(res, err);
    }
  });
}
