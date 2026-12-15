import type { Express, Request, Response, NextFunction } from 'express';
import type { Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  DEFAULT_MODULES,
  DEFAULT_ROLES,
  DEFAULT_ONBOARDING_ASSET_CATEGORIES,
  DEFAULT_ONBOARDING_CONTRACT_TEMPLATES,
  DEFAULT_ONBOARDING_DOC_TYPES,
  DEFAULT_ONBOARDING_POLICIES,
  DEFAULT_ONBOARDING_SETTINGS,
  DEFAULT_ONBOARDING_TEMPLATES,
  DEFAULT_ONBOARDING_TEMPLATE_TASKS,
} from './seedData.ts';
import { seedOnboardingSamplesInternal } from './onboardingSamples.ts';
import type { ModulePermission, PermissionMap, WebhookEvent } from '../src/types.ts';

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

export interface OnboardingRouteDeps {
  db: Firestore;
  requireAuth: (req: Request, res: Response, next: NextFunction) => Promise<void> | void;
  requireModulePerm: (moduleKey: string, action: keyof ModulePermission) => (req: Request, res: Response, next: NextFunction) => void;
  requireModuleSecret: (req: Request, res: Response, next: NextFunction) => void;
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
  dispatchWebhooks: (event: WebhookEvent, payload: Record<string, unknown>) => Promise<void>;
}

const STAGE_ORDER = ['PRE_BOARDING', 'DOCS_PENDING', 'ORIENTATION', 'PROBATION', 'COMPLETED'] as const;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateStr: string, offsetDays: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return todayIso();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function isSuperAdmin(user: AuthedUserLike): boolean {
  return user.claims.roleIds.includes('super_admin');
}

function getOnboardingScope(user: AuthedUserLike): string {
  if (isSuperAdmin(user)) return 'all';
  return user.claims.perms?.onboarding?.scope || 'own';
}

function isHrOrAdmin(user: AuthedUserLike): boolean {
  if (isSuperAdmin(user)) return true;
  return Boolean(user.claims.perms?.onboarding?.view) && getOnboardingScope(user) === 'all';
}

function isManagerOrAbove(user: AuthedUserLike): boolean {
  if (isSuperAdmin(user)) return true;
  const scope = getOnboardingScope(user);
  return Boolean(user.claims.perms?.onboarding?.view) && (scope === 'all' || scope === 'dept' || scope === 'team');
}

function canAccessCase(user: AuthedUserLike, c: Record<string, unknown>): boolean {
  if (isSuperAdmin(user)) return true;
  const scope = getOnboardingScope(user);
  if (scope === 'all') return true;
  const myEmpId = user.claims.empId || '';
  if (myEmpId && String(c.empId || '') === myEmpId) return true;
  if (scope === 'dept' && user.claims.deptId && String(c.deptId || '') === user.claims.deptId) return true;
  if ((scope === 'team' || scope === 'dept') && myEmpId && String(c.managerId || '') === myEmpId) return true;
  return false;
}

function renderTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_m, key: string) => vars[key] ?? '');
}

async function getSettings(db: Firestore) {
  const snap = await db.collection('onboardingSettings').doc('default').get();
  if (!snap.exists) return { ...DEFAULT_ONBOARDING_SETTINGS };
  return { ...DEFAULT_ONBOARDING_SETTINGS, ...(snap.data() || {}) };
}

async function selectBestTemplate(
  db: Firestore,
  criteria: { jobTypeId?: string; levelId?: string; deptId?: string; location?: string }
): Promise<string> {
  const snap = await db.collection('onboardingTemplates').where('active', '==', true).get();
  if (snap.empty) return '';
  let bestId = '';
  let bestScore = -1;
  let defaultId = '';

  for (const docSnap of snap.docs) {
    const t = docSnap.data();
    if (t.isDefault) defaultId = docSnap.id;
    let score = 0;
    if (t.jobTypeId && criteria.jobTypeId) {
      if (t.jobTypeId === criteria.jobTypeId) score += 8;
      else continue;
    }
    if (t.levelId && criteria.levelId) {
      if (t.levelId === criteria.levelId) score += 4;
      else continue;
    }
    if (t.deptId && criteria.deptId) {
      if (t.deptId === criteria.deptId) score += 2;
      else continue;
    }
    if (t.location && criteria.location) {
      if (t.location === criteria.location) score += 1;
      else continue;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = docSnap.id;
    }
  }
  return bestId || defaultId || snap.docs[0].id;
}

export async function recomputeCaseProgress(db: Firestore, caseId: string): Promise<number> {
  const tasksSnap = await db.collection('onboardingTasks').where('caseId', '==', caseId).get();
  const docsSnap = await db.collection('onboardingDocs').where('caseId', '==', caseId).get();
  const totalItems = tasksSnap.size + docsSnap.size;
  if (totalItems === 0) {
    await db.collection('onboardingCases').doc(caseId).set({ progressPct: 0, updatedAt: new Date().toISOString() }, { merge: true });
    return 0;
  }
  const doneTasks = tasksSnap.docs.filter((d) => d.data().status === 'DONE').length;
  const doneDocs = docsSnap.docs.filter((d) => ['UPLOADED', 'VERIFIED'].includes(String(d.data().status || ''))).length;
  const pct = Math.min(100, Math.round(((doneTasks + doneDocs) / totalItems) * 100));
  await db.collection('onboardingCases').doc(caseId).set({ progressPct: pct, updatedAt: new Date().toISOString() }, { merge: true });
  return pct;
}

export async function seedOnboardingInternal(db: Firestore, actor: ActorLike) {
  const now = new Date().toISOString();
  const batch = db.batch();

  const onboardingMod = DEFAULT_MODULES.find((m) => m.key === 'onboarding');
  if (onboardingMod) {
    batch.set(db.collection('moduleRegistry').doc('onboarding'), onboardingMod, { merge: true });
  }

  for (const roleId of ['hr_manager', 'manager', 'new_hire']) {
    const roleDef = DEFAULT_ROLES.find((r) => r.id === roleId);
    if (roleDef) {
      batch.set(
        db.collection('roles').doc(roleDef.id),
        {
          nameEn: roleDef.nameEn,
          nameAr: roleDef.nameAr,
          description: roleDef.description,
          isSystem: roleDef.isSystem,
          permissions: roleDef.permissions,
          updatedAt: now,
        },
        { merge: true }
      );
    }
  }

  for (const d of DEFAULT_ONBOARDING_DOC_TYPES) {
    batch.set(db.collection('onboardingDocTypes').doc(d.id), d, { merge: true });
  }
  for (const p of DEFAULT_ONBOARDING_POLICIES) {
    batch.set(db.collection('onboardingPolicies').doc(p.id), p, { merge: true });
  }
  for (const c of DEFAULT_ONBOARDING_ASSET_CATEGORIES) {
    batch.set(db.collection('onboardingAssetCategories').doc(c.id), c, { merge: true });
  }
  for (const ct of DEFAULT_ONBOARDING_CONTRACT_TEMPLATES) {
    batch.set(db.collection('onboardingContractTemplates').doc(ct.id), ct, { merge: true });
  }
  for (const tpl of DEFAULT_ONBOARDING_TEMPLATES) {
    batch.set(db.collection('onboardingTemplates').doc(tpl.id), { ...tpl, updatedAt: now }, { merge: true });
  }
  for (const tt of DEFAULT_ONBOARDING_TEMPLATE_TASKS) {
    batch.set(db.collection('onboardingTemplateTasks').doc(tt.id), tt, { merge: true });
  }

  batch.set(
    db.collection('onboardingSettings').doc('default'),
    { ...DEFAULT_ONBOARDING_SETTINGS, updatedAt: now },
    { merge: true }
  );

  await batch.commit();

  // Also ensure super_admin has onboarding full permissions if role exists
  const saRef = db.collection('roles').doc('super_admin');
  const saSnap = await saRef.get();
  if (saSnap.exists) {
    const perms = (saSnap.data()?.permissions || {}) as PermissionMap;
    if (!perms.onboarding?.view) {
      await saRef.set(
        {
          permissions: {
            ...perms,
            onboarding: { view: true, create: true, edit: true, approve: true, export: true, scope: 'all' },
          },
          updatedAt: now,
        },
        { merge: true }
      );
    }
  }

  await db.collection('auditLogs').add({
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: 'onboarding.seed',
    entityType: 'onboardingSettings',
    entityId: 'default',
    before: null,
    after: {
      templates: DEFAULT_ONBOARDING_TEMPLATES.length,
      docTypes: DEFAULT_ONBOARDING_DOC_TYPES.length,
      policies: DEFAULT_ONBOARDING_POLICIES.length,
      assetCategories: DEFAULT_ONBOARDING_ASSET_CATEGORIES.length,
    },
    timestamp: now,
  });

  return {
    templates: DEFAULT_ONBOARDING_TEMPLATES.length,
    docTypes: DEFAULT_ONBOARDING_DOC_TYPES.length,
    policies: DEFAULT_ONBOARDING_POLICIES.length,
    assetCategories: DEFAULT_ONBOARDING_ASSET_CATEGORIES.length,
  };
}

export async function createOnboardingCaseInternal(params: {
  db: Firestore;
  empId: string;
  emp: Record<string, unknown>;
  startDate?: string;
  projectOrSite?: string;
  location?: 'OFFICE' | 'SITE';
  buddyId?: string;
  templateId?: string;
  createdFrom?: string;
  actor: ActorLike;
  writeAuditLog: OnboardingRouteDeps['writeAuditLog'];
}) {
  const { db, empId, emp, actor, writeAuditLog } = params;
  const now = new Date().toISOString();
  const startDate = params.startDate || String(emp.hireDate || todayIso());
  const location: 'OFFICE' | 'SITE' = params.location || 'OFFICE';
  const projectOrSite = params.projectOrSite || (location === 'SITE' ? 'Main Site' : 'Head Office');

  // Auto-select best template if not explicitly supplied
  let templateId = params.templateId || '';
  if (!templateId) {
    templateId = await selectBestTemplate(db, {
      jobTypeId: String(emp.typeId || ''),
      levelId: String(emp.levelId || ''),
      deptId: String(emp.deptId || ''),
      location,
    });
  }

  const caseData = {
    empId,
    empNo: String(emp.empNo || ''),
    empNameEn: String(emp.nameEn || ''),
    empNameAr: String(emp.nameAr || emp.nameEn || ''),
    empEmail: String(emp.workEmail || ''),
    jobTypeId: String(emp.typeId || ''),
    levelId: String(emp.levelId || ''),
    deptId: String(emp.deptId || ''),
    titleId: String(emp.titleId || ''),
    templateId,
    status: 'PRE_BOARDING',
    startDate,
    projectOrSite,
    location,
    managerId: String(emp.managerId || ''),
    buddyId: params.buddyId || '',
    progressPct: 0,
    holdReason: '',
    createdFrom: params.createdFrom || 'MANUAL',
    createdAt: now,
    updatedAt: now,
  };

  const caseRef = await db.collection('onboardingCases').add(caseData);
  const caseId = caseRef.id;

  const batch = db.batch();

  // Copy template tasks into onboardingTasks (editing template never mutates existing cases)
  if (templateId) {
    const ttSnap = await db.collection('onboardingTemplateTasks').where('templateId', '==', templateId).get();
    for (const d of ttSnap.docs) {
      const tt = d.data();
      const dueDate = addDays(startDate, Number(tt.dueOffsetDays || 0));
      batch.set(db.collection('onboardingTasks').doc(), {
        caseId,
        section: String(tt.section || 'General'),
        titleEn: String(tt.titleEn || ''),
        titleAr: String(tt.titleAr || ''),
        ownerRole: String(tt.ownerRole || 'HR'),
        assigneeUid: '',
        dueDate,
        status: 'PENDING',
        blocksStart: Boolean(tt.blocksStart),
        docTypeId: String(tt.docTypeId || ''),
        targetModule: String(tt.targetModule || ''),
        instructions: String(tt.instructions || ''),
        completedBy: '',
        completedAt: '',
      });
    }
  }

  // Create document placeholder records for active doc types
  const docTypesSnap = await db.collection('onboardingDocTypes').where('active', '==', true).get();
  for (const dt of docTypesSnap.docs) {
    batch.set(db.collection('onboardingDocs').doc(), {
      caseId,
      docTypeId: dt.id,
      fileUrl: '',
      fileName: '',
      status: 'MISSING',
      rejectReason: '',
      expiryDate: '',
      submittedData: {},
      uploadedBy: '',
      uploadedAt: '',
      verifiedBy: '',
      verifiedAt: '',
    });
  }

  // Auto-create probation check-ins from Settings (default 30, 60, 90)
  const settings = await getSettings(db);
  const probationDays: number[] = Array.isArray(settings.probationDays) && settings.probationDays.length > 0
    ? settings.probationDays.map((n: unknown) => Number(n)).filter((n: number) => n > 0)
    : [30, 60, 90];

  for (const dayNumber of probationDays) {
    batch.set(db.collection('onboardingCheckins').doc(), {
      caseId,
      dayNumber,
      dueDate: addDays(startDate, dayNumber),
      status: 'PENDING',
      ratings: null,
      comments: '',
      completedBy: '',
      completedAt: '',
    });
  }

  await batch.commit();

  // Set initial probationEnd on employee based on largest check-in day
  const maxDay = Math.max(...probationDays);
  const probationEnd = addDays(startDate, maxDay);
  await db.collection('employees').doc(empId).set({ probationEnd, updatedAt: now }, { merge: true });

  await writeAuditLog(actor, 'onboarding.case.created', 'onboardingCases', caseId, null, caseData);

  return { id: caseId, ...caseData };
}

export async function cancelOpenCasesForEmployee(
  db: Firestore,
  empId: string,
  reason: string,
  actor: ActorLike,
  writeAuditLog: OnboardingRouteDeps['writeAuditLog']
): Promise<string[]> {
  const snap = await db.collection('onboardingCases').where('empId', '==', empId).get();
  const outstandingAssets: string[] = [];
  const now = new Date().toISOString();

  for (const docSnap of snap.docs) {
    const c = docSnap.data();
    if (c.status === 'COMPLETED' || c.status === 'CANCELLED') continue;

    const assetsSnap = await db.collection('onboardingAssets').where('caseId', '==', docSnap.id).get();
    const unreturned = assetsSnap.docs
      .filter((a) => ['REQUESTED', 'READY', 'HANDED_OVER'].includes(String(a.data().status || '')))
      .map((a) => `${a.data().itemName || a.id}${a.data().serialNo ? ` (${a.data().serialNo})` : ''}`);

    outstandingAssets.push(...unreturned);

    const after = {
      ...c,
      status: 'CANCELLED',
      cancelReason: reason || 'Employee terminated in HR Main',
      outstandingAssets: unreturned,
      updatedAt: now,
    };
    await docSnap.ref.set(after, { merge: true });
    await writeAuditLog(actor, 'onboarding.case.auto_cancelled', 'onboardingCases', docSnap.id, c, after);
  }
  return outstandingAssets;
}

export function registerOnboardingRoutes(app: Express, deps: OnboardingRouteDeps) {
  const { db, requireAuth, requireModulePerm, requireModuleSecret, hasPerm, writeAuditLog, handleServerError, dispatchWebhooks } = deps;

  // Idempotent Onboarding Seed
  app.post('/api/onboarding/seed', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isSuperAdmin(user) && !hasPerm(user.claims.perms, 'users', 'edit') && !isHrOrAdmin(user)) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'Requires Super Admin or HR Manager permissions.' });
        return;
      }
      const counts = await seedOnboardingInternal(db, user);
      res.json({ ok: true, seeded: counts });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Idempotent Full Sample Data for all Onboarding sections
  app.post('/api/onboarding/seed-samples', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isSuperAdmin(user) && !hasPerm(user.claims.perms, 'users', 'edit') && !isHrOrAdmin(user)) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'Requires Super Admin or HR Manager permissions.' });
        return;
      }
      await seedOnboardingInternal(db, user);
      const samples = await seedOnboardingSamplesInternal(db, user);
      res.json({ ok: true, samples });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Dashboard metrics
  app.get('/api/onboarding/dashboard', requireAuth, requireModulePerm('onboarding', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isManagerOrAbove(user)) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'Manager or HR access required.' });
        return;
      }
      const projectFilter = String(req.query.projectOrSite || '').trim().toLowerCase();
      const managerFilter = String(req.query.managerId || '').trim();

      const casesSnap = await db.collection('onboardingCases').limit(300).get();
      let cases = casesSnap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((c) => canAccessCase(user, c));

      if (projectFilter) {
        cases = cases.filter((c) => String(c.projectOrSite || '').toLowerCase().includes(projectFilter));
      }
      if (managerFilter) {
        cases = cases.filter((c) => String(c.managerId || '') === managerFilter);
      }

      const byStage: Record<string, number> = {};
      for (const s of [...STAGE_ORDER, 'ON_HOLD', 'CANCELLED']) byStage[s] = 0;
      for (const c of cases) {
        const st = String(c.status || 'PRE_BOARDING');
        byStage[st] = (byStage[st] || 0) + 1;
      }

      const caseIds = new Set(cases.map((c) => c.id));
      const today = todayIso();
      const nextWeek = addDays(today, 7);

      const tasksSnap = await db.collection('onboardingTasks').where('status', '==', 'PENDING').limit(500).get();
      const overdueTasks = tasksSnap.docs.filter((d) => {
        const t = d.data();
        return caseIds.has(String(t.caseId)) && String(t.dueDate || '') < today;
      }).length;

      const docsSnap = await db.collection('onboardingDocs').where('status', '==', 'UPLOADED').limit(500).get();
      const docsWaitingVerification = docsSnap.docs.filter((d) => caseIds.has(String(d.data().caseId))).length;

      const startersThisWeek = cases.filter((c) => {
        const sd = String(c.startDate || '');
        return sd >= today && sd <= nextWeek && c.status !== 'CANCELLED';
      }).length;

      const upcomingStarters = cases
        .filter((c) => c.status !== 'CANCELLED' && c.status !== 'COMPLETED')
        .sort((a, b) => String(a.startDate || '').localeCompare(String(b.startDate || '')))
        .slice(0, 10);

      res.json({
        totalCases: cases.length,
        byStage,
        overdueTasks,
        startersThisWeek,
        docsWaitingVerification,
        upcomingStarters,
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // List cases
  app.get('/api/onboarding/cases', requireAuth, requireModulePerm('onboarding', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const snap = await db.collection('onboardingCases').limit(300).get();
      const cases = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((c) => canAccessCase(user, c))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      res.json({ cases });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Manual case creation for an existing employee
  app.post('/api/onboarding/cases', requireAuth, requireModulePerm('onboarding', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrOrAdmin(user)) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'HR access required to create onboarding cases.' });
        return;
      }
      const schema = z.object({
        empId: z.string().min(1).max(128),
        startDate: z.string().max(20).optional(),
        projectOrSite: z.string().max(160).optional(),
        location: z.enum(['OFFICE', 'SITE']).optional(),
        templateId: z.string().max(128).optional(),
        buddyId: z.string().max(128).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
        return;
      }

      const empSnap = await db.collection('employees').doc(parsed.data.empId).get();
      if (!empSnap.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Employee not found.' });
        return;
      }
      const created = await createOnboardingCaseInternal({
        db,
        empId: empSnap.id,
        emp: empSnap.data()!,
        startDate: parsed.data.startDate,
        projectOrSite: parsed.data.projectOrSite,
        location: parsed.data.location,
        templateId: parsed.data.templateId,
        buddyId: parsed.data.buddyId,
        createdFrom: 'MANUAL',
        actor: user,
        writeAuditLog,
      });
      res.status(201).json(created);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Case detail with all related records
  app.get('/api/onboarding/cases/:id', requireAuth, requireModulePerm('onboarding', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const caseId = String(req.params.id);
      const caseSnap = await db.collection('onboardingCases').doc(caseId).get();
      if (!caseSnap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const caseData: AnyDoc = { id: caseSnap.id, ...(caseSnap.data() as Record<string, unknown>) };
      if (!canAccessCase(user, caseData)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }

      const [tasksSnap, docsSnap, contractsSnap, acksSnap, assetsSnap, schedSnap, checkinsSnap, empSnap] =
        await Promise.all([
          db.collection('onboardingTasks').where('caseId', '==', caseId).get(),
          db.collection('onboardingDocs').where('caseId', '==', caseId).get(),
          db.collection('onboardingContracts').where('caseId', '==', caseId).get(),
          db.collection('onboardingAcks').where('caseId', '==', caseId).get(),
          db.collection('onboardingAssets').where('caseId', '==', caseId).get(),
          db.collection('onboardingSchedule').where('caseId', '==', caseId).get(),
          db.collection('onboardingCheckins').where('caseId', '==', caseId).get(),
          db.collection('employees').doc(String(caseData.empId)).get(),
        ]);

      res.json({
        caseData,
        employee: empSnap.exists ? { id: empSnap.id, ...empSnap.data() } : null,
        tasks: tasksSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        docs: docsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        contracts: contractsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        acks: acksSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        assets: assetsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        schedule: schedSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        checkins: checkinsSnap.docs
          .map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
          .sort((a, b) => Number(a.dayNumber || 0) - Number(b.dayNumber || 0)),
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Update case metadata (buddy/foreman, project/site, manager)
  app.patch('/api/onboarding/cases/:id', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const caseId = String(req.params.id);
      const ref = db.collection('onboardingCases').doc(caseId);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      if (!canAccessCase(user, before)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const schema = z.object({
        buddyId: z.string().max(128).optional(),
        managerId: z.string().max(128).optional(),
        projectOrSite: z.string().max(160).optional(),
        location: z.enum(['OFFICE', 'SITE']).optional(),
        startDate: z.string().max(20).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const updates = { ...parsed.data, updatedAt: new Date().toISOString() };
      await ref.set(updates, { merge: true });
      const after = { ...before, ...updates };
      await writeAuditLog(user, 'onboarding.case.updated', 'onboardingCases', caseId, before, after);
      res.json({ id: caseId, ...after });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Stage transition with blocksStart validation & auto-activate employee on startDate
  app.patch('/api/onboarding/cases/:id/stage', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      if (!isHrOrAdmin(user) && !hasPerm(user.claims.perms, 'onboarding', 'approve')) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'HR or approval permission required.' });
        return;
      }
      const caseId = String(req.params.id);
      const ref = db.collection('onboardingCases').doc(caseId);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const schema = z.object({
        status: z.enum(['PRE_BOARDING', 'DOCS_PENDING', 'ORIENTATION', 'PROBATION', 'COMPLETED', 'ON_HOLD', 'CANCELLED']),
        reason: z.string().max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const nextStatus = parsed.data.status;

      // Enforce blocksStart before ORIENTATION
      if (nextStatus === 'ORIENTATION') {
        const tasksSnap = await db.collection('onboardingTasks').where('caseId', '==', caseId).get();
        const blockingPending = tasksSnap.docs
          .map((d) => d.data())
          .filter((t) => Boolean(t.blocksStart) && t.status !== 'DONE');
        if (blockingPending.length > 0) {
          res.status(400).json({
            error: 'BLOCKING_TASKS_PENDING',
            message: `Complete ${blockingPending.length} blocking task(s) before moving to ORIENTATION.`,
            blockingTasks: blockingPending.map((t) => ({ titleEn: t.titleEn, titleAr: t.titleAr })),
          });
          return;
        }
      }

      const now = new Date().toISOString();
      const updates: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: now,
      };
      if (nextStatus === 'ON_HOLD') updates.holdReason = parsed.data.reason || '';
      if (nextStatus === 'CANCELLED') updates.cancelReason = parsed.data.reason || '';

      await ref.set(updates, { merge: true });
      const after = { ...before, ...updates };
      await writeAuditLog(user, 'onboarding.case.stage_changed', 'onboardingCases', caseId, before, after);

      // When start date has arrived and case enters ORIENTATION or PROBATION, activate DRAFT employee
      const startDate = String(before.startDate || '');
      if ((nextStatus === 'ORIENTATION' || nextStatus === 'PROBATION') && startDate && startDate <= todayIso()) {
        const empRef = db.collection('employees').doc(String(before.empId));
        const empSnap = await empRef.get();
        if (empSnap.exists && empSnap.data()?.status === 'DRAFT') {
          const empBefore = empSnap.data()!;
          const empAfter = { ...empBefore, status: 'ACTIVE', updatedAt: now };
          await empRef.set({ status: 'ACTIVE', updatedAt: now }, { merge: true });
          await writeAuditLog(user, 'employee.activated_by_onboarding', 'employees', empSnap.id, empBefore, empAfter);
          void dispatchWebhooks('employee.updated', { id: empSnap.id, ...empAfter });
        }
      }

      res.json({ id: caseId, ...after });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Pre-boarding Portal (/onboarding/me) ---
  app.get('/api/onboarding/me', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      let empId = user.claims.empId || '';
      if (!empId) {
        const uSnap = await db.collection('users').doc(user.uid).get();
        empId = String(uSnap.data()?.empId || '');
      }
      if (!empId) {
        const empQuery = await db.collection('employees').where('workEmail', '==', user.email).limit(1).get();
        if (!empQuery.empty) empId = empQuery.docs[0].id;
      }

      const [docTypesSnap, policiesSnap, assetCatsSnap] = await Promise.all([
        db.collection('onboardingDocTypes').where('active', '==', true).get(),
        db.collection('onboardingPolicies').where('active', '==', true).get(),
        db.collection('onboardingAssetCategories').where('active', '==', true).get(),
      ]);

      if (!empId) {
        res.json({
          caseData: null,
          employee: null,
          docs: [],
          docTypes: docTypesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
          policies: policiesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
          assetCategories: assetCatsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
          acks: [],
          contracts: [],
          assets: [],
          schedule: [],
          tasks: [],
        });
        return;
      }

      const caseSnap = await db.collection('onboardingCases').where('empId', '==', empId).limit(5).get();
      const openCaseDoc =
        caseSnap.docs.find((d) => d.data().status !== 'CANCELLED') || caseSnap.docs[0];

      if (!openCaseDoc) {
        const empSnap = await db.collection('employees').doc(empId).get();
        res.json({
          caseData: null,
          employee: empSnap.exists ? { id: empSnap.id, ...empSnap.data() } : null,
          docs: [],
          docTypes: docTypesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
          policies: policiesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
          assetCategories: assetCatsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
          acks: [],
          contracts: [],
          assets: [],
          schedule: [],
          tasks: [],
        });
        return;
      }

      const caseId = openCaseDoc.id;
      const [docsSnap, acksSnap, contractsSnap, assetsSnap, schedSnap, tasksSnap, empSnap, privSnap] =
        await Promise.all([
          db.collection('onboardingDocs').where('caseId', '==', caseId).get(),
          db.collection('onboardingAcks').where('caseId', '==', caseId).get(),
          db.collection('onboardingContracts').where('caseId', '==', caseId).get(),
          db.collection('onboardingAssets').where('caseId', '==', caseId).get(),
          db.collection('onboardingSchedule').where('caseId', '==', caseId).get(),
          db.collection('onboardingTasks').where('caseId', '==', caseId).get(),
          db.collection('employees').doc(empId).get(),
          db.collection('employeesPrivate').doc(empId).get(),
        ]);

      const privData = privSnap.exists ? privSnap.data() : {};
      res.json({
        caseData: { id: caseId, ...openCaseDoc.data() },
        employee: empSnap.exists ? { id: empSnap.id, ...empSnap.data() } : null,
        personalPrivate: {
          nationalId: privData?.nationalId || '',
          bankName: privData?.bankName || '',
          bankAccount: privData?.bankAccount || '',
          iban: privData?.iban || '',
          address: privData?.address || '',
          emergencyContactName: privData?.emergencyContactName || '',
          emergencyContactPhone: privData?.emergencyContactPhone || '',
          dependents: privData?.dependents || '',
        },
        docs: docsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        docTypes: docTypesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        policies: policiesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        assetCategories: assetCatsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        acks: acksSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        contracts: contractsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        assets: assetsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        schedule: schedSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        tasks: tasksSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Portal save personal/bank/emergency/dependents
  app.put('/api/onboarding/me/personal', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const empId = user.claims.empId || '';
      if (!empId) {
        res.status(400).json({ error: 'NO_EMPLOYEE_LINKED' });
        return;
      }
      const schema = z.object({
        phone: z.string().max(40).optional(),
        birthDate: z.string().max(20).optional(),
        gender: z.enum(['MALE', 'FEMALE', 'OTHER', '']).optional(),
        address: z.string().max(500).optional(),
        nationalId: z.string().max(64).optional(),
        bankName: z.string().max(160).optional(),
        bankAccount: z.string().max(80).optional(),
        iban: z.string().max(64).optional(),
        emergencyContactName: z.string().max(160).optional(),
        emergencyContactPhone: z.string().max(40).optional(),
        dependents: z.string().max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const now = new Date().toISOString();
      const pubUpdates: Record<string, unknown> = { updatedAt: now };
      if (parsed.data.phone !== undefined) pubUpdates.phone = parsed.data.phone;
      if (parsed.data.birthDate !== undefined) pubUpdates.birthDate = parsed.data.birthDate;
      if (parsed.data.gender !== undefined) pubUpdates.gender = parsed.data.gender;
      await db.collection('employees').doc(empId).set(pubUpdates, { merge: true });

      const privUpdates: Record<string, unknown> = {
        empId,
        updatedAt: now,
        ...(parsed.data.address !== undefined ? { address: parsed.data.address } : {}),
        ...(parsed.data.nationalId !== undefined ? { nationalId: parsed.data.nationalId } : {}),
        ...(parsed.data.bankName !== undefined ? { bankName: parsed.data.bankName } : {}),
        ...(parsed.data.bankAccount !== undefined ? { bankAccount: parsed.data.bankAccount } : {}),
        ...(parsed.data.iban !== undefined ? { iban: parsed.data.iban } : {}),
        ...(parsed.data.emergencyContactName !== undefined ? { emergencyContactName: parsed.data.emergencyContactName } : {}),
        ...(parsed.data.emergencyContactPhone !== undefined ? { emergencyContactPhone: parsed.data.emergencyContactPhone } : {}),
        ...(parsed.data.dependents !== undefined ? { dependents: parsed.data.dependents } : {}),
      };
      await db.collection('employeesPrivate').doc(empId).set(privUpdates, { merge: true });
      await writeAuditLog(user, 'onboarding.portal.personal_updated', 'employeesPrivate', empId, null, { fields: Object.keys(privUpdates) });
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Portal upload document (accepts Storage URL or compressed image data URL <= 5MB)
  app.post('/api/onboarding/me/upload', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        docId: z.string().min(1).max(128),
        fileUrl: z.string().min(1).max(800_000),
        fileName: z.string().max(200).optional(),
        expiryDate: z.string().max(20).optional(),
        submittedData: z.record(z.string(), z.string().max(200)).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD', message: 'File exceeds allowed size or is invalid.' });
        return;
      }

      const ref = db.collection('onboardingDocs').doc(parsed.data.docId);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const caseSnap = await db.collection('onboardingCases').doc(String(before.caseId)).get();
      if (!caseSnap.exists || !canAccessCase(user, caseSnap.data()!)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }

      const now = new Date().toISOString();
      const updates = {
        fileUrl: parsed.data.fileUrl,
        fileName: parsed.data.fileName || 'upload',
        expiryDate: parsed.data.expiryDate || '',
        submittedData: parsed.data.submittedData || {},
        status: 'UPLOADED',
        rejectReason: '',
        uploadedBy: user.uid,
        uploadedAt: now,
      };
      await ref.set(updates, { merge: true });
      await recomputeCaseProgress(db, String(before.caseId));
      await writeAuditLog(user, 'onboarding.doc.uploaded', 'onboardingDocs', ref.id, { status: before.status }, { status: 'UPLOADED', fileName: updates.fileName });
      res.json({ id: ref.id, ...before, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Portal acknowledge policy
  app.post('/api/onboarding/me/ack', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        caseId: z.string().min(1).max(128),
        policyId: z.string().min(1).max(128),
        acknowledgedName: z.string().min(1).max(160).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const caseSnap = await db.collection('onboardingCases').doc(parsed.data.caseId).get();
      if (!caseSnap.exists || !canAccessCase(user, caseSnap.data()!)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const empId = String(caseSnap.data()?.empId || '');
      const existing = await db
        .collection('onboardingAcks')
        .where('caseId', '==', parsed.data.caseId)
        .where('policyId', '==', parsed.data.policyId)
        .limit(1)
        .get();
      if (!existing.empty) {
        res.json({ id: existing.docs[0].id, ...existing.docs[0].data() });
        return;
      }
      const now = new Date().toISOString();
      const ackData = {
        caseId: parsed.data.caseId,
        policyId: parsed.data.policyId,
        empId,
        acknowledgedName: parsed.data.acknowledgedName || user.displayName || user.email,
        acknowledgedAt: now,
        acknowledgedBy: user.uid,
      };
      const ref = await db.collection('onboardingAcks').add(ackData);
      await writeAuditLog(user, 'onboarding.policy.acknowledged', 'onboardingAcks', ref.id, null, ackData);
      res.status(201).json({ id: ref.id, ...ackData });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Templates CRUD ---
  app.get('/api/onboarding/templates', requireAuth, requireModulePerm('onboarding', 'view'), async (_req, res) => {
    try {
      const [tplSnap, tasksSnap] = await Promise.all([
        db.collection('onboardingTemplates').get(),
        db.collection('onboardingTemplateTasks').get(),
      ]);
      const tasksByTpl = new Map<string, Array<Record<string, unknown>>>();
      for (const d of tasksSnap.docs) {
        const data: AnyDoc = { id: d.id, ...(d.data() as Record<string, unknown>) };
        const tid = String(data.templateId || '');
        if (!tasksByTpl.has(tid)) tasksByTpl.set(tid, []);
        tasksByTpl.get(tid)!.push(data);
      }
      const templates = tplSnap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
        tasks: (tasksByTpl.get(d.id) || []).sort((a, b) => Number(a.order || 0) - Number(b.order || 0)),
      }));
      res.json({ templates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/onboarding/templates', requireAuth, requireModulePerm('onboarding', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        nameEn: z.string().min(1).max(160),
        nameAr: z.string().min(1).max(160),
        descriptionEn: z.string().max(400).optional(),
        descriptionAr: z.string().max(400).optional(),
        jobTypeId: z.string().max(128).optional(),
        levelId: z.string().max(128).optional(),
        deptId: z.string().max(128).optional(),
        location: z.enum(['OFFICE', 'SITE', '']).optional(),
        isDefault: z.boolean().optional(),
        active: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const now = new Date().toISOString();
      const data = { ...parsed.data, active: parsed.data.active ?? true, createdAt: now, updatedAt: now };
      const ref = await db.collection('onboardingTemplates').add(data);
      await writeAuditLog(user, 'onboarding.template.created', 'onboardingTemplates', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data, tasks: [] });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/onboarding/templates/:id', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const ref = db.collection('onboardingTemplates').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const updates = { ...req.body, updatedAt: new Date().toISOString() };
      delete updates.id;
      delete updates.tasks;
      await ref.set(updates, { merge: true });
      await writeAuditLog(user, 'onboarding.template.updated', 'onboardingTemplates', id, before, { ...before, ...updates });
      res.json({ id, ...before, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.delete('/api/onboarding/templates/:id', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const ref = db.collection('onboardingTemplates').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const tasksSnap = await db.collection('onboardingTemplateTasks').where('templateId', '==', id).get();
      const batch = db.batch();
      tasksSnap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(ref);
      await batch.commit();
      await writeAuditLog(user, 'onboarding.template.deleted', 'onboardingTemplates', id, before, null);
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/onboarding/templates/:id/tasks', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const templateId = String(req.params.id);
      const schema = z.object({
        titleEn: z.string().min(1).max(200),
        titleAr: z.string().min(1).max(200),
        section: z.string().max(60).default('General'),
        ownerRole: z.string().max(40).default('HR'),
        dueOffsetDays: z.number().int().min(-90).max(365).default(0),
        blocksStart: z.boolean().default(false),
        docTypeId: z.string().max(128).optional(),
        targetModule: z.string().max(64).optional(),
        instructions: z.string().max(500).optional(),
        order: z.number().int().default(10),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
        return;
      }
      const data = { templateId, ...parsed.data };
      const ref = await db.collection('onboardingTemplateTasks').add(data);
      await writeAuditLog(user, 'onboarding.template_task.created', 'onboardingTemplateTasks', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.delete('/api/onboarding/templates/:id/tasks/:taskId', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const taskId = String(req.params.taskId);
      const ref = db.collection('onboardingTemplateTasks').doc(taskId);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      await ref.delete();
      await writeAuditLog(user, 'onboarding.template_task.deleted', 'onboardingTemplateTasks', taskId, snap.data()!, null);
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Tasks complete ---
  app.post('/api/onboarding/tasks/:id/complete', requireAuth, requireModulePerm('onboarding', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const taskId = String(req.params.id);
      const ref = db.collection('onboardingTasks').doc(taskId);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const caseSnap = await db.collection('onboardingCases').doc(String(before.caseId)).get();
      if (!caseSnap.exists || !canAccessCase(user, caseSnap.data()!)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const nextStatus = req.body?.status === 'PENDING' ? 'PENDING' : 'DONE';
      const now = new Date().toISOString();
      const updates = {
        status: nextStatus,
        completedBy: nextStatus === 'DONE' ? user.uid : '',
        completedAt: nextStatus === 'DONE' ? now : '',
      };
      await ref.set(updates, { merge: true });
      const progressPct = await recomputeCaseProgress(db, String(before.caseId));
      await writeAuditLog(user, 'onboarding.task.updated', 'onboardingTasks', taskId, before, { ...before, ...updates });
      res.json({ id: taskId, ...before, ...updates, progressPct });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Documents verification queue ---
  app.get('/api/onboarding/docs', requireAuth, requireModulePerm('onboarding', 'view'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const statusFilter = String(req.query.status || '').trim();
      const [docsSnap, typesSnap, casesSnap] = await Promise.all([
        db.collection('onboardingDocs').limit(500).get(),
        db.collection('onboardingDocTypes').get(),
        db.collection('onboardingCases').limit(300).get(),
      ]);
      const typeMap = Object.fromEntries(typesSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
      const caseMap = new Map<string, Record<string, unknown>>();
      for (const c of casesSnap.docs) {
        const data = c.data();
        if (canAccessCase(user, data)) caseMap.set(c.id, data);
      }
      const docs = docsSnap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((d) => caseMap.has(String(d.caseId)))
        .filter((d) => (!statusFilter ? true : String(d.status) === statusFilter))
        .map((d) => ({
          ...d,
          docType: typeMap[String(d.docTypeId)] || null,
          caseSummary: caseMap.get(String(d.caseId)) || null,
        }));
      res.json({ docs, docTypes: Object.values(typeMap) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Verify document (blocks self-verification, copies key values to employeesPrivate)
  app.post('/api/onboarding/docs/:id/verify', requireAuth, requireModulePerm('onboarding', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const docId = String(req.params.id);
      const ref = db.collection('onboardingDocs').doc(docId);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const caseSnap = await db.collection('onboardingCases').doc(String(before.caseId)).get();
      if (!caseSnap.exists) {
        res.status(404).json({ error: 'CASE_NOT_FOUND' });
        return;
      }
      const caseData = caseSnap.data()!;
      if (user.claims.empId && user.claims.empId === String(caseData.empId)) {
        res.status(403).json({ error: 'SELF_VERIFY_FORBIDDEN', message: 'You cannot verify your own documents.' });
        return;
      }

      const now = new Date().toISOString();
      const expiryDate = req.body?.expiryDate !== undefined ? String(req.body.expiryDate) : String(before.expiryDate || '');
      const updates = {
        status: 'VERIFIED',
        rejectReason: '',
        expiryDate,
        verifiedBy: user.uid,
        verifiedAt: now,
      };
      await ref.set(updates, { merge: true });

      // Copy verified key values (national ID, bank) into employeesPrivate
      const submitted = (before.submittedData || {}) as Record<string, string>;
      const privPatch: Record<string, unknown> = {};
      for (const k of ['nationalId', 'bankName', 'bankAccount', 'iban', 'passportNo']) {
        if (submitted[k]) privPatch[k] = submitted[k];
      }
      if (req.body?.verifiedValues && typeof req.body.verifiedValues === 'object') {
        for (const k of ['nationalId', 'bankName', 'bankAccount', 'iban', 'passportNo']) {
          if (req.body.verifiedValues[k]) privPatch[k] = String(req.body.verifiedValues[k]);
        }
      }
      if (Object.keys(privPatch).length > 0) {
        await db.collection('employeesPrivate').doc(String(caseData.empId)).set(
          { empId: String(caseData.empId), ...privPatch, updatedAt: now },
          { merge: true }
        );
      }

      await recomputeCaseProgress(db, String(before.caseId));
      await writeAuditLog(user, 'onboarding.doc.verified', 'onboardingDocs', docId, { status: before.status }, updates);
      res.json({ id: docId, ...before, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Reject document (reason required)
  app.post('/api/onboarding/docs/:id/reject', requireAuth, requireModulePerm('onboarding', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const docId = String(req.params.id);
      const reason = String(req.body?.reason || '').trim();
      if (!reason) {
        res.status(400).json({ error: 'REASON_REQUIRED', message: 'Rejection reason is required.' });
        return;
      }
      const ref = db.collection('onboardingDocs').doc(docId);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const now = new Date().toISOString();
      const updates = {
        status: 'REJECTED',
        rejectReason: reason,
        verifiedBy: user.uid,
        verifiedAt: now,
      };
      await ref.set(updates, { merge: true });
      await recomputeCaseProgress(db, String(before.caseId));

      // Notify new hire
      const caseSnap = await db.collection('onboardingCases').doc(String(before.caseId)).get();
      if (caseSnap.exists) {
        const empId = String(caseSnap.data()?.empId || '');
        const uSnap = await db.collection('users').where('empId', '==', empId).limit(1).get();
        await db.collection('notifications').add({
          userId: uSnap.empty ? '' : uSnap.docs[0].id,
          empId,
          type: 'DOC_REJECTED',
          titleEn: 'Document rejected — action required',
          titleAr: 'تم رفض مستند — يرجى إعادة الرفع',
          bodyEn: reason,
          bodyAr: reason,
          route: '/onboarding/me',
          read: false,
          createdAt: now,
        });
      }

      await writeAuditLog(user, 'onboarding.doc.rejected', 'onboardingDocs', docId, { status: before.status }, updates);
      res.json({ id: docId, ...before, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Contracts ---
  app.get('/api/onboarding/contracts', requireAuth, requireModulePerm('onboarding', 'view'), async (_req, res) => {
    try {
      const [cSnap, tSnap] = await Promise.all([
        db.collection('onboardingContracts').limit(200).get(),
        db.collection('onboardingContractTemplates').get(),
      ]);
      res.json({
        contracts: cSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        templates: tSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // :id is caseId
  app.post('/api/onboarding/contracts/:id/generate', requireAuth, requireModulePerm('onboarding', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const caseId = String(req.params.id);
      const caseSnap = await db.collection('onboardingCases').doc(caseId).get();
      if (!caseSnap.exists) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Case not found.' });
        return;
      }
      const c = caseSnap.data()!;
      const empSnap = await db.collection('employees').doc(String(c.empId)).get();
      const emp = empSnap.exists ? empSnap.data()! : {};

      let titleLabel = 'Employee';
      if (c.titleId) {
        const tSnap = await db.collection('jobTitles').doc(String(c.titleId)).get();
        if (tSnap.exists) titleLabel = String(tSnap.data()?.nameEn || titleLabel);
      }
      let jobTypeLabel = 'Full Time';
      let jobTypeCode = '';
      if (c.jobTypeId) {
        const jtSnap = await db.collection('jobTypes').doc(String(c.jobTypeId)).get();
        if (jtSnap.exists) {
          jobTypeLabel = String(jtSnap.data()?.nameEn || jobTypeLabel);
          jobTypeCode = String(jtSnap.data()?.code || '');
        }
      }

      const tplId = String(req.body?.templateId || '');
      let tplData: Record<string, unknown> | null = null;
      if (tplId) {
        const s = await db.collection('onboardingContractTemplates').doc(tplId).get();
        if (s.exists) tplData = { id: s.id, ...s.data() };
      }
      if (!tplData) {
        const allTpls = await db.collection('onboardingContractTemplates').where('active', '==', true).get();
        const projectMatch = jobTypeCode === 'PROJECT'
          ? allTpls.docs.find((d) => Boolean(d.data().isFixedTerm))
          : allTpls.docs.find((d) => !d.data().isFixedTerm);
        const chosen = projectMatch || allTpls.docs[0];
        if (chosen) tplData = { id: chosen.id, ...chosen.data() };
      }
      if (!tplData) {
        res.status(400).json({ error: 'NO_TEMPLATE', message: 'No contract template available. Run Onboarding Seed first.' });
        return;
      }

      const vars = {
        nameAr: String(emp.nameAr || c.empNameAr || ''),
        nameEn: String(emp.nameEn || c.empNameEn || ''),
        title: titleLabel,
        startDate: String(c.startDate || todayIso()),
        probationMonths: String(tplData.probationMonths || 3),
        jobType: jobTypeLabel,
      };
      const now = new Date().toISOString();
      const contractData = {
        caseId,
        templateId: String(tplData.id),
        titleEn: String(tplData.nameEn || 'Employment Contract'),
        titleAr: String(tplData.nameAr || 'عقد عمل'),
        renderedEn: renderTemplate(String(tplData.bodyEn || ''), vars),
        renderedAr: renderTemplate(String(tplData.bodyAr || ''), vars),
        isFixedTerm: Boolean(tplData.isFixedTerm || jobTypeCode === 'PROJECT'),
        status: 'SENT',
        acknowledgedName: '',
        acknowledgedAt: '',
        acknowledgedBy: '',
        createdAt: now,
      };
      const ref = await db.collection('onboardingContracts').add(contractData);
      await writeAuditLog(user, 'onboarding.contract.generated', 'onboardingContracts', ref.id, null, contractData);
      res.status(201).json({ id: ref.id, ...contractData });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/onboarding/contracts/:id/acknowledge', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const contractId = String(req.params.id);
      const acknowledgedName = String(req.body?.acknowledgedName || '').trim();
      const accepted = Boolean(req.body?.accepted);
      if (!accepted || !acknowledgedName) {
        res.status(400).json({ error: 'ACK_REQUIRED', message: 'Typed name and checkbox confirmation are required.' });
        return;
      }
      const ref = db.collection('onboardingContracts').doc(contractId);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const caseSnap = await db.collection('onboardingCases').doc(String(before.caseId)).get();
      if (!caseSnap.exists || !canAccessCase(user, caseSnap.data()!)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const now = new Date().toISOString();
      const updates = {
        status: 'ACKNOWLEDGED',
        acknowledgedName,
        acknowledgedAt: now,
        acknowledgedBy: user.uid,
      };
      await ref.set(updates, { merge: true });
      await writeAuditLog(user, 'onboarding.contract.acknowledged', 'onboardingContracts', contractId, { status: before.status }, updates);
      res.json({ id: contractId, ...before, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Handoffs ---
  app.get('/api/onboarding/handoffs', requireAuth, requireModulePerm('onboarding', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('onboardingTasks').limit(500).get();
      const handoffs = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((t) => Boolean(t.targetModule));
      res.json({ handoffs });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // Accepts EITHER x-module-secret (external module) OR HR auth token
  app.post('/api/onboarding/handoffs/:id/complete', async (req, res, next) => {
    if (req.headers['x-module-secret']) {
      return requireModuleSecret(req, res, next);
    }
    return requireAuth(req, res, next);
  }, async (req, res) => {
    try {
      const taskId = String(req.params.id);
      const ref = db.collection('onboardingTasks').doc(taskId);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const actor: ActorLike = req.user
        ? req.user
        : { uid: `module:${req.serviceModuleKey || 'external'}`, email: `${req.serviceModuleKey || 'external'}@service` };
      const now = new Date().toISOString();
      const updates = {
        status: 'DONE',
        completedBy: actor.uid,
        completedAt: now,
      };
      await ref.set(updates, { merge: true });
      await recomputeCaseProgress(db, String(before.caseId));
      await writeAuditLog(actor, 'onboarding.handoff.completed', 'onboardingTasks', taskId, before, { ...before, ...updates });
      res.json({ id: taskId, ...before, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Assets ---
  app.get('/api/onboarding/assets', requireAuth, requireModulePerm('onboarding', 'view'), async (_req, res) => {
    try {
      const [aSnap, catSnap] = await Promise.all([
        db.collection('onboardingAssets').limit(300).get(),
        db.collection('onboardingAssetCategories').get(),
      ]);
      res.json({
        assets: aSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        categories: catSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/onboarding/assets', requireAuth, requireModulePerm('onboarding', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        caseId: z.string().min(1).max(128),
        categoryId: z.string().min(1).max(128),
        itemName: z.string().min(1).max(160),
        serialNo: z.string().max(100).optional(),
        condition: z.string().max(80).optional(),
        size: z.string().max(40).optional(),
        notes: z.string().max(400).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const now = new Date().toISOString();
      const data = {
        ...parsed.data,
        status: 'REQUESTED',
        requestedAt: now,
        employeeConfirmed: false,
      };
      const ref = await db.collection('onboardingAssets').add(data);
      await writeAuditLog(user, 'onboarding.asset.requested', 'onboardingAssets', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/onboarding/assets/:id', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const ref = db.collection('onboardingAssets').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const updates: Record<string, unknown> = {};
      for (const k of ['serialNo', 'condition', 'size', 'status', 'notes', 'itemName']) {
        if (req.body?.[k] !== undefined) updates[k] = req.body[k];
      }
      if (updates.status === 'RETURNED') updates.returnedAt = new Date().toISOString();
      await ref.set(updates, { merge: true });
      await writeAuditLog(user, 'onboarding.asset.updated', 'onboardingAssets', id, before, { ...before, ...updates });
      res.json({ id, ...before, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/onboarding/assets/:id/handover', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const ref = db.collection('onboardingAssets').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const caseSnap = await db.collection('onboardingCases').doc(String(before.caseId)).get();
      if (!caseSnap.exists || !canAccessCase(user, caseSnap.data()!)) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const now = new Date().toISOString();
      const employeeConfirm = Boolean(req.body?.employeeConfirm);
      const updates: Record<string, unknown> = {
        status: 'HANDED_OVER',
        handedOverAt: before.handedOverAt || now,
        ...(req.body?.serialNo ? { serialNo: String(req.body.serialNo) } : {}),
        ...(req.body?.condition ? { condition: String(req.body.condition) } : {}),
        ...(employeeConfirm ? { employeeConfirmed: true, confirmedAt: now } : {}),
      };
      await ref.set(updates, { merge: true });
      await writeAuditLog(user, employeeConfirm ? 'onboarding.asset.confirmed' : 'onboarding.asset.handed_over', 'onboardingAssets', id, before, { ...before, ...updates });
      res.json({ id, ...before, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Orientation Schedule ---
  app.get('/api/onboarding/schedule', requireAuth, requireModulePerm('onboarding', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('onboardingSchedule').limit(300).get();
      const items = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
      res.json({ items });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/onboarding/schedule', requireAuth, requireModulePerm('onboarding', 'create'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        caseId: z.string().min(1).max(128),
        titleEn: z.string().min(1).max(160),
        titleAr: z.string().min(1).max(160),
        date: z.string().min(8).max(20),
        time: z.string().min(3).max(20),
        placeOrSite: z.string().min(1).max(160),
        host: z.string().min(1).max(120),
        mandatory: z.boolean().default(true),
        notes: z.string().max(400).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const data = { ...parsed.data, createdAt: new Date().toISOString() };
      const ref = await db.collection('onboardingSchedule').add(data);
      await writeAuditLog(user, 'onboarding.schedule.created', 'onboardingSchedule', ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.delete('/api/onboarding/schedule/:id', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      await db.collection('onboardingSchedule').doc(id).delete();
      await writeAuditLog(user, 'onboarding.schedule.deleted', 'onboardingSchedule', id, null, null);
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Probation Check-ins & Decision ---
  app.get('/api/onboarding/checkins', requireAuth, requireModulePerm('onboarding', 'view'), async (_req, res) => {
    try {
      const snap = await db.collection('onboardingCheckins').limit(300).get();
      const checkins = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')));
      res.json({ checkins });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/onboarding/checkins/:id/complete', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const id = String(req.params.id);
      const ref = db.collection('onboardingCheckins').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const schema = z.object({
        ratings: z.object({
          attendance: z.number().int().min(1).max(5),
          quality: z.number().int().min(1).max(5),
          teamwork: z.number().int().min(1).max(5),
          learning: z.number().int().min(1).max(5),
        }),
        comments: z.string().max(1000).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD', message: 'Ratings must be 1 to 5.' });
        return;
      }
      const now = new Date().toISOString();
      const updates = {
        status: 'COMPLETED',
        ratings: parsed.data.ratings,
        comments: parsed.data.comments || '',
        completedBy: user.uid,
        completedAt: now,
      };
      await ref.set(updates, { merge: true });
      await writeAuditLog(user, 'onboarding.checkin.completed', 'onboardingCheckins', id, before, { ...before, ...updates });
      res.json({ id, ...before, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/onboarding/probation/:caseId/decision', requireAuth, requireModulePerm('onboarding', 'approve'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const caseId = String(req.params.caseId);
      const caseRef = db.collection('onboardingCases').doc(caseId);
      const caseSnap = await caseRef.get();
      if (!caseSnap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const c = caseSnap.data()!;
      const empId = String(c.empId);
      const empRef = db.collection('employees').doc(empId);
      const empSnap = await empRef.get();
      const empBefore = empSnap.exists ? empSnap.data()! : {};
      const schema = z.object({
        decision: z.enum(['CONFIRM', 'EXTEND', 'TERMINATE']),
        newProbationEnd: z.string().max(20).optional(),
        reason: z.string().max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const now = new Date().toISOString();

      if (parsed.data.decision === 'CONFIRM') {
        await caseRef.set({ status: 'COMPLETED', probationDecision: 'CONFIRM', updatedAt: now }, { merge: true });
        await empRef.set({ status: 'ACTIVE', probationEnd: todayIso(), updatedAt: now }, { merge: true });
        await writeAuditLog(user, 'onboarding.probation.confirm', 'onboardingCases', caseId, c, { ...c, status: 'COMPLETED' });
        void dispatchWebhooks('employee.updated', { id: empId, ...empBefore, status: 'ACTIVE', probationEnd: todayIso() });
        res.json({ ok: true, decision: 'CONFIRM' });
        return;
      }

      if (parsed.data.decision === 'EXTEND') {
        if (!parsed.data.newProbationEnd) {
          res.status(400).json({ error: 'DATE_REQUIRED', message: 'New probation end date is required.' });
          return;
        }
        await empRef.set({ probationEnd: parsed.data.newProbationEnd, updatedAt: now }, { merge: true });
        await caseRef.set({ status: 'PROBATION', probationDecision: 'EXTEND', updatedAt: now }, { merge: true });
        await writeAuditLog(user, 'onboarding.probation.extend', 'employees', empId, empBefore, { ...empBefore, probationEnd: parsed.data.newProbationEnd });
        void dispatchWebhooks('employee.updated', { id: empId, ...empBefore, probationEnd: parsed.data.newProbationEnd });
        res.json({ ok: true, decision: 'EXTEND', probationEnd: parsed.data.newProbationEnd });
        return;
      }

      // TERMINATE — uses existing termination path (webhooks + audit + auto-cancel case + outstanding assets)
      const terminationReason = parsed.data.reason || 'Did not pass probation';
      const empAfter = {
        ...empBefore,
        status: 'TERMINATED',
        terminationDate: todayIso(),
        terminationReason,
        updatedAt: now,
      };
      await empRef.set(empAfter, { merge: true });
      await writeAuditLog(user, 'employee.terminated', 'employees', empId, empBefore, empAfter);
      const outstandingAssets = await cancelOpenCasesForEmployee(db, empId, terminationReason, user, writeAuditLog);
      void dispatchWebhooks('employee.terminated', { id: empId, ...empAfter });
      res.json({ ok: true, decision: 'TERMINATE', outstandingAssets });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Settings & Lookup CRUD ---
  app.get('/api/onboarding/settings', requireAuth, requireModulePerm('onboarding', 'view'), async (_req, res) => {
    try {
      const [settings, dtSnap, ctSnap, polSnap, acSnap] = await Promise.all([
        getSettings(db),
        db.collection('onboardingDocTypes').get(),
        db.collection('onboardingContractTemplates').get(),
        db.collection('onboardingPolicies').get(),
        db.collection('onboardingAssetCategories').get(),
      ]);
      res.json({
        settings,
        docTypes: dtSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        contractTemplates: ctSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        policies: polSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        assetCategories: acSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.put('/api/onboarding/settings', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const schema = z.object({
        probationDays: z.array(z.number().int().min(1).max(365)).min(1).max(6),
        taskDueReminderDays: z.number().int().min(1).max(30).default(2),
        licenceExpiryReminderDays: z.number().int().min(1).max(180).default(30),
        autoActivateOnStartDate: z.boolean().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const ref = db.collection('onboardingSettings').doc('default');
      const before = (await ref.get()).data() || null;
      const after = { ...parsed.data, updatedAt: new Date().toISOString() };
      await ref.set(after, { merge: true });
      await writeAuditLog(user, 'onboarding.settings.updated', 'onboardingSettings', 'default', before, after);
      res.json(after);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  const SETTING_COLLECTIONS: Record<string, string> = {
    docTypes: 'onboardingDocTypes',
    contractTemplates: 'onboardingContractTemplates',
    policies: 'onboardingPolicies',
    assetCategories: 'onboardingAssetCategories',
  };

  app.post('/api/onboarding/settings/:kind', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const col = SETTING_COLLECTIONS[String(req.params.kind)];
      if (!col) {
        res.status(400).json({ error: 'INVALID_COLLECTION' });
        return;
      }
      const data = { ...req.body, active: req.body?.active ?? true };
      const ref = await db.collection(col).add(data);
      await writeAuditLog(user, `onboarding.${req.params.kind}.created`, col, ref.id, null, data);
      res.status(201).json({ id: ref.id, ...data });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/onboarding/settings/:kind/:id', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const col = SETTING_COLLECTIONS[String(req.params.kind)];
      if (!col) {
        res.status(400).json({ error: 'INVALID_COLLECTION' });
        return;
      }
      const id = String(req.params.id);
      const ref = db.collection(col).doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const updates = { ...req.body };
      delete updates.id;
      await ref.set(updates, { merge: true });
      await writeAuditLog(user, `onboarding.${req.params.kind}.updated`, col, id, before, { ...before, ...updates });
      res.json({ id, ...before, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- Scheduled reminders (cron-callable) + Notifications bell ---
  app.post('/api/onboarding/reminders/run', requireAuth, requireModulePerm('onboarding', 'edit'), async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const settings = await getSettings(db);
      const today = todayIso();
      const taskHorizon = addDays(today, Number(settings.taskDueReminderDays || 2));
      const licenceHorizon = addDays(today, Number(settings.licenceExpiryReminderDays || 30));
      const now = new Date().toISOString();
      let created = 0;

      const batch = db.batch();
      const tasksSnap = await db.collection('onboardingTasks').where('status', '==', 'PENDING').limit(200).get();
      for (const d of tasksSnap.docs) {
        const t = d.data();
        if (t.dueDate && t.dueDate <= taskHorizon) {
          batch.set(db.collection('notifications').doc(), {
            userId: user.uid,
            type: 'TASK_DUE',
            titleEn: `Task due: ${t.titleEn}`,
            titleAr: `مهمة مستحقة: ${t.titleAr}`,
            bodyEn: `Due ${t.dueDate} (${t.ownerRole})`,
            bodyAr: `الاستحقاق ${t.dueDate} (${t.ownerRole})`,
            route: '/onboarding',
            read: false,
            createdAt: now,
          });
          created++;
        }
      }

      const docsSnap = await db.collection('onboardingDocs').limit(200).get();
      for (const d of docsSnap.docs) {
        const docData = d.data();
        if (docData.status === 'REJECTED') {
          batch.set(db.collection('notifications').doc(), {
            userId: user.uid,
            type: 'DOC_REJECTED',
            titleEn: 'Rejected onboarding document',
            titleAr: 'مستند تهيئة مرفوض',
            bodyEn: docData.rejectReason || 'Re-upload required',
            bodyAr: docData.rejectReason || 'يرجى إعادة الرفع',
            route: '/onboarding',
            read: false,
            createdAt: now,
          });
          created++;
        } else if (docData.expiryDate && docData.expiryDate <= licenceHorizon && docData.expiryDate >= today) {
          batch.set(db.collection('notifications').doc(), {
            userId: user.uid,
            type: 'LICENCE_EXPIRING',
            titleEn: 'Document / licence expiring soon',
            titleAr: 'مستند / رخصة تقترب من الانتهاء',
            bodyEn: `Expires on ${docData.expiryDate}`,
            bodyAr: `تاريخ الانتهاء ${docData.expiryDate}`,
            route: '/onboarding',
            read: false,
            createdAt: now,
          });
          created++;
        }
      }

      const checkinsSnap = await db.collection('onboardingCheckins').where('status', '==', 'PENDING').limit(200).get();
      for (const d of checkinsSnap.docs) {
        const ck = d.data();
        if (ck.dueDate && ck.dueDate <= taskHorizon) {
          batch.set(db.collection('notifications').doc(), {
            userId: user.uid,
            type: 'CHECKIN_DUE',
            titleEn: `Probation day ${ck.dayNumber} check-in due`,
            titleAr: `متابعة فترة التجربة (يوم ${ck.dayNumber}) مستحقة`,
            bodyEn: `Due ${ck.dueDate}`,
            bodyAr: `الاستحقاق ${ck.dueDate}`,
            route: '/onboarding',
            read: false,
            createdAt: now,
          });
          created++;
        }
      }

      if (created > 0) await batch.commit();
      res.json({ ok: true, notificationsCreated: created });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.get('/api/notifications', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const snap = await db.collection('notifications').where('userId', '==', user.uid).limit(30).get();
      const items = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      res.json({ notifications: items });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/notifications/:id/read', requireAuth, async (req, res) => {
    try {
      const user = req.user as AuthedUserLike;
      const ref = db.collection('notifications').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists || String(snap.data()?.userId || '') !== user.uid) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      await ref.set({ read: true }, { merge: true });
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err);
    }
  });
}
