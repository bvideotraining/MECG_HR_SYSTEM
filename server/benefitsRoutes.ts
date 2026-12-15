import type { Express, RequestHandler, Response } from 'express';
import type { Firestore } from 'firebase-admin/firestore';

type AnyDoc = Record<string, any>;

export interface BenefitsRouteDeps {
  db: Firestore;
  requireAuth: RequestHandler;
  requireModulePerm: (moduleKey: string, action: any) => RequestHandler;
  hasPerm: (perms: any, moduleKey: string, action: any) => boolean;
  writeAuditLog: (
    actor: any,
    action: string,
    collection: string,
    docId: string,
    before: any,
    after: any
  ) => Promise<void>;
  handleServerError: (res: Response, err: unknown) => void;
  dispatchWebhook?: (event: string, payload: Record<string, unknown>) => Promise<void>;
}

const DEFAULT_BEN_SETTINGS = {
  currency: 'EGP',
  roundingStep: 1, // Round to nearest 1 EGP
  fiscalYearStartMonth: 1,
  nationalMinimumWage: 6000, // Placeholder — HR must verify against current Egyptian labor law
  approvalThresholdAmount: 0, // 0 = EVERY salary revision requires CEO or Finance approval
  approvalThresholdPct: 0,
  requireFourEyes: true,
  sameTradeParityPct: 15,
  largeJumpAlertPct: 25,
  accessLogRetentionDays: 365,
};

const DEFAULT_BEN_GRADES = [
  { id: 'bg_lvl_1', levelId: 'lvl_1', gradeCode: 'G1', nameEn: 'Entry / Associate', nameAr: 'مبتدئ / مساعد', min: 6500, mid: 8500, max: 11000, currency: 'EGP', effectiveFrom: '2026-01-01', version: 1, active: true },
  { id: 'bg_lvl_2', levelId: 'lvl_2', gradeCode: 'G2', nameEn: 'Specialist', nameAr: 'أخصائي', min: 10500, mid: 14000, max: 18000, currency: 'EGP', effectiveFrom: '2026-01-01', version: 1, active: true },
  { id: 'bg_lvl_3', levelId: 'lvl_3', gradeCode: 'G3', nameEn: 'Senior Specialist', nameAr: 'أخصائي أول', min: 17000, mid: 23000, max: 30000, currency: 'EGP', effectiveFrom: '2026-01-01', version: 1, active: true },
  { id: 'bg_lvl_4', levelId: 'lvl_4', gradeCode: 'G4', nameEn: 'Team Lead / Manager', nameAr: 'قائد فريق / مدير', min: 28000, mid: 38000, max: 50000, currency: 'EGP', effectiveFrom: '2026-01-01', version: 1, active: true },
  { id: 'bg_lvl_5', levelId: 'lvl_5', gradeCode: 'G5', nameEn: 'Director / Executive', nameAr: 'مدير إدارة / تنفيذي', min: 48000, mid: 68000, max: 95000, currency: 'EGP', effectiveFrom: '2026-01-01', version: 1, active: true },
];

const DEFAULT_BEN_COMPONENTS = [
  { id: 'cmp_basic', code: 'BASIC', nameEn: 'Basic Salary', nameAr: 'الراتب الأساسي', calcType: 'FIXED', taxable: true, insurable: true, proration: 'BY_DAYS_PERIOD', isCore: true, active: true },
  { id: 'cmp_housing', code: 'HOUSING', nameEn: 'Housing Allowance', nameAr: 'بدل سكن', calcType: 'PERCENT', defaultValue: 20, taxable: true, insurable: true, proration: 'BY_DAYS_PERIOD', active: true },
  { id: 'cmp_transport', code: 'TRANSPORT', nameEn: 'Transport Allowance', nameAr: 'بدل مواصلات', calcType: 'FIXED', defaultValue: 1500, taxable: true, insurable: false, proration: 'BY_DAYS_PRESENT', active: true },
  { id: 'cmp_site', code: 'SITE_HARDSHIP', nameEn: 'Site / Hardship Allowance', nameAr: 'بدل موقع / طبيعة عمل', calcType: 'FIXED', defaultValue: 2000, taxable: true, insurable: false, proration: 'BY_DAYS_PRESENT', active: true },
  { id: 'cmp_food', code: 'FOOD', nameEn: 'Food / Meal Allowance', nameAr: 'بدل وجبات', calcType: 'PER_DAY', defaultValue: 100, taxable: false, insurable: false, proration: 'BY_DAYS_PRESENT', active: true },
  { id: 'cmp_phone', code: 'PHONE', nameEn: 'Phone / Data Allowance', nameAr: 'بدل اتصال وإنترنت', calcType: 'FIXED', defaultValue: 400, taxable: false, insurable: false, proration: 'NONE', active: true },
  { id: 'cmp_col', code: 'COL', nameEn: 'Cost of Living Allowance', nameAr: 'بدل غلاء معيشة', calcType: 'PERCENT', defaultValue: 10, taxable: true, insurable: true, proration: 'BY_DAYS_PERIOD', active: true },
  { id: 'cmp_tools', code: 'TOOLS', nameEn: 'Tools Allowance', nameAr: 'بدل أدوات ومعدات', calcType: 'FIXED', defaultValue: 500, taxable: false, insurable: false, proration: 'BY_DAYS_PRESENT', active: true },
  { id: 'cmp_supervision', code: 'SUPERVISION', nameEn: 'Supervision Premium', nameAr: 'بدل إشراف', calcType: 'FIXED', defaultValue: 1800, taxable: true, insurable: false, proration: 'BY_DAYS_PRESENT', active: true },
  { id: 'cmp_driving', code: 'DRIVING', nameEn: 'Driving Allowance', nameAr: 'بدل قيادة', calcType: 'FIXED', defaultValue: 1200, taxable: true, insurable: false, proration: 'BY_DAYS_PRESENT', active: true },
  { id: 'cmp_night', code: 'NIGHT_PREM', nameEn: 'Night Shift Premium', nameAr: 'علاوة وردية ليلية', calcType: 'PER_DAY', defaultValue: 150, taxable: true, insurable: false, proration: 'BY_DAYS_PRESENT', active: true },
  { id: 'cmp_rotation', code: 'ROTATION_PREM', nameEn: 'Remote Rotation Premium', nameAr: 'بدل مناوبة مواقع نائية', calcType: 'FIXED', defaultValue: 2500, taxable: true, insurable: false, proration: 'BY_DAYS_PERIOD', active: true },
];

const DEFAULT_BEN_RATE_CARDS = [
  { id: 'rc_mason_skilled', trade: 'Mason', tradeAr: 'بناء', skillGrade: 'skilled', dailyRate: 420, overtimeRule: '1.35x weekday / 1.7x rest', projectId: '', effectiveFrom: '2026-01-01', affectedWorkers: 0, status: 'ACTIVE', currency: 'EGP' },
  { id: 'rc_carpenter_master', trade: 'Carpenter', tradeAr: 'نجار مسلح', skillGrade: 'master', dailyRate: 520, overtimeRule: '1.35x weekday / 1.7x rest', projectId: '', effectiveFrom: '2026-01-01', affectedWorkers: 0, status: 'ACTIVE', currency: 'EGP' },
  { id: 'rc_steel_skilled', trade: 'Steel Fixer', tradeAr: 'حداد مسلح', skillGrade: 'skilled', dailyRate: 480, overtimeRule: '1.35x weekday / 1.7x rest', projectId: '', effectiveFrom: '2026-01-01', affectedWorkers: 0, status: 'ACTIVE', currency: 'EGP' },
  { id: 'rc_electrician_semi', trade: 'Electrician', tradeAr: 'كهربائي', skillGrade: 'semi-skilled', dailyRate: 360, overtimeRule: '1.35x weekday / 1.7x rest', projectId: '', effectiveFrom: '2026-01-01', affectedWorkers: 0, status: 'ACTIVE', currency: 'EGP' },
  { id: 'rc_helper_gen', trade: 'General Labor', tradeAr: 'عامل عادي', skillGrade: 'helper', dailyRate: 260, overtimeRule: '1.35x weekday / 1.7x rest', projectId: '', effectiveFrom: '2026-01-01', affectedWorkers: 0, status: 'ACTIVE', currency: 'EGP' },
];

const DEFAULT_INSURANCE_RATES = [
  {
    id: 'ins_eg_2026',
    nameEn: 'Egypt Social Insurance (Placeholder — Verify)',
    nameAr: 'التأمينات الاجتماعية مصر (قيم استرشادية للمراجعة)',
    employeePct: 11,
    employerPct: 18.75,
    minInsurableWage: 2300,
    maxInsurableWage: 14500,
    splitBasicPct: 70,
    splitVariablePct: 30,
    effectiveFrom: '2026-01-01',
    isPlaceholder: true,
    active: true,
  },
];

const DEFAULT_MEDICAL_PLANS = [
  {
    id: 'med_gold',
    provider: 'Misr Medical Care',
    nameEn: 'Gold Executive Plan',
    nameAr: 'الخطة الذهبية التنفيذية',
    tier: 'GOLD',
    annualPremiumPerMember: 18000,
    employerSharePct: 100,
    coPayPct: 10,
    lifeCoverAmount: 500000,
    maxDependents: 4,
    dependentMaxAge: 24,
    policyStart: '2026-01-01',
    renewalDate: '2026-12-31',
    eligibleGrades: ['G4', 'G5'],
    currency: 'EGP',
    active: true,
  },
  {
    id: 'med_silver',
    provider: 'Misr Medical Care',
    nameEn: 'Silver Standard Plan',
    nameAr: 'الخطة الفضية القياسية',
    tier: 'SILVER',
    annualPremiumPerMember: 9600,
    employerSharePct: 90,
    coPayPct: 15,
    lifeCoverAmount: 250000,
    maxDependents: 3,
    dependentMaxAge: 24,
    policyStart: '2026-01-01',
    renewalDate: '2026-12-31',
    eligibleGrades: ['G1', 'G2', 'G3'],
    currency: 'EGP',
    active: true,
  },
];

const DEFAULT_OVERTIME_POLICIES = [
  {
    id: 'ot_standard',
    nameEn: 'Standard Construction OT Policy (Placeholder)',
    nameAr: 'سياسة العمل الإضافي القياسية (استرشادية)',
    weekdayMultiplier: 1.35,
    restDayMultiplier: 1.7,
    holidayMultiplier: 2.0,
    nightMultiplier: 1.5,
    dailyCapHours: 4,
    monthlyCapHours: 60,
    appliesToJobTypes: ['FULL_TIME', 'PROJECT'],
    appliesToGrades: ['G1', 'G2', 'G3', 'G4'],
    effectiveFrom: '2026-01-01',
    version: 1,
    isPlaceholder: true,
    active: true,
  },
];

const DEFAULT_BEN_PLANS = [
  { id: 'plan_camp', code: 'CAMP_HOUSING', nameEn: 'Remote Camp Housing', nameAr: 'سكن مواقع نائية', monthlyCost: 3500, eligibility: 'Site staff on remote projects', active: true },
  { id: 'plan_car', code: 'COMPANY_CAR', nameEn: 'Company Car & Fuel Card', nameAr: 'سيارة شركة وبطاقة وقود', monthlyCost: 6500, eligibility: 'G4–G5 Managers & Site Directors', active: true },
  { id: 'plan_meals', code: 'SITE_MEALS', nameEn: 'Daily Site Meal Stipend', nameAr: 'بدل إعاشة ووجبات موقع', monthlyCost: 1800, eligibility: 'All active site employees', active: true },
  { id: 'plan_flight', code: 'TRAVEL_TICKET', nameEn: 'Annual Travel / Flight Ticket', nameAr: 'تذكرة سفر سنوية للمواقع النائية', monthlyCost: 1000, eligibility: 'Remote rotation workers', active: true },
  { id: 'plan_edu', code: 'EDUCATION', nameEn: 'Children Education Allowance', nameAr: 'بدل تعليم الأبناء', monthlyCost: 2000, eligibility: 'G4+ after 1 year service', active: true },
];

const DEFAULT_BONUS_PLANS = [
  { id: 'bp_milestone', code: 'PROJECT_MILESTONE', nameEn: 'Project Milestone Pool', nameAr: 'مكافأة إنجاز مراحل المشروع', type: 'MILESTONE', active: true },
  { id: 'bp_safety', code: 'SAFETY_ATT', nameEn: 'Safety & Zero-Incident Bonus', nameAr: 'مكافأة السلامة والانضباط', type: 'SAFETY', active: true },
  { id: 'bp_eid', code: 'EID_FESTIVAL', nameEn: 'Eid / Ramadan Festival Bonus', nameAr: 'منحة عيد / رمضان', type: 'FESTIVAL', active: true },
  { id: 'bp_piece', code: 'PRODUCTIVITY', nameEn: 'Productivity / Piece-Rate Bonus', nameAr: 'مكافأة إنتاجية', type: 'PRODUCTIVITY', active: true },
  { id: 'bp_spot', code: 'SPOT_AWARD', nameEn: 'Spot Award', nameAr: 'مكافأة فورية', type: 'SPOT', active: true },
];

function nowIso() {
  return new Date().toISOString();
}

function roundMoney(value: number, step = 1): number {
  const n = Number(value) || 0;
  if (step <= 0) return Math.round(n);
  return Math.round(n / step) * step;
}

function getBenFlags(user: any) {
  const claims = user?.claims || user || {};
  const bp = claims?.perms?.benefits || {};
  const roleIds: string[] = Array.isArray(claims?.roleIds) ? claims.roleIds : [];
  const isSuper = roleIds.includes('super_admin');
  const isHrMgr = roleIds.includes('hr_manager');
  const isFinance = roleIds.includes('finance_approver');
  const isCeo = roleIds.includes('gm_ceo');
  const isPayroll = roleIds.includes('payroll_officer');
  return {
    empId: String(claims?.empId || ''),
    roleIds,
    scope: String(bp.scope || 'own'),
    isSuper,
    isHrMgr,
    isFinance,
    isCeo,
    isPayroll,
    canExecApprove: isSuper || isFinance || isCeo,
    canViewAll: isSuper || isHrMgr || isFinance || isCeo || isPayroll || bp.scope === 'all',
    canPropose: isSuper || isHrMgr || Boolean(bp.create),
    canEdit: isSuper || isHrMgr || Boolean(bp.edit),
    canApprove: isSuper || isHrMgr || isFinance || isCeo || Boolean(bp.approve),
    canExport: isSuper || isHrMgr || isFinance || isCeo || isPayroll || Boolean(bp.export),
    canSalary: isSuper || isHrMgr || isFinance || isCeo || isPayroll || Boolean(bp.salary),
    canInsurance: isSuper || isHrMgr || isFinance || isCeo || isPayroll || Boolean(bp.insurance) || Boolean(bp.salary),
  };
}

async function getBenSettings(db: Firestore): Promise<AnyDoc> {
  const snap = await db.collection('benSettings').doc('default').get();
  return snap.exists ? { ...DEFAULT_BEN_SETTINGS, ...(snap.data() as AnyDoc) } : { ...DEFAULT_BEN_SETTINGS };
}

/**
 * Checks whether an effectiveDate falls inside a closed payroll period.
 * TODO(payroll): Replace lookup once Payroll module creates `payrollPeriods`.
 */
async function isPeriodClosed(db: Firestore, dateYmd: string): Promise<boolean> {
  try {
    const snap = await db.collection('payrollPeriods').where('status', '==', 'CLOSED').get();
    if (snap.empty) return false;
    return snap.docs.some((d) => {
      const p = d.data() as AnyDoc;
      return p.startDate && p.endDate && dateYmd >= p.startDate && dateYmd <= p.endDate;
    });
  } catch {
    return false;
  }
}

async function emitCompChanged(
  db: Firestore,
  payload: { type: string; entityId: string; empId?: string; effectiveDate: string; summary: string },
  dispatchWebhook?: (event: string, p: Record<string, unknown>) => Promise<void>
) {
  const retro = await isPeriodClosed(db, payload.effectiveDate);
  const eventDoc = {
    event: 'comp.changed',
    ...payload,
    retro,
    createdAt: nowIso(),
  };
  await db.collection('benCompEvents').add(eventDoc);
  if (dispatchWebhook) {
    void dispatchWebhook('comp.changed', eventDoc).catch(() => {});
  }
  return retro;
}

/**
 * Public server function for Payroll, Helpdesk, and Time Off to resolve an employee's
 * effective compensation package on any given date.
 */
export async function resolvePackage(db: Firestore, empId: string, dateYmd?: string): Promise<AnyDoc | null> {
  if (!empId) return null;
  const target = dateYmd || nowIso().slice(0, 10);
  const snap = await db.collection('benPackages').where('empId', '==', empId).get();
  if (snap.empty) return null;

  const candidates = snap.docs
    .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
    .filter((p) => {
      if (p.status === 'REJECTED' || p.status === 'CANCELLED') return false;
      const fromOk = !p.effectiveFrom || p.effectiveFrom <= target;
      const toOk = !p.effectiveTo || p.effectiveTo >= target;
      return fromOk && toOk;
    })
    .sort((a, b) => String(b.effectiveFrom || '').localeCompare(String(a.effectiveFrom || '')) || Number(b.version || 0) - Number(a.version || 0));

  const pkg = candidates[0] || null;
  if (!pkg) return null;

  const compSnap = await db.collection('benComponents').get();
  const compMap = new Map(compSnap.docs.map((d) => [d.id, d.data() as AnyDoc]));
  const items = (Array.isArray(pkg.items) ? pkg.items : []).map((it: AnyDoc) => {
    const meta = compMap.get(it.componentId) || {};
    return {
      ...it,
      code: meta.code || it.code || it.componentId,
      nameEn: meta.nameEn || it.nameEn || it.componentId,
      nameAr: meta.nameAr || it.nameAr || it.componentId,
      calcType: meta.calcType || it.calcType || 'FIXED',
      taxable: Boolean(meta.taxable),
      insurable: Boolean(meta.insurable),
      proration: meta.proration || 'BY_DAYS_PERIOD',
    };
  });

  return { ...pkg, items, resolvedForDate: target };
}

/**
 * Ends active compensation packages & insurance enrollments upon employee termination.
 */
export async function endBenefitsOnTermination(
  db: Firestore,
  empId: string,
  terminationDate: string
): Promise<void> {
  if (!empId) return;
  const endDate = terminationDate || nowIso().slice(0, 10);
  const batch = db.batch();
  let updates = 0;

  const pkgSnap = await db.collection('benPackages').where('empId', '==', empId).get();
  for (const d of pkgSnap.docs) {
    const p = d.data() as AnyDoc;
    if (!p.effectiveTo && p.status === 'ACTIVE') {
      batch.update(d.ref, { effectiveTo: endDate, status: 'ENDED', updatedAt: nowIso() });
      updates += 1;
    }
  }
  const socSnap = await db.collection('benSocialEnrollments').where('empId', '==', empId).get();
  for (const d of socSnap.docs) {
    const s = d.data() as AnyDoc;
    if (s.status === 'ENROLLED' || s.status === 'PENDING') {
      batch.update(d.ref, { status: 'ENDED', exitDate: endDate, updatedAt: nowIso() });
      updates += 1;
    }
  }
  if (updates > 0) await batch.commit();
}

async function seedBenefitsCollections(db: Firestore) {
  const settingsRef = db.collection('benSettings').doc('default');
  if (!(await settingsRef.get()).exists) {
    await settingsRef.set(DEFAULT_BEN_SETTINGS);
  }
  const seedList = async (col: string, items: AnyDoc[]) => {
    const snap = await db.collection(col).limit(1).get();
    if (!snap.empty) return;
    const batch = db.batch();
    for (const item of items) {
      batch.set(db.collection(col).doc(item.id), item, { merge: true });
    }
    await batch.commit();
  };
  await seedList('benGrades', DEFAULT_BEN_GRADES);
  await seedList('benComponents', DEFAULT_BEN_COMPONENTS);
  await seedList('benRateCards', DEFAULT_BEN_RATE_CARDS);
  await seedList('benInsuranceRates', DEFAULT_INSURANCE_RATES);
  await seedList('benMedicalPlans', DEFAULT_MEDICAL_PLANS);
  await seedList('benOvertimePolicies', DEFAULT_OVERTIME_POLICIES);
  await seedList('benPlans', DEFAULT_BEN_PLANS);
  await seedList('benBonusPlans', DEFAULT_BONUS_PLANS);
}

function computeMonthlyTotal(items: AnyDoc[], roundingStep: number): number {
  const basic = Number(items.find((i) => i.componentId === 'cmp_basic' || i.code === 'BASIC')?.amount || 0);
  let total = 0;
  for (const item of items) {
    if (item.calcType === 'PERCENT' && item.percent != null) {
      total += (basic * Number(item.percent)) / 100;
    } else if (item.calcType === 'PER_DAY') {
      total += Number(item.amount || 0) * 26;
    } else {
      total += Number(item.amount || 0);
    }
  }
  return roundMoney(total, roundingStep);
}

async function logAccess(db: Firestore, user: any, action: string, empId: string, route: string) {
  try {
    await db.collection('benAccessLog').add({
      actorUid: String(user?.uid || ''),
      actorEmail: String(user?.email || ''),
      empId,
      action,
      route,
      timestamp: nowIso(),
    });
  } catch {
    // Non-blocking audit access log
  }
}

export function registerBenefitsRoutes(app: Express, deps: BenefitsRouteDeps) {
  const { db, requireAuth, requireModulePerm, writeAuditLog, handleServerError, dispatchWebhook } = deps;

  void seedBenefitsCollections(db).catch(() => {});

  // --- SEED ---
  app.post('/api/benefits/seed', requireAuth, requireModulePerm('benefits', 'edit'), async (_req, res) => {
    try {
      await seedBenefitsCollections(db);
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- RESOLVE PACKAGE (For Payroll, Helpdesk, Time Off) ---
  app.get('/api/benefits/resolve', requireAuth, requireModulePerm('benefits', 'view'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      const empId = String(req.query.empId || flags.empId || '');
      const date = String(req.query.date || nowIso().slice(0, 10));
      if (!empId) {
        res.status(400).json({ error: 'empId is required.' });
        return;
      }
      if (!flags.canSalary && empId !== flags.empId) {
        res.status(403).json({ error: 'benefits.salary permission required.' });
        return;
      }
      await logAccess(db, req.user, 'resolve_package', empId, '/api/benefits/resolve');
      const pkg = await resolvePackage(db, empId, date);
      res.json({ package: pkg });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- OVERTIME POLICY REFERENCE (For Shifts & Attendance) ---
  app.get('/api/benefits/overtime-policy', requireAuth, async (req, res) => {
    try {
      const id = String(req.query.id || '');
      const snap = await db.collection('benOvertimePolicies').get();
      const rows = snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }));
      if (id) {
        res.json(rows.find((r) => r.id === id) || null);
        return;
      }
      res.json(rows.filter((r) => r.active !== false));
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- DASHBOARD ---
  app.get('/api/benefits/dashboard', requireAuth, requireModulePerm('benefits', 'view'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      const [pkgsSnap, socSnap, medEnrSnap, medPlanSnap, reqSnap, rcSnap, gradesSnap, budgetsSnap] = await Promise.all([
        db.collection('benPackages').where('status', '==', 'ACTIVE').get(),
        db.collection('benSocialEnrollments').get(),
        db.collection('benMedicalEnrollments').get(),
        db.collection('benMedicalPlans').get(),
        db.collection('benChangeRequests').get(),
        db.collection('benRateCards').get(),
        db.collection('benGrades').get(),
        db.collection('benBudgets').get(),
      ]);

      const pkgs = pkgsSnap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }));
      const totalMonthlyCommitment = pkgs.reduce((s, p) => s + Number(p.monthlyTotal || 0), 0);

      // Hide any grade group under 5 people for privacy
      const byGradeMap = new Map<string, { grade: string; count: number; sum: number }>();
      for (const p of pkgs) {
        const g = String(p.gradeCode || p.gradeId || 'Unassigned');
        const prev = byGradeMap.get(g) || { grade: g, count: 0, sum: 0 };
        prev.count += 1;
        prev.sum += Number(p.monthlyTotal || 0);
        byGradeMap.set(g, prev);
      }
      const avgByGrade = Array.from(byGradeMap.values())
        .filter((g) => g.count >= 5)
        .map((g) => ({ grade: g.grade, count: g.count, avgMonthly: roundMoney(g.sum / g.count, 1) }));

      const gradeDocs = gradesSnap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }));
      const gradeMidMap = new Map(gradeDocs.map((g) => [g.gradeCode, Number(g.mid || 0)]));
      const compaRatios = pkgs
        .map((p) => {
          const mid = gradeMidMap.get(p.gradeCode) || 0;
          return mid > 0 ? Number(p.monthlyTotal || 0) / mid : 0;
        })
        .filter((v) => v > 0);
      const avgCompaRatio = compaRatios.length
        ? Number((compaRatios.reduce((a, b) => a + b, 0) / compaRatios.length).toFixed(2))
        : 0;

      const today = nowIso().slice(0, 10);
      const in90 = new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10);
      const renewalsSoon = medPlanSnap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
        .filter((m) => m.renewalDate && m.renewalDate >= today && m.renewalDate <= in90);

      const pendingApprovals = reqSnap.docs
        .map((d): AnyDoc => d.data() as AnyDoc)
        .filter((r) => ['PROPOSED', 'DEPT_HEAD', 'HR_REVIEW', 'GM_OR_FINANCE'].includes(String(r.status || ''))).length;

      const budgetTotal = budgetsSnap.docs.reduce((s, d) => s + Number((d.data() as AnyDoc).monthlyBudget || 0), 0);

      res.json({
        kpis: {
          totalMonthlyCommitment: flags.canSalary ? totalMonthlyCommitment : null,
          activePackages: pkgs.length,
          socialEnrolled: socSnap.docs.filter((d) => d.data().status === 'ENROLLED').length,
          medicalEnrolled: medEnrSnap.docs.filter((d) => d.data().status === 'ENROLLED').length,
          renewalsDue90Days: renewalsSoon.length,
          pendingApprovals,
          avgCompaRatio: flags.canSalary ? avgCompaRatio : null,
          budgetTotal: flags.canSalary ? budgetTotal : null,
          rateCardsCount: rcSnap.size,
        },
        avgByGrade: flags.canSalary ? avgByGrade : [],
        renewalsSoon: renewalsSoon.map((r) => ({ id: r.id, nameEn: r.nameEn, nameAr: r.nameAr, renewalDate: r.renewalDate })),
        salaryMasked: !flags.canSalary,
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- GENERIC CONFIG CRUD ---
  const registerCrud = (seg: string, col: string, auditPrefix: string) => {
    app.get(`/api/benefits/${seg}`, requireAuth, requireModulePerm('benefits', 'view'), async (_req, res) => {
      try {
        const snap = await db.collection(col).get();
        res.json(snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) })));
      } catch (err) {
        handleServerError(res, err);
      }
    });
    app.post(`/api/benefits/${seg}`, requireAuth, requireModulePerm('benefits', 'edit'), async (req, res) => {
      try {
        const body = req.body || {};
        const ref = body.id ? db.collection(col).doc(String(body.id)) : db.collection(col).doc();
        const data = { ...body, id: ref.id, updatedAt: nowIso() };
        await ref.set(data, { merge: true });
        await writeAuditLog(req.user!, `${auditPrefix}.saved`, col, ref.id, null, data);
        res.status(201).json(data);
      } catch (err) {
        handleServerError(res, err);
      }
    });
    app.delete(`/api/benefits/${seg}/:id`, requireAuth, requireModulePerm('benefits', 'edit'), async (req, res) => {
      try {
        await db.collection(col).doc(String(req.params.id)).delete();
        await writeAuditLog(req.user!, `${auditPrefix}.deleted`, col, String(req.params.id), null, null);
        res.json({ ok: true });
      } catch (err) {
        handleServerError(res, err);
      }
    });
  };

  registerCrud('grades', 'benGrades', 'benefits.grade');
  registerCrud('components', 'benComponents', 'benefits.component');
  registerCrud('insurance-rates', 'benInsuranceRates', 'benefits.insurance_rate');
  registerCrud('medical-plans', 'benMedicalPlans', 'benefits.medical_plan');
  registerCrud('overtime-policies', 'benOvertimePolicies', 'benefits.overtime_policy');
  registerCrud('plans', 'benPlans', 'benefits.plan');
  registerCrud('enrollments', 'benEnrollments', 'benefits.enrollment');
  registerCrud('bonus-plans', 'benBonusPlans', 'benefits.bonus_plan');
  registerCrud('assignment-rules', 'benAssignmentRules', 'benefits.assignment_rule');
  registerCrud('budgets', 'benBudgets', 'benefits.budget');
  registerCrud('benchmarks', 'benBenchmarks', 'benefits.benchmark');
  registerCrud('cycles', 'benCycles', 'benefits.cycle');

  // --- SETTINGS ---
  app.get('/api/benefits/settings', requireAuth, requireModulePerm('benefits', 'view'), async (_req, res) => {
    try {
      res.json(await getBenSettings(db));
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/benefits/settings', requireAuth, requireModulePerm('benefits', 'edit'), async (req, res) => {
    try {
      const before = await getBenSettings(db);
      const patch = { ...(req.body || {}), updatedAt: nowIso() };
      await db.collection('benSettings').doc('default').set({ ...before, ...patch }, { merge: true });
      await writeAuditLog(req.user!, 'benefits.settings.updated', 'benSettings', 'default', before, patch);
      res.json({ ...before, ...patch });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- TRADE RATE CARDS ---
  app.get('/api/benefits/rate-cards', requireAuth, requireModulePerm('benefits', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('benRateCards').get();
      res.json(snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) })));
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/benefits/rate-cards', requireAuth, requireModulePerm('benefits', 'edit'), async (req, res) => {
    try {
      const body = req.body || {};
      const ref = body.id ? db.collection('benRateCards').doc(String(body.id)) : db.collection('benRateCards').doc();
      const data = {
        ...body,
        id: ref.id,
        dailyRate: roundMoney(Number(body.dailyRate || 0), 1),
        currency: String(body.currency || 'EGP'),
        status: String(body.status || 'ACTIVE'),
        effectiveFrom: String(body.effectiveFrom || nowIso().slice(0, 10)),
        updatedAt: nowIso(),
      };
      await ref.set(data, { merge: true });
      await emitCompChanged(db, {
        type: 'RATE_CARD',
        entityId: ref.id,
        effectiveDate: data.effectiveFrom,
        summary: `Rate card updated for ${data.trade} (${data.skillGrade})`,
      }, dispatchWebhook);
      await writeAuditLog(req.user!, 'benefits.rate_card.saved', 'benRateCards', ref.id, null, data);
      res.status(201).json(data);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- PACKAGES (Effective-dated, salary-masked, access logged) ---
  app.get('/api/benefits/packages', requireAuth, requireModulePerm('benefits', 'view'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      const empId = String(req.query.empId || '');
      const snap = empId
        ? await db.collection('benPackages').where('empId', '==', empId).get()
        : await db.collection('benPackages').get();

      let rows = snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }));
      if (!flags.canViewAll) {
        rows = rows.filter((p) => p.empId === flags.empId);
      }

      if (!flags.canSalary) {
        rows = rows.map((p) => ({
          ...p,
          monthlyTotal: null,
          items: [],
          masked: true,
        }));
      } else {
        await logAccess(db, req.user, 'list_packages', empId || 'ALL', '/api/benefits/packages');
      }
      rows.sort((a, b) => String(b.effectiveFrom || '').localeCompare(String(a.effectiveFrom || '')));
      res.json(rows);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/benefits/packages', requireAuth, requireModulePerm('benefits', 'edit'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      if (!flags.canSalary) {
        res.status(403).json({ error: 'benefits.salary permission required.' });
        return;
      }
      const settings = await getBenSettings(db);
      const body = req.body || {};
      const empId = String(body.empId || '').trim();
      if (!empId) {
        res.status(400).json({ error: 'empId is required.' });
        return;
      }
      const effectiveFrom = String(body.effectiveFrom || nowIso().slice(0, 10));
      const items = Array.isArray(body.items) ? body.items : [];
      const monthlyTotal = computeMonthlyTotal(items, Number(settings.roundingStep || 1));

      // Close previous active package version without overwriting history
      const existingSnap = await db.collection('benPackages').where('empId', '==', empId).get();
      let maxVer = 0;
      const batch = db.batch();
      for (const d of existingSnap.docs) {
        const p = d.data() as AnyDoc;
        if (Number(p.version || 0) > maxVer) maxVer = Number(p.version || 0);
        if (p.status === 'ACTIVE' && !p.effectiveTo && p.effectiveFrom <= effectiveFrom) {
          const prevDay = new Date(new Date(effectiveFrom).getTime() - 86400_000).toISOString().slice(0, 10);
          batch.update(d.ref, { effectiveTo: prevDay, status: 'SUPERSEDED', updatedAt: nowIso() });
        }
      }

      const newRef = db.collection('benPackages').doc();
      const pkg = {
        id: newRef.id,
        empId,
        empName: String(body.empName || ''),
        gradeId: String(body.gradeId || ''),
        gradeCode: String(body.gradeCode || ''),
        siteId: String(body.siteId || ''),
        effectiveFrom,
        effectiveTo: '',
        items,
        monthlyTotal,
        currency: String(settings.currency || 'EGP'),
        version: maxVer + 1,
        status: 'ACTIVE',
        reason: String(body.reason || 'Initial / updated package'),
        createdBy: String(req.user?.email || ''),
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      batch.set(newRef, pkg);
      await batch.commit();

      const minWageWarn = monthlyTotal < Number(settings.nationalMinimumWage || 0);
      const retro = await emitCompChanged(db, {
        type: 'PACKAGE',
        entityId: newRef.id,
        empId,
        effectiveDate: effectiveFrom,
        summary: `Package v${pkg.version} activated`,
      }, dispatchWebhook);
      await writeAuditLog(req.user!, 'benefits.package.created', 'benPackages', newRef.id, null, { empId, version: pkg.version, effectiveFrom, retro });
      res.status(201).json({ ...pkg, minWageWarning: minWageWarn, retro });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- REVISIONS & APPROVALS (Every revision requires CEO OR Finance + 4-eyes) ---
  app.get('/api/benefits/requests', requireAuth, requireModulePerm('benefits', 'view'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      const snap = await db.collection('benChangeRequests').get();
      let rows = snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }));
      if (!flags.canViewAll && flags.scope === 'own') {
        rows = rows.filter((r) => r.empId === flags.empId);
      }
      if (!flags.canSalary) {
        rows = rows.map((r) => ({ ...r, currentMonthly: null, proposedMonthly: null, masked: true }));
      }
      rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      res.json(rows);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/benefits/requests', requireAuth, requireModulePerm('benefits', 'create'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      const settings = await getBenSettings(db);
      const body = req.body || {};
      const empId = String(body.empId || '').trim();
      if (!empId) {
        res.status(400).json({ error: 'empId is required.' });
        return;
      }
      const proposedMonthly = roundMoney(Number(body.proposedMonthly || 0), Number(settings.roundingStep || 1));
      const currentMonthly = roundMoney(Number(body.currentMonthly || 0), Number(settings.roundingStep || 1));
      const jumpPct = currentMonthly > 0 ? Number((((proposedMonthly - currentMonthly) / currentMonthly) * 100).toFixed(1)) : 0;

      // Confirmed policy: EVERY salary revision requires CEO or Finance approval (threshold = 0)
      const docData = {
        empId,
        empName: String(body.empName || ''),
        type: String(body.type || 'INCREASE'),
        gradeCode: String(body.gradeCode || ''),
        currentMonthly,
        proposedMonthly,
        changePct: jumpPct,
        proposedItems: Array.isArray(body.proposedItems) ? body.proposedItems : [],
        effectiveFrom: String(body.effectiveFrom || nowIso().slice(0, 10)),
        reason: String(body.reason || ''),
        status: 'GM_OR_FINANCE', // Direct to mandatory CEO or Finance sign-off
        requiresExecApproval: true,
        largeJumpWarning: Math.abs(jumpPct) >= Number(settings.largeJumpAlertPct || 25),
        proposedByUid: String(req.user?.uid || ''),
        proposedByEmail: String(req.user?.email || ''),
        proposedByEmpId: flags.empId,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      const ref = await db.collection('benChangeRequests').add(docData);
      await writeAuditLog(req.user!, 'benefits.revision.proposed', 'benChangeRequests', ref.id, null, { empId, type: docData.type, status: docData.status });
      res.status(201).json({ id: ref.id, ...docData });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/benefits/requests/:id/decide', requireAuth, requireModulePerm('benefits', 'approve'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      const decision = String(req.body?.decision || '').toUpperCase();
      const note = String(req.body?.note || '').trim();
      const ref = db.collection('benChangeRequests').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Change request not found.' });
        return;
      }
      const data = snap.data() as AnyDoc;

      // Four-eyes enforcement: proposer cannot approve & HR cannot approve their own pay
      if (decision === 'APPROVE') {
        if (data.proposedByUid && data.proposedByUid === String(req.user?.uid || '')) {
          res.status(403).json({ error: 'Four-eyes rule: proposer cannot approve their own revision.' });
          return;
        }
        if (data.empId && flags.empId && data.empId === flags.empId) {
          res.status(403).json({ error: 'You cannot approve your own salary revision.' });
          return;
        }
        if (!flags.canExecApprove) {
          res.status(403).json({ error: 'CEO or Finance approval is required for every salary revision.' });
          return;
        }
      }

      if (decision === 'REJECT') {
        await ref.update({
          status: 'REJECTED',
          decisionNote: note,
          decidedByEmail: String(req.user?.email || ''),
          decidedAt: nowIso(),
          updatedAt: nowIso(),
        });
        await writeAuditLog(req.user!, 'benefits.revision.rejected', 'benChangeRequests', ref.id, { status: data.status }, { status: 'REJECTED', note });
        res.json({ ok: true, status: 'REJECTED' });
        return;
      }

      // Approve → immediately apply if effectiveFrom <= today, else SCHEDULED
      const today = nowIso().slice(0, 10);
      const applyNow = !data.effectiveFrom || data.effectiveFrom <= today;
      const nextStatus = applyNow ? 'APPLIED' : 'SCHEDULED';
      await ref.update({
        status: nextStatus,
        decisionNote: note,
        decidedByEmail: String(req.user?.email || ''),
        decidedAt: nowIso(),
        updatedAt: nowIso(),
      });

      if (applyNow) {
        const items = Array.isArray(data.proposedItems) && data.proposedItems.length > 0
          ? data.proposedItems
          : [{ componentId: 'cmp_basic', amount: Number(data.proposedMonthly || 0), currency: 'EGP', calcType: 'FIXED' }];
        await db.collection('benPackages').add({
          empId: data.empId,
          empName: data.empName || '',
          gradeCode: data.gradeCode || '',
          effectiveFrom: data.effectiveFrom || today,
          effectiveTo: '',
          items,
          monthlyTotal: Number(data.proposedMonthly || 0),
          currency: 'EGP',
          version: Date.now(),
          status: 'ACTIVE',
          reason: data.reason || `Approved ${data.type}`,
          requestId: ref.id,
          createdBy: String(req.user?.email || ''),
          createdAt: nowIso(),
          updatedAt: nowIso(),
        });
        await emitCompChanged(db, {
          type: 'REVISION_APPLIED',
          entityId: ref.id,
          empId: data.empId,
          effectiveDate: data.effectiveFrom || today,
          summary: `${data.type} revision approved`,
        }, dispatchWebhook);
      }

      await writeAuditLog(req.user!, 'benefits.revision.approved', 'benChangeRequests', ref.id, { status: data.status }, { status: nextStatus });
      res.json({ ok: true, status: nextStatus });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- BONUSES ---
  app.get('/api/benefits/bonuses', requireAuth, requireModulePerm('benefits', 'view'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      const snap = await db.collection('benBonusAwards').get();
      let rows = snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }));
      if (!flags.canViewAll) rows = rows.filter((b) => b.empId === flags.empId);
      if (!flags.canSalary) rows = rows.map((b) => ({ ...b, amount: null, masked: true }));
      res.json(rows);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/benefits/bonuses', requireAuth, requireModulePerm('benefits', 'create'), async (req, res) => {
    try {
      const body = req.body || {};
      const data = {
        empId: String(body.empId || ''),
        empName: String(body.empName || ''),
        planId: String(body.planId || 'bp_spot'),
        planName: String(body.planName || 'Spot Award'),
        amount: roundMoney(Number(body.amount || 0), 1),
        currency: 'EGP',
        effectiveDate: String(body.effectiveDate || nowIso().slice(0, 10)),
        reason: String(body.reason || ''),
        status: 'PENDING_APPROVAL',
        createdBy: String(req.user?.email || ''),
        createdAt: nowIso(),
      };
      const ref = await db.collection('benBonusAwards').add(data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/benefits/bonuses/:id/approve', requireAuth, requireModulePerm('benefits', 'approve'), async (req, res) => {
    try {
      const ref = db.collection('benBonusAwards').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Bonus award not found.' });
        return;
      }
      const d = snap.data() as AnyDoc;
      await ref.update({
        status: 'APPROVED_FOR_PAYROLL',
        approvedBy: String(req.user?.email || ''),
        approvedAt: nowIso(),
      });
      await emitCompChanged(db, {
        type: 'BONUS_APPROVED',
        entityId: ref.id,
        empId: d.empId,
        effectiveDate: d.effectiveDate || nowIso().slice(0, 10),
        summary: `Bonus ${d.planName} approved for payroll`,
      }, dispatchWebhook);
      res.json({ ok: true, status: 'APPROVED_FOR_PAYROLL' });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- SOCIAL & MEDICAL INSURANCE ---
  app.get('/api/benefits/insurance/social', requireAuth, requireModulePerm('benefits', 'view'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      if (!flags.canInsurance) {
        res.status(403).json({ error: 'benefits.insurance or benefits.salary required.' });
        return;
      }
      const snap = await db.collection('benSocialEnrollments').get();
      res.json(snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) })));
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.get('/api/benefits/insurance/medical', requireAuth, requireModulePerm('benefits', 'view'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      if (!flags.canInsurance) {
        res.status(403).json({ error: 'benefits.insurance or benefits.salary required.' });
        return;
      }
      const snap = await db.collection('benMedicalEnrollments').get();
      res.json(snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) })));
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/benefits/insurance/enroll', requireAuth, requireModulePerm('benefits', 'view'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      if (!flags.canInsurance) {
        res.status(403).json({ error: 'benefits.insurance permission required.' });
        return;
      }
      const body = req.body || {};
      const kind = String(body.kind || 'SOCIAL').toUpperCase();
      const col = kind === 'MEDICAL' ? 'benMedicalEnrollments' : 'benSocialEnrollments';
      const ref = body.id ? db.collection(col).doc(String(body.id)) : db.collection(col).doc();
      const data = { ...body, id: ref.id, updatedAt: nowIso() };
      await ref.set(data, { merge: true });
      await writeAuditLog(req.user!, `benefits.insurance.${kind.toLowerCase()}.enrolled`, col, ref.id, null, data);
      res.status(201).json(data);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.get('/api/benefits/insurance/renewals', requireAuth, requireModulePerm('benefits', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('benMedicalPlans').get();
      const now = Date.now();
      const rows = snap.docs
        .map((d): AnyDoc => {
          const m = d.data() as AnyDoc;
          const daysLeft = m.renewalDate ? Math.ceil((new Date(m.renewalDate).getTime() - now) / 86400_000) : null;
          return { id: d.id, nameEn: m.nameEn, nameAr: m.nameAr, provider: m.provider, renewalDate: m.renewalDate, daysLeft };
        })
        .sort((a, b) => Number(a.daysLeft ?? 9999) - Number(b.daysLeft ?? 9999));
      res.json(rows);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- TOTAL REWARDS STATEMENT (Cash, Allowances, Bonuses, Employer Social Insurance, Medical Insurance) ---
  app.get('/api/benefits/statement/:empId', requireAuth, requireModulePerm('benefits', 'view'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      const empId = String(req.params.empId || flags.empId || '');
      if (!empId) {
        res.status(400).json({ error: 'empId is required.' });
        return;
      }
      if (!flags.canSalary && empId !== flags.empId) {
        res.status(403).json({ error: 'You can only view your own Total Rewards Statement.' });
        return;
      }
      await logAccess(db, req.user, 'view_statement', empId, `/api/benefits/statement/${empId}`);

      const [pkg, empSnap, bonusSnap, socSnap, insRateSnap, medEnrSnap, medPlanSnap, settings] = await Promise.all([
        resolvePackage(db, empId),
        db.collection('employees').doc(empId).get(),
        db.collection('benBonusAwards').where('empId', '==', empId).get(),
        db.collection('benSocialEnrollments').where('empId', '==', empId).limit(1).get(),
        db.collection('benInsuranceRates').limit(1).get(),
        db.collection('benMedicalEnrollments').where('empId', '==', empId).limit(1).get(),
        db.collection('benMedicalPlans').get(),
        getBenSettings(db),
      ]);

      const items: AnyDoc[] = Array.isArray(pkg?.items) ? pkg.items : [];
      const basicMonthly = Number(items.find((i) => i.code === 'BASIC' || i.componentId === 'cmp_basic')?.amount || 0);
      const allowancesMonthly = Math.max(0, Number(pkg?.monthlyTotal || 0) - basicMonthly);

      const bonuses = bonusSnap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
        .filter((b) => b.status === 'APPROVED_FOR_PAYROLL');
      const annualBonuses = bonuses.reduce((s, b) => s + Number(b.amount || 0), 0);

      // Employer social insurance preview
      const rate = insRateSnap.empty ? { employerPct: 18.75, maxInsurableWage: 14500 } : (insRateSnap.docs[0].data() as AnyDoc);
      const socDoc = socSnap.empty ? null : (socSnap.docs[0].data() as AnyDoc);
      const declaredWage = Number(socDoc?.declaredWage || pkg?.monthlyTotal || 0);
      const insurableBase = Math.min(declaredWage, Number(rate.maxInsurableWage || 14500));
      const employerInsuranceAnnual = socDoc?.status === 'ENROLLED'
        ? roundMoney(insurableBase * (Number(rate.employerPct || 18.75) / 100) * 12, 1)
        : 0;

      // Employer medical insurance cost
      const medDoc = medEnrSnap.empty ? null : (medEnrSnap.docs[0].data() as AnyDoc);
      const medPlan = medDoc
        ? medPlanSnap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) })).find((m) => m.id === medDoc.planId)
        : null;
      const memberCount = 1 + (Array.isArray(medDoc?.dependents) ? medDoc.dependents.length : 0);
      const medicalInsuranceAnnual = medPlan
        ? roundMoney(Number(medPlan.annualPremiumPerMember || 0) * memberCount * (Number(medPlan.employerSharePct || 100) / 100), 1)
        : 0;

      const annualCash = roundMoney(basicMonthly * 12, 1);
      const annualAllowances = roundMoney(allowancesMonthly * 12, 1);
      const totalRewardsAnnual = roundMoney(annualCash + annualAllowances + annualBonuses + employerInsuranceAnnual + medicalInsuranceAnnual, 1);

      res.json({
        employee: empSnap.exists
          ? { id: empSnap.id, nameEn: empSnap.data()?.nameEn, nameAr: empSnap.data()?.nameAr, empNo: empSnap.data()?.empNo }
          : { id: empId, nameEn: 'Employee', nameAr: 'موظف', empNo: empId },
        currency: settings.currency || 'EGP',
        annualCash,
        annualAllowances,
        annualBonuses,
        employerInsuranceAnnual,
        medicalInsuranceAnnual,
        totalRewardsAnnual,
        items,
        bonuses,
        socialStatus: socDoc?.status || 'NOT_ENROLLED',
        medicalPlanName: medPlan ? { en: medPlan.nameEn, ar: medPlan.nameAr } : null,
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- ACCESS LOG ---
  app.get('/api/benefits/access-log', requireAuth, requireModulePerm('benefits', 'view'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      if (!flags.canSalary) {
        res.status(403).json({ error: 'benefits.salary required.' });
        return;
      }
      const snap = await db.collection('benAccessLog').limit(200).get();
      const rows = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
        .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
      res.json(rows);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- EXPORT CSV (Salary values only with benefits.salary) ---
  app.get('/api/benefits/export', requireAuth, requireModulePerm('benefits', 'export'), async (req, res) => {
    try {
      const flags = getBenFlags(req.user);
      const snap = await db.collection('benPackages').where('status', '==', 'ACTIVE').get();
      const rows = snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }));
      const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const headers = flags.canSalary
        ? ['empId', 'empName', 'gradeCode', 'monthlyTotal', 'currency', 'effectiveFrom', 'version', 'status']
        : ['empId', 'empName', 'gradeCode', 'effectiveFrom', 'version', 'status'];
      const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="benefits-register.csv"');
      res.send('\uFEFF' + csv);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- SCHEDULED APPLY JOB ---
  app.post('/api/benefits/jobs/apply-scheduled', requireAuth, requireModulePerm('benefits', 'edit'), async (_req, res) => {
    try {
      const today = nowIso().slice(0, 10);
      const snap = await db.collection('benChangeRequests').where('status', '==', 'SCHEDULED').get();
      let applied = 0;
      for (const doc of snap.docs) {
        const d = doc.data() as AnyDoc;
        if (d.effectiveFrom && d.effectiveFrom <= today) {
          await doc.ref.update({ status: 'APPLIED', appliedAt: nowIso(), updatedAt: nowIso() });
          applied += 1;
        }
      }
      res.json({ ok: true, applied });
    } catch (err) {
      handleServerError(res, err);
    }
  });
}
