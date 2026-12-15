import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { z } from 'zod';
import {
  DEFAULT_DEPARTMENTS,
  DEFAULT_JOB_LEVELS,
  DEFAULT_JOB_TITLES,
  DEFAULT_JOB_TYPES,
  DEFAULT_MODULES,
  DEFAULT_ROLES,
} from './server/seedData.ts';
import {
  cancelOpenCasesForEmployee,
  createOnboardingCaseInternal,
  registerOnboardingRoutes,
  seedOnboardingInternal,
} from './server/onboardingRoutes.ts';
import {
  deleteFaceDataForEmployee,
  registerAttendanceRoutes,
  seedAttendanceInternal,
} from './server/attendanceRoutes.ts';
import {
  createTerminationEncashment,
  registerLeaveRoutes,
  seedLeaveInternal,
} from './server/leaveRoutes.ts';
import {
  registerShiftsRoutes,
  removeFutureShiftAssignments,
} from './server/shiftsRoutes.ts';
import {
  closeOpenHelpRequestsForEmployee,
  registerHelpdeskRoutes,
} from './server/helpdeskRoutes.ts';
import {
  endBenefitsOnTermination,
  registerBenefitsRoutes,
} from './server/benefitsRoutes.ts';
import {
  openClearanceOnTermination,
  registerAssetsRoutes,
  seedAssetsInternal,
} from './server/assetsRoutes.ts';
import type { ModulePermission, PermissionMap, Role, Scope, WebhookEvent } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase applet config
const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
if (!fs.existsSync(configPath)) {
  console.error('Missing firebase-applet-config.json. Please provision Firebase first.');
  process.exit(1);
}
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

// Ensure Google Auth libraries bill Identity Toolkit API quota to the target Firebase project
if (!process.env.GOOGLE_CLOUD_QUOTA_PROJECT && firebaseConfig.projectId) {
  process.env.GOOGLE_CLOUD_QUOTA_PROJECT = firebaseConfig.projectId;
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(adminApp, firebaseConfig.firestoreDatabaseId)
    : getFirestore(adminApp);

const adminAuth = getAuth(adminApp);

const SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || '';
const ALLOW_LOCAL_WEBHOOKS = process.env.ALLOW_LOCAL_WEBHOOKS === 'true';

function parseModuleSecrets(): Record<string, string> {
  try {
    const raw = process.env.MODULE_SECRETS || '{}';
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, string>;
    }
  } catch {
    console.warn('Invalid MODULE_SECRETS JSON; defaulting to empty map.');
  }
  return {};
}

const SCOPE_ORDER: Record<Scope, number> = {
  own: 1,
  team: 2,
  dept: 3,
  all: 4,
};

function mergePermissions(roles: Array<{ permissions?: PermissionMap }>): PermissionMap {
  const merged: PermissionMap = {};
  for (const role of roles) {
    const perms = role.permissions || {};
    for (const [modKey, p] of Object.entries(perms)) {
      if (!p || typeof p !== 'object') continue;
      const existing = merged[modKey];
      if (!existing) {
        merged[modKey] = {
          view: Boolean(p.view),
          create: Boolean(p.create),
          edit: Boolean(p.edit),
          approve: Boolean(p.approve),
          export: Boolean(p.export),
          scope: (p.scope && SCOPE_ORDER[p.scope] ? p.scope : 'own') as Scope,
          ...(p.private ? { private: true } : {}),
          ...(p.face ? { face: true } : {}),
          ...(p.confidential ? { confidential: true } : {}),
          ...(p.salary ? { salary: true } : {}),
          ...(p.insurance ? { insurance: true } : {}),
          ...(p.value ? { value: true } : {}),
          ...(p.charge ? { charge: true } : {}),
        };
      } else {
        const incomingScope = (p.scope && SCOPE_ORDER[p.scope] ? p.scope : 'own') as Scope;
        const nextScope =
          SCOPE_ORDER[incomingScope] > SCOPE_ORDER[existing.scope] ? incomingScope : existing.scope;
        merged[modKey] = {
          view: existing.view || Boolean(p.view),
          create: existing.create || Boolean(p.create),
          edit: existing.edit || Boolean(p.edit),
          approve: existing.approve || Boolean(p.approve),
          export: existing.export || Boolean(p.export),
          scope: nextScope,
          ...(existing.private || p.private ? { private: true } : {}),
          ...(existing.face || p.face ? { face: true } : {}),
          ...(existing.confidential || p.confidential ? { confidential: true } : {}),
          ...(existing.salary || p.salary ? { salary: true } : {}),
          ...(existing.insurance || p.insurance ? { insurance: true } : {}),
          ...(existing.value || p.value ? { value: true } : {}),
          ...(existing.charge || p.charge ? { charge: true } : {}),
        };
      }
    }
  }
  return merged;
}

function hasPerm(perms: PermissionMap | undefined, moduleKey: string, action: keyof ModulePermission): boolean {
  if (!perms || !perms[moduleKey]) return false;
  return Boolean(perms[moduleKey][action]);
}

const SCOPE_TO_DIGIT: Record<Scope, string> = {
  own: '1',
  team: '2',
  dept: '3',
  all: '4',
};

const DIGIT_TO_SCOPE: Record<string, Scope> = {
  '1': 'own',
  '2': 'team',
  '3': 'dept',
  '4': 'all',
};

function encodeCompactPerms(perms: PermissionMap): Record<string, string> {
  const compact: Record<string, string> = {};
  for (const [modKey, p] of Object.entries(perms)) {
    if (!p || typeof p !== 'object') continue;
    let flags = '';
    if (p.view) flags += 'v';
    if (p.create) flags += 'c';
    if (p.edit) flags += 'e';
    if (p.approve) flags += 'a';
    if (p.export) flags += 'x';
    if (p.private) flags += 'p';
    if (p.face) flags += 'f';
    if (p.confidential) flags += 'q';
    if (p.salary) flags += 's';
    if (p.insurance) flags += 'i';
    if (p.value) flags += 'l';
    if (p.charge) flags += 'g';
    if (!flags) continue;
    compact[modKey] = flags + (SCOPE_TO_DIGIT[p.scope] || '1');
  }
  return compact;
}

function decodeCompactPerms(raw: unknown): PermissionMap {
  if (!raw || typeof raw !== 'object') return {};
  const out: PermissionMap = {};
  for (const [modKey, val] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof val === 'string') {
      const scopeDigit = val.slice(-1);
      const flags = val.slice(0, -1);
      out[modKey] = {
        view: flags.includes('v'),
        create: flags.includes('c'),
        edit: flags.includes('e'),
        approve: flags.includes('a'),
        export: flags.includes('x'),
        scope: DIGIT_TO_SCOPE[scopeDigit] || 'own',
        ...(flags.includes('p') ? { private: true } : {}),
        ...(flags.includes('f') ? { face: true } : {}),
        ...(flags.includes('q') ? { confidential: true } : {}),
        ...(flags.includes('s') ? { salary: true } : {}),
        ...(flags.includes('i') ? { insurance: true } : {}),
        ...(flags.includes('l') ? { value: true } : {}),
        ...(flags.includes('g') ? { charge: true } : {}),
      };
    } else if (val && typeof val === 'object') {
      const p = val as Partial<ModulePermission>;
      out[modKey] = {
        view: Boolean(p.view),
        create: Boolean(p.create),
        edit: Boolean(p.edit),
        approve: Boolean(p.approve),
        export: Boolean(p.export),
        scope: (p.scope && SCOPE_ORDER[p.scope] ? p.scope : 'own') as Scope,
        ...(p.private ? { private: true } : {}),
        ...(p.face ? { face: true } : {}),
        ...(p.confidential ? { confidential: true } : {}),
        ...(p.salary ? { salary: true } : {}),
        ...(p.insurance ? { insurance: true } : {}),
        ...(p.value ? { value: true } : {}),
        ...(p.charge ? { charge: true } : {}),
      };
    }
  }
  return out;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isSafeWebhookUrl(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (ALLOW_LOCAL_WEBHOOKS) return true;
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function formatEmpNo(value: number): string {
  return `EMP-${String(value).padStart(4, '0')}`;
}

async function getNextEmpNo(): Promise<string> {
  const counterRef = db.collection('counters').doc('employee');
  const num = await db.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const current = snap.exists ? Number(snap.data()?.value || 0) : 0;
    const next = current + 1;
    tx.set(counterRef, { value: next, prefix: 'EMP-' }, { merge: true });
    return next;
  });
  return formatEmpNo(num);
}

interface AuthedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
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

declare global {
  namespace Express {
    interface Request {
      user?: AuthedUser;
      serviceModuleKey?: string;
    }
  }
}

async function writeAuditLog(
  actor: { uid: string; email: string },
  action: string,
  entityType: string,
  entityId: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null
) {
  try {
    await db.collection('auditLogs').add({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action,
      entityType,
      entityId,
      before: before ?? null,
      after: after ?? null,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}

async function rebuildUserClaims(uid: string): Promise<AuthedUser['claims']> {
  const userRef = db.collection('users').doc(uid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    throw new Error('User record not found');
  }
  const userData = userSnap.data()!;
  const roleIds: string[] = Array.isArray(userData.roleIds) ? userData.roleIds : [];

  const roleDocs: Role[] = [];
  for (const rId of roleIds) {
    const rSnap = await db.collection('roles').doc(rId).get();
    if (rSnap.exists) {
      roleDocs.push({ id: rSnap.id, ...(rSnap.data() as Omit<Role, 'id'>) });
    }
  }

  let deptId = '';
  let managerId = '';
  const empId = String(userData.empId || '');
  if (empId) {
    const empSnap = await db.collection('employees').doc(empId).get();
    if (empSnap.exists) {
      const empData = empSnap.data()!;
      deptId = String(empData.deptId || '');
      managerId = String(empData.managerId || '');
    }
  }

  const perms = userData.status === 'SUSPENDED' ? {} : mergePermissions(roleDocs);
  const nextVersion = Number(userData.claimsVersion || 0) + 1;

  // Compact token claims to stay strictly under Firebase Auth's 1000-byte limit
  const tokenClaims: Record<string, unknown> = {
    roleIds,
    perms: encodeCompactPerms(perms),
    cv: nextVersion,
  };
  if (empId) tokenClaims.empId = empId;
  if (deptId) tokenClaims.deptId = deptId;
  if (managerId) tokenClaims.managerId = managerId;

  // Safety guard: if a very large custom role ever exceeds 950 bytes, drop optional metadata
  if (JSON.stringify(tokenClaims).length > 950) {
    delete tokenClaims.deptId;
    delete tokenClaims.managerId;
  }

  try {
    await adminAuth.setCustomUserClaims(uid, tokenClaims);
  } catch (err) {
    console.warn(
      'setCustomUserClaims skipped (continuing with Firestore-backed claims):',
      err instanceof Error ? err.message : String(err)
    );
  }
  await userRef.set(
    {
      claimsVersion: nextVersion,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  return {
    empId: empId || undefined,
    roleIds,
    perms,
    deptId: deptId || undefined,
    managerId: managerId || undefined,
    claimsVersion: nextVersion,
  };
}

async function validateManagerChain(empId: string | null, newManagerId: string): Promise<boolean> {
  if (!newManagerId) return true;
  if (empId && empId === newManagerId) return false;

  let current = newManagerId;
  const visited = new Set<string>();
  if (empId) visited.add(empId);

  for (let i = 0; i < 50; i++) {
    if (!current) return true;
    if (visited.has(current)) return false;
    visited.add(current);
    const snap = await db.collection('employees').doc(current).get();
    if (!snap.exists) return true;
    current = String(snap.data()?.managerId || '');
  }
  return false;
}

async function dispatchWebhooks(event: WebhookEvent, payload: Record<string, unknown>) {
  try {
    const snap = await db.collection('webhooks').where('active', '==', true).get();
    if (snap.empty) return;

    const body = JSON.stringify({
      event,
      timestamp: new Date().toISOString(),
      data: payload,
    });

    const signature = WEBHOOK_SECRET
      ? 'sha256=' + crypto.createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex')
      : '';

    const deliveries = snap.docs.map(async (docSnap) => {
      const hook = docSnap.data();
      const events: string[] = Array.isArray(hook.events) ? hook.events : [];
      if (!events.includes(event)) return;
      const targetUrl = String(hook.url || '');
      if (!isSafeWebhookUrl(targetUrl)) return;

      let lastStatus = 0;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 5000);
          const resp = await fetch(targetUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-HRMain-Event': event,
              ...(signature ? { 'X-HRMain-Signature': signature } : {}),
            },
            body,
            signal: controller.signal,
          });
          clearTimeout(timeout);
          lastStatus = resp.status;
          if (resp.ok) break;
        } catch {
          lastStatus = 0;
        }
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 300 * attempt));
        }
      }

      await docSnap.ref.set(
        {
          lastStatus,
          lastDeliveredAt: new Date().toISOString(),
        },
        { merge: true }
      );
    });

    await Promise.allSettled(deliveries);
  } catch (err) {
    console.error('Webhook dispatch error:', err);
  }
}

function handleServerError(res: Response, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string })?.code || '';
  if (
    message.includes('PERMISSION_DENIED') ||
    message.includes('7 PERMISSION_DENIED') ||
    message.includes('insufficient authentication scopes') ||
    message.includes('iam-admin/iam') ||
    code === 'auth/internal-error'
  ) {
    // Use 502 so hosting proxies do not replace our actionable JSON body with a generic HTML 403 page
    res.status(502).json({
      error: 'ADMIN_IAM_REQUIRED',
      message:
        'Firebase Admin Auth/IAM permissions are missing on project gen-lang-client-0603672287. Grant roles/firebaseauth.admin, roles/serviceusage.serviceUsageConsumer, and roles/datastore.user to ais-sandbox@ais-europe-west2-b923fcea41fa4.iam.gserviceaccount.com in Google Cloud IAM, wait 1-2 minutes, and retry.',
    });
    return;
  }
  console.error('API Error:', err);
  res.status(500).json({ error: 'INTERNAL_ERROR', message });
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const customHeader = String(req.headers['x-firebase-token'] || '').trim();
  const authHeader = req.headers.authorization || '';
  const idToken =
    customHeader ||
    (authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '');

  if (!idToken) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Missing auth token' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    let roleIds: string[] = Array.isArray(decoded.roleIds) ? decoded.roleIds : [];
    let perms = decodeCompactPerms(decoded.perms);
    let empId = typeof decoded.empId === 'string' ? decoded.empId : undefined;
    let deptId = typeof decoded.deptId === 'string' ? decoded.deptId : undefined;
    let managerId = typeof decoded.managerId === 'string' ? decoded.managerId : undefined;
    let claimsVersion = Number(decoded.cv ?? decoded.claimsVersion ?? 0);

    // If JWT does not yet carry custom claims (e.g., pending refresh or Identity Toolkit quota-project block),
    // hydrate authoritative roles & merged perms from Firestore.
    if (Object.keys(perms).length === 0) {
      try {
        const userSnap = await db.collection('users').doc(decoded.uid).get();
        if (userSnap.exists) {
          const u = userSnap.data()!;
          roleIds = Array.isArray(u.roleIds) ? u.roleIds : roleIds;
          empId = empId || (u.empId ? String(u.empId) : undefined);
          claimsVersion = Number(u.claimsVersion || claimsVersion || 0);
          if (u.status !== 'SUSPENDED' && roleIds.length > 0) {
            const roleDocs: Role[] = [];
            for (const rId of roleIds) {
              const rSnap = await db.collection('roles').doc(rId).get();
              if (rSnap.exists) {
                roleDocs.push({ id: rSnap.id, ...(rSnap.data() as Omit<Role, 'id'>) });
              }
            }
            perms = mergePermissions(roleDocs);
          }
          if (empId && (!deptId || !managerId)) {
            const empSnap = await db.collection('employees').doc(empId).get();
            if (empSnap.exists) {
              const e = empSnap.data()!;
              deptId = deptId || (e.deptId ? String(e.deptId) : undefined);
              managerId = managerId || (e.managerId ? String(e.managerId) : undefined);
            }
          }
        }
      } catch {
        // Non-fatal fallback; caller routes enforce RBAC with whatever claims were decoded
      }
    }

    req.user = {
      uid: decoded.uid,
      email: String(decoded.email || '').toLowerCase(),
      emailVerified: Boolean(decoded.email_verified),
      displayName: String(decoded.name || decoded.email || ''),
      claims: {
        empId,
        roleIds,
        perms,
        deptId,
        managerId,
        claimsVersion,
      },
    };
    next();
  } catch {
    res.status(401).json({ error: 'INVALID_TOKEN', message: 'Invalid or expired ID token' });
  }
}

function requireModulePerm(moduleKey: string, action: keyof ModulePermission) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    if (!hasPerm(req.user.claims.perms, moduleKey, action)) {
      res.status(403).json({
        error: 'FORBIDDEN',
        message: `Missing permission ${moduleKey}.${String(action)}`,
      });
      return;
    }
    next();
  };
}

function requireModuleSecret(req: Request, res: Response, next: NextFunction) {
  const secrets = parseModuleSecrets();
  const providedSecret = String(req.headers['x-module-secret'] || '');
  const moduleKey = String(req.body?.moduleKey || req.headers['x-module-key'] || '');

  if (!providedSecret) {
    res.status(401).json({ error: 'MISSING_MODULE_SECRET' });
    return;
  }

  if (moduleKey) {
    const expected = secrets[moduleKey];
    if (!expected || !safeEqual(expected, providedSecret)) {
      res.status(403).json({ error: 'INVALID_MODULE_SECRET' });
      return;
    }
    req.serviceModuleKey = moduleKey;
    next();
    return;
  }

  // Fallback for service routes that pass only x-module-secret
  for (const [k, v] of Object.entries(secrets)) {
    if (v && safeEqual(v, providedSecret)) {
      req.serviceModuleKey = k;
      next();
      return;
    }
  }
  res.status(403).json({ error: 'INVALID_MODULE_SECRET' });
}

const app = express();
app.use(express.json({ limit: '4mb' }));

// Health
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, projectId: firebaseConfig.projectId });
});

// Public check for pre-added users who need to create a password on first login
app.get('/api/auth/check-user', async (req, res) => {
  try {
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      res.json({ exists: false, mustSetPassword: false });
      return;
    }
    const snap = await db.collection('users').where('email', '==', email).limit(1).get();
    if (snap.empty) {
      res.json({ exists: false, mustSetPassword: false });
      return;
    }
    const data = snap.docs[0].data();
    const isPending = snap.docs[0].id.startsWith('pending_') || Boolean(data.mustSetPassword);
    res.json({
      exists: true,
      mustSetPassword: isPending,
      displayName: String(data.displayName || ''),
    });
  } catch {
    res.json({ exists: false, mustSetPassword: false });
  }
});

// Auth Sync + SUPER_ADMIN_EMAIL Bootstrap
app.post('/api/auth/sync', requireAuth, async (req, res) => {
  try {
    const user = req.user!;
    const userRef = db.collection('users').doc(user.uid);
    const snap = await userRef.get();
    const now = new Date().toISOString();

    const isSuperAdminEmail =
      Boolean(SUPER_ADMIN_EMAIL) && user.email === SUPER_ADMIN_EMAIL;

    let userData: Record<string, unknown>;
    let shouldRebuildClaims = false;

    if (!snap.exists) {
      // Check if there is a pending pre-invited user document matching this email
      const pendingQuery = await db.collection('users').where('email', '==', user.email).limit(1).get();
      let initialRoles: string[] = isSuperAdminEmail ? ['super_admin'] : ['employee'];
      let initialEmpId = '';

      if (!pendingQuery.empty) {
        const pendingDoc = pendingQuery.docs[0];
        const pendingData = pendingDoc.data();
        if (Array.isArray(pendingData.roleIds) && pendingData.roleIds.length > 0) {
          initialRoles = isSuperAdminEmail
            ? Array.from(new Set([...pendingData.roleIds, 'super_admin']))
            : pendingData.roleIds;
        }
        if (pendingData.empId) {
          initialEmpId = String(pendingData.empId);
          await db.collection('employees').doc(initialEmpId).set({ userId: user.uid }, { merge: true });
        }
        if (pendingDoc.id !== user.uid) {
          await pendingDoc.ref.delete().catch(() => {});
        }
      }

      if (isSuperAdminEmail) {
        const srRef = db.collection('roles').doc('super_admin');
        const srSnap = await srRef.get();
        if (!srSnap.exists) {
          const defaultSr = DEFAULT_ROLES.find((r) => r.id === 'super_admin')!;
          await srRef.set({
            nameEn: defaultSr.nameEn,
            nameAr: defaultSr.nameAr,
            description: defaultSr.description,
            isSystem: true,
            permissions: defaultSr.permissions,
            updatedAt: now,
          });
        }
      }

      userData = {
        uid: user.uid,
        empId: initialEmpId,
        email: user.email,
        displayName: user.displayName || user.email.split('@')[0],
        roleIds: initialRoles,
        status: 'ACTIVE',
        mustSetPassword: false,
        claimsVersion: 0,
        lastLoginAt: now,
        loginHistory: [
          {
            timestamp: now,
            ip: String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim(),
            userAgent: String(req.headers['user-agent'] || '').slice(0, 180),
            provider: String(req.body?.provider || 'firebase'),
          },
        ],
        createdAt: now,
        updatedAt: now,
      };
      await userRef.set(userData);
      shouldRebuildClaims = true;
      await writeAuditLog(user, 'user.bootstrap', 'users', user.uid, null, {
        email: user.email,
        roleIds: initialRoles,
      });
    } else {
      userData = snap.data()!;
      const roleIds = Array.isArray(userData.roleIds) ? [...userData.roleIds] : [];
      if (isSuperAdminEmail && !roleIds.includes('super_admin')) {
        roleIds.push('super_admin');
        userData.roleIds = roleIds;
        shouldRebuildClaims = true;
      }

      const history = Array.isArray(userData.loginHistory) ? userData.loginHistory : [];
      const nextHistory = [
        {
          timestamp: now,
          ip: String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim(),
          userAgent: String(req.headers['user-agent'] || '').slice(0, 180),
          provider: String(req.body?.provider || 'firebase'),
        },
        ...history,
      ].slice(0, 20);

      await userRef.set(
        {
          roleIds: userData.roleIds || roleIds,
          lastLoginAt: now,
          loginHistory: nextHistory,
          updatedAt: now,
        },
        { merge: true }
      );
      userData.lastLoginAt = now;
      userData.loginHistory = nextHistory;
    }

    let freshClaims = user.claims;
    const dbClaimsVersion = Number(userData.claimsVersion || 0);
    if (shouldRebuildClaims || dbClaimsVersion !== user.claims.claimsVersion || Object.keys(user.claims.perms || {}).length === 0) {
      freshClaims = await rebuildUserClaims(user.uid);
    }

    const modSnap = await db.collection('moduleRegistry').limit(1).get();
    res.json({
      user: { id: user.uid, ...userData, claimsVersion: freshClaims.claimsVersion },
      claims: freshClaims,
      claimsUpdated: freshClaims.claimsVersion !== user.claims.claimsVersion,
      needsSeed: modSnap.empty,
    });
  } catch (err) {
    handleServerError(res, err);
  }
});

// One-Click Seed
app.post('/api/admin/seed', requireAuth, async (req, res) => {
  try {
    const user = req.user!;
    const isAdmin =
      user.claims.roleIds.includes('super_admin') ||
      (Boolean(SUPER_ADMIN_EMAIL) && user.email === SUPER_ADMIN_EMAIL);
    if (!isAdmin) {
      res.status(403).json({ error: 'FORBIDDEN', message: 'Only Super Admin can run initial seed.' });
      return;
    }

    const now = new Date().toISOString();
    const batch = db.batch();

    for (const mod of DEFAULT_MODULES) {
      batch.set(db.collection('moduleRegistry').doc(mod.key), mod, { merge: true });
    }
    for (const role of DEFAULT_ROLES) {
      batch.set(
        db.collection('roles').doc(role.id),
        {
          nameEn: role.nameEn,
          nameAr: role.nameAr,
          description: role.description,
          isSystem: role.isSystem,
          permissions: role.permissions,
          updatedAt: now,
        },
        { merge: true }
      );
    }
    for (const jt of DEFAULT_JOB_TYPES) {
      batch.set(db.collection('jobTypes').doc(jt.id), jt, { merge: true });
    }
    for (const jl of DEFAULT_JOB_LEVELS) {
      batch.set(db.collection('jobLevels').doc(jl.id), jl, { merge: true });
    }
    for (const d of DEFAULT_DEPARTMENTS) {
      batch.set(db.collection('departments').doc(d.id), d, { merge: true });
    }
    for (const t of DEFAULT_JOB_TITLES) {
      batch.set(db.collection('jobTitles').doc(t.id), t, { merge: true });
    }

    await batch.commit();

    // Ensure counter exists (EMP-0001 format)
    const counterRef = db.collection('counters').doc('employee');
    const counterSnap = await counterRef.get();
    if (!counterSnap.exists) {
      await counterRef.set({ value: 0, prefix: 'EMP-' });
    }

    // Create sample employee linked to Super Admin if none exist
    const empCheck = await db.collection('employees').limit(1).get();
    if (empCheck.empty) {
      const empNo = await getNextEmpNo();
      const empRef = db.collection('employees').doc(user.uid);
      await empRef.set({
        empNo,
        nameEn: user.displayName || 'System Administrator',
        nameAr: 'مدير النظام',
        workEmail: user.email,
        phone: '+20 100 000 0000',
        deptId: 'dept_exec',
        titleId: 'title_ceo',
        levelId: 'lvl_5',
        typeId: 'full_time',
        managerId: '',
        hireDate: now.slice(0, 10),
        status: 'ACTIVE',
        userId: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      await db.collection('users').doc(user.uid).set({ empId: empRef.id }, { merge: true });
    }

    await seedOnboardingInternal(db, user);
    await seedAttendanceInternal(db, user);
    await seedLeaveInternal(db, user);
    await seedAssetsInternal(db, user);

    const claims = await rebuildUserClaims(user.uid);
    await writeAuditLog(user, 'system.seed', 'moduleRegistry', 'suite', null, {
      modules: DEFAULT_MODULES.length,
      roles: DEFAULT_ROLES.length,
      jobTypes: DEFAULT_JOB_TYPES.length,
    });

    res.json({ ok: true, claims, modulesSeeded: DEFAULT_MODULES.length });
  } catch (err) {
    handleServerError(res, err);
  }
});

// Modules list
app.get('/api/modules', requireAuth, async (req, res) => {
  try {
    const [snap, settingsSnap] = await Promise.all([
      db.collection('moduleRegistry').orderBy('order', 'asc').get(),
      db.collection('appSettings').doc('global').get(),
    ]);
    const disabledModules: string[] = Array.isArray(settingsSnap.data()?.disabledModules)
      ? settingsSnap.data()!.disabledModules
      : [];
    const allModules = snap.docs.map((d) => ({ key: d.id, ...d.data() }));
    const perms = req.user!.claims.perms || {};
    const filtered = allModules.filter((m: Record<string, unknown>) => {
      const k = String(m.key || '');
      if (disabledModules.includes(k)) return false;
      return Boolean(perms[k]?.view);
    });
    res.json({ modules: filtered, allCount: allModules.length });
  } catch (err) {
    handleServerError(res, err);
  }
});

// Update module URL / status / labels (Super Admin / users.edit)
app.patch('/api/modules/:key', requireAuth, requireModulePerm('users', 'edit'), async (req, res) => {
  try {
    const key = String(req.params.key);
    const schema = z.object({
      url: z.string().url().max(500).optional(),
      status: z.enum(['active', 'soon']).optional(),
      nameEn: z.string().min(1).max(120).optional(),
      nameAr: z.string().min(1).max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
      return;
    }
    const ref = db.collection('moduleRegistry').doc(key);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const before = snap.data()!;
    const after = { ...before, ...parsed.data };
    await ref.set(parsed.data, { merge: true });
    await writeAuditLog(req.user!, 'module.updated', 'moduleRegistry', key, before, after);
    res.json({ key, ...after });
  } catch (err) {
    handleServerError(res, err);
  }
});

// SSO Code generation
app.post('/api/sso/code', requireAuth, async (req, res) => {
  try {
    const schema = z.object({ moduleKey: z.string().min(1).max(64) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD' });
      return;
    }
    const { moduleKey } = parsed.data;
    if (!hasPerm(req.user!.claims.perms, moduleKey, 'view')) {
      res.status(403).json({ error: 'FORBIDDEN', message: 'No permission for this module.' });
      return;
    }

    const code = crypto.randomBytes(24).toString('base64url');
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    const now = Date.now();

    await db.collection('ssoCodes').doc(codeHash).set({
      uid: req.user!.uid,
      moduleKey,
      createdAt: now,
      expiresAt: now + 60_000,
    });

    await writeAuditLog(req.user!, 'sso.code_issued', 'ssoCodes', moduleKey, null, {
      moduleKey,
      expiresAt: new Date(now + 60_000).toISOString(),
    });

    res.json({ code, expiresIn: 60 });
  } catch (err) {
    handleServerError(res, err);
  }
});

// SSO Verify (called by satellite modules with x-module-secret)
app.post('/api/sso/verify', requireModuleSecret, async (req, res) => {
  try {
    const schema = z.object({
      code: z.string().min(10).max(200),
      moduleKey: z.string().min(1).max(64),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD' });
      return;
    }
    const { code, moduleKey } = parsed.data;
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    const codeRef = db.collection('ssoCodes').doc(codeHash);

    const uid = await db.runTransaction(async (tx) => {
      const snap = await tx.get(codeRef);
      if (!snap.exists) {
        throw new Error('CODE_NOT_FOUND');
      }
      const data = snap.data()!;
      if (data.consumedAt) {
        throw new Error('CODE_ALREADY_USED');
      }
      if (Number(data.expiresAt) < Date.now()) {
        throw new Error('CODE_EXPIRED');
      }
      if (data.moduleKey !== moduleKey) {
        throw new Error('MODULE_MISMATCH');
      }
      tx.update(codeRef, { consumedAt: Date.now() });
      return String(data.uid);
    });

    const userRecord = await adminAuth.getUser(uid);
    const claims = userRecord.customClaims || {};
    const customToken = await adminAuth.createCustomToken(uid, claims);

    await writeAuditLog(
      { uid: `module:${moduleKey}`, email: `${moduleKey}@service` },
      'sso.code_verified',
      'ssoCodes',
      moduleKey,
      null,
      { uid, moduleKey }
    );

    res.json({ customToken, uid, claims });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (['CODE_NOT_FOUND', 'CODE_ALREADY_USED', 'CODE_EXPIRED', 'MODULE_MISMATCH'].includes(msg)) {
      res.status(401).json({ error: msg });
      return;
    }
    handleServerError(res, err);
  }
});

// Service API: Employee snapshot
app.get('/api/employees/:id/snapshot', requireModuleSecret, async (req, res) => {
  try {
    const empSnap = await db.collection('employees').doc(String(req.params.id)).get();
    if (!empSnap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const e = empSnap.data()!;
    const [deptSnap, titleSnap, mgrSnap] = await Promise.all([
      e.deptId ? db.collection('departments').doc(String(e.deptId)).get() : Promise.resolve(null),
      e.titleId ? db.collection('jobTitles').doc(String(e.titleId)).get() : Promise.resolve(null),
      e.managerId ? db.collection('employees').doc(String(e.managerId)).get() : Promise.resolve(null),
    ]);

    res.json({
      id: empSnap.id,
      empNo: e.empNo,
      nameEn: e.nameEn,
      nameAr: e.nameAr,
      workEmail: e.workEmail,
      status: e.status,
      deptId: e.deptId || '',
      deptNameEn: deptSnap?.exists ? deptSnap.data()?.nameEn : '',
      deptNameAr: deptSnap?.exists ? deptSnap.data()?.nameAr : '',
      titleId: e.titleId || '',
      titleNameEn: titleSnap?.exists ? titleSnap.data()?.nameEn : '',
      titleNameAr: titleSnap?.exists ? titleSnap.data()?.nameAr : '',
      managerId: e.managerId || '',
      managerNameEn: mgrSnap?.exists ? mgrSnap.data()?.nameEn : '',
    });
  } catch (err) {
    handleServerError(res, err);
  }
});

// Service API: Create draft employee from recruitment hire
app.post('/api/employees/from-candidate', requireModuleSecret, async (req, res) => {
  try {
    const schema = z.object({
      nameEn: z.string().min(1).max(160),
      nameAr: z.string().min(1).max(160).optional(),
      workEmail: z.string().email().max(254),
      phone: z.string().max(40).optional(),
      deptId: z.string().max(128).optional(),
      titleId: z.string().max(128).optional(),
      levelId: z.string().max(128).optional(),
      typeId: z.string().max(128).optional(),
      managerId: z.string().max(128).optional(),
      hireDate: z.string().max(20).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
      return;
    }

    const empNo = await getNextEmpNo();
    const now = new Date().toISOString();
    const empData = {
      empNo,
      nameEn: parsed.data.nameEn,
      nameAr: parsed.data.nameAr || parsed.data.nameEn,
      workEmail: parsed.data.workEmail.toLowerCase(),
      phone: parsed.data.phone || '',
      deptId: parsed.data.deptId || '',
      titleId: parsed.data.titleId || '',
      levelId: parsed.data.levelId || '',
      typeId: parsed.data.typeId || '',
      managerId: parsed.data.managerId || '',
      hireDate: parsed.data.hireDate || now.slice(0, 10),
      status: 'DRAFT',
      createdAt: now,
      updatedAt: now,
    };

    const ref = await db.collection('employees').add(empData);
    const serviceActor = { uid: `module:${req.serviceModuleKey || 'recruitment'}`, email: 'recruitment@service' };
    await writeAuditLog(serviceActor, 'employee.from_candidate', 'employees', ref.id, null, empData);

    // Create onboarding case with best-matched template
    const location = req.body?.location === 'SITE' ? 'SITE' : 'OFFICE';
    const onboardingCase = await createOnboardingCaseInternal({
      db,
      empId: ref.id,
      emp: empData,
      startDate: empData.hireDate,
      projectOrSite: String(req.body?.projectOrSite || (location === 'SITE' ? 'Main Site' : 'Head Office')),
      location,
      createdFrom: 'RECRUITMENT',
      actor: serviceActor,
      writeAuditLog,
    });

    // Create pending New Hire user account linked to employee (user creates password on first login)
    const emailHash = crypto.createHash('sha256').update(empData.workEmail).digest('hex').slice(0, 20);
    const pendingUserId = `pending_${emailHash}`;
    const existingUser = await db.collection('users').where('email', '==', empData.workEmail).limit(1).get();
    if (existingUser.empty) {
      await db.collection('users').doc(pendingUserId).set({
        uid: pendingUserId,
        empId: ref.id,
        email: empData.workEmail,
        displayName: empData.nameEn,
        roleIds: ['new_hire'],
        status: 'ACTIVE',
        mustSetPassword: true,
        claimsVersion: 0,
        createdAt: now,
        updatedAt: now,
      });
    }

    void dispatchWebhooks('employee.created', { id: ref.id, ...empData });
    res.status(201).json({ id: ref.id, ...empData, onboardingCaseId: onboardingCase.id, onboardingCase });
  } catch (err) {
    handleServerError(res, err);
  }
});

// Safe badge fetch proxy (avoids browser CORS issues; fails gracefully)
app.post('/api/badge-fetch', requireAuth, async (req, res) => {
  try {
    const schema = z.object({ url: z.string().url().max(500) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !isSafeWebhookUrl(parsed.data.url)) {
      res.json({ count: 0 });
      return;
    }
    const badgeUrl = `${parsed.data.url.replace(/\/$/, '')}/api/badge`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1800);
    const resp = await fetch(badgeUrl, { signal: controller.signal });
    clearTimeout(timeout);
    if (!resp.ok) {
      res.json({ count: 0 });
      return;
    }
    const json = await resp.json() as { count?: number };
    res.json({ count: Number(json?.count || 0) });
  } catch {
    res.json({ count: 0 });
  }
});

// --- EMPLOYEES API ---
app.get('/api/employees', requireAuth, requireModulePerm('employees', 'view'), async (req, res) => {
  try {
    const snap = await db.collection('employees').orderBy('empNo', 'asc').limit(500).get();
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const scope = req.user!.claims.perms.employees?.scope || 'own';
    const userEmpId = req.user!.claims.empId;
    const userDeptId = req.user!.claims.deptId;

    const filtered = list.filter((e: Record<string, unknown>) => {
      if (scope === 'all') return true;
      if (scope === 'dept') return e.deptId === userDeptId || e.id === userEmpId;
      if (scope === 'team') return e.managerId === userEmpId || e.id === userEmpId;
      return e.id === userEmpId || e.userId === req.user!.uid;
    });

    res.json({ employees: filtered });
  } catch (err) {
    handleServerError(res, err);
  }
});

const employeeBodySchema = z.object({
  nameEn: z.string().min(1).max(160),
  nameAr: z.string().min(1).max(160),
  photo: z.string().max(500).optional().default(''),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', '']).optional().default(''),
  birthDate: z.string().max(20).optional().default(''),
  workEmail: z.string().email().max(254),
  phone: z.string().max(40).optional().default(''),
  deptId: z.string().max(128).optional().default(''),
  titleId: z.string().max(128).optional().default(''),
  levelId: z.string().max(128).optional().default(''),
  typeId: z.string().max(128).optional().default(''),
  managerId: z.string().max(128).optional().default(''),
  hireDate: z.string().max(20).optional().default(''),
  probationEnd: z.string().max(20).optional().default(''),
  status: z.enum(['ACTIVE', 'ON_LEAVE', 'TERMINATED', 'DRAFT']).default('ACTIVE'),
  terminationDate: z.string().max(20).optional().default(''),
  terminationReason: z.string().max(500).optional().default(''),
});

app.post('/api/employees', requireAuth, requireModulePerm('employees', 'create'), async (req, res) => {
  try {
    const parsed = employeeBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
      return;
    }
    const validChain = await validateManagerChain(null, parsed.data.managerId);
    if (!validChain) {
      res.status(400).json({ error: 'MANAGER_CYCLE', message: 'Manager assignment creates a reporting loop.' });
      return;
    }

    const empNo = await getNextEmpNo();
    const now = new Date().toISOString();
    const payload = {
      ...parsed.data,
      workEmail: parsed.data.workEmail.toLowerCase(),
      empNo,
      createdAt: now,
      updatedAt: now,
    };

    const ref = await db.collection('employees').add(payload);
    await writeAuditLog(req.user!, 'employee.created', 'employees', ref.id, null, payload);
    void dispatchWebhooks('employee.created', { id: ref.id, ...payload });
    res.status(201).json({ id: ref.id, ...payload });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.patch('/api/employees/:id', requireAuth, requireModulePerm('employees', 'edit'), async (req, res) => {
  try {
    const empId = String(req.params.id);
    const ref = db.collection('employees').doc(empId);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const before = snap.data()!;
    const parsed = employeeBodySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
      return;
    }
    if (parsed.data.managerId !== undefined) {
      const validChain = await validateManagerChain(empId, parsed.data.managerId);
      if (!validChain) {
        res.status(400).json({ error: 'MANAGER_CYCLE', message: 'Manager assignment creates a reporting loop.' });
        return;
      }
    }

    const updates = {
      ...parsed.data,
      ...(parsed.data.workEmail ? { workEmail: parsed.data.workEmail.toLowerCase() } : {}),
      updatedAt: new Date().toISOString(),
    };
    await ref.set(updates, { merge: true });
    const after = { ...before, ...updates };

    const isTermination = before.status !== 'TERMINATED' && after.status === 'TERMINATED';
    await writeAuditLog(
      req.user!,
      isTermination ? 'employee.terminated' : 'employee.updated',
      'employees',
      empId,
      before,
      after
    );

    if (before.userId && (before.deptId !== after.deptId || before.managerId !== after.managerId)) {
      await rebuildUserClaims(String(before.userId)).catch(() => {});
    }

    let outstandingAssets: string[] = [];
    if (isTermination) {
      outstandingAssets = await cancelOpenCasesForEmployee(
        db,
        empId,
        String(after.terminationReason || 'Employee terminated in HR Main'),
        req.user!,
        writeAuditLog
      );
      await deleteFaceDataForEmployee(db, empId, req.user!, writeAuditLog).catch(() => {});
      await createTerminationEncashment(
        db,
        empId,
        String(after.terminationDate || new Date().toISOString().slice(0, 10)),
        req.user!,
        writeAuditLog
      ).catch(() => {});
      await removeFutureShiftAssignments(
        db,
        empId,
        String(after.terminationDate || new Date().toISOString().slice(0, 10))
      ).catch(() => {});
      await closeOpenHelpRequestsForEmployee(
        db,
        empId,
        String(after.terminationReason || 'Employee terminated in HR Main')
      ).catch(() => {});
      await endBenefitsOnTermination(
        db,
        empId,
        String(after.terminationDate || new Date().toISOString().slice(0, 10))
      ).catch(() => {});
      await openClearanceOnTermination(
        db,
        empId,
        String(after.terminationReason || 'Employee terminated in HR Main'),
        req.user!,
        writeAuditLog
      ).catch(() => {});
    }

    void dispatchWebhooks(isTermination ? 'employee.terminated' : 'employee.updated', {
      id: empId,
      ...after,
    });

    res.json({ id: empId, ...after, ...(isTermination ? { outstandingAssets } : {}) });
  } catch (err) {
    handleServerError(res, err);
  }
});

// Employee Private Data (requires employees.private)
app.get('/api/employees/:id/private', requireAuth, async (req, res) => {
  try {
    if (!hasPerm(req.user!.claims.perms, 'employees', 'private')) {
      res.status(403).json({ error: 'FORBIDDEN', message: 'Requires employees.private permission.' });
      return;
    }
    const empId = String(req.params.id);
    const snap = await db.collection('employeesPrivate').doc(empId).get();
    res.json({ data: snap.exists ? snap.data() : { empId } });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.put('/api/employees/:id/private', requireAuth, requireModulePerm('employees', 'edit'), async (req, res) => {
  try {
    if (!hasPerm(req.user!.claims.perms, 'employees', 'private')) {
      res.status(403).json({ error: 'FORBIDDEN', message: 'Requires employees.private permission.' });
      return;
    }
    const empId = String(req.params.id);
    const schema = z.object({
      nationalId: z.string().max(64).optional().default(''),
      passportNo: z.string().max(64).optional().default(''),
      bankName: z.string().max(160).optional().default(''),
      bankAccount: z.string().max(80).optional().default(''),
      iban: z.string().max(64).optional().default(''),
      address: z.string().max(500).optional().default(''),
      emergencyContactName: z.string().max(160).optional().default(''),
      emergencyContactPhone: z.string().max(40).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD' });
      return;
    }
    const ref = db.collection('employeesPrivate').doc(empId);
    const beforeSnap = await ref.get();
    const after = {
      empId,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    await ref.set(after, { merge: true });
    await writeAuditLog(
      req.user!,
      'employee_private.updated',
      'employeesPrivate',
      empId,
      beforeSnap.exists ? beforeSnap.data()! : null,
      { empId, updatedAt: after.updatedAt } // redact raw PII in audit log
    );
    res.json({ data: after });
  } catch (err) {
    handleServerError(res, err);
  }
});

// Employee Bulk Import (XLSX)
app.post('/api/employees/import', requireAuth, requireModulePerm('employees', 'create'), async (req, res) => {
  try {
    const schema = z.object({
      rows: z.array(employeeBodySchema.partial().extend({
        nameEn: z.string().min(1).max(160),
        workEmail: z.string().email().max(254),
      })).min(1).max(200),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
      return;
    }

    const created: Array<Record<string, unknown>> = [];
    const now = new Date().toISOString();
    for (const row of parsed.data.rows) {
      const empNo = await getNextEmpNo();
      const payload = {
        empNo,
        nameEn: row.nameEn,
        nameAr: row.nameAr || row.nameEn,
        workEmail: row.workEmail.toLowerCase(),
        phone: row.phone || '',
        gender: row.gender || '',
        birthDate: row.birthDate || '',
        deptId: row.deptId || '',
        titleId: row.titleId || '',
        levelId: row.levelId || '',
        typeId: row.typeId || '',
        managerId: '',
        hireDate: row.hireDate || now.slice(0, 10),
        probationEnd: row.probationEnd || '',
        status: row.status || 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      const ref = await db.collection('employees').add(payload);
      created.push({ id: ref.id, ...payload });
    }

    await writeAuditLog(req.user!, 'employee.bulk_import', 'employees', 'batch', null, {
      count: created.length,
    });
    res.status(201).json({ count: created.length, employees: created });
  } catch (err) {
    handleServerError(res, err);
  }
});

// Employee Docs
app.get('/api/employees/:id/docs', requireAuth, requireModulePerm('employees', 'view'), async (req, res) => {
  try {
    const empId = String(req.params.id);
    const snap = await db.collection('employeeDocs').where('empId', '==', empId).get();
    res.json({ docs: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.post('/api/employees/:id/docs', requireAuth, requireModulePerm('employees', 'edit'), async (req, res) => {
  try {
    const empId = String(req.params.id);
    const schema = z.object({
      title: z.string().min(1).max(200),
      category: z.string().min(1).max(64),
      fileUrl: z.string().url().max(1000),
      notes: z.string().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD' });
      return;
    }
    const payload = {
      empId,
      ...parsed.data,
      uploadedBy: req.user!.uid,
      uploadedAt: new Date().toISOString(),
    };
    const ref = await db.collection('employeeDocs').add(payload);
    await writeAuditLog(req.user!, 'employee_doc.created', 'employeeDocs', ref.id, null, payload);
    res.status(201).json({ id: ref.id, ...payload });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.delete('/api/employees/:id/docs/:docId', requireAuth, requireModulePerm('employees', 'edit'), async (req, res) => {
  try {
    const docRef = db.collection('employeeDocs').doc(String(req.params.docId));
    const snap = await docRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const before = snap.data()!;
    await docRef.delete();
    await writeAuditLog(req.user!, 'employee_doc.deleted', 'employeeDocs', docRef.id, before, null);
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err);
  }
});

// --- USERS & ROLES API ---
app.get('/api/users', requireAuth, requireModulePerm('users', 'view'), async (_req, res) => {
  try {
    const snap = await db.collection('users').limit(500).get();
    res.json({ users: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  } catch (err) {
    handleServerError(res, err);
  }
});

const handleInviteUser = async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      email: z.string().email().max(254),
      displayName: z.string().min(1).max(160),
      empId: z.string().max(128).optional().default(''),
      roleIds: z.array(z.string()).min(1).max(10),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const emailHash = crypto.createHash('sha256').update(email).digest('hex').slice(0, 20);
    const uid = `pending_${emailHash}`;
    const now = new Date().toISOString();

    const userPayload = {
      uid,
      email,
      displayName: parsed.data.displayName,
      empId: parsed.data.empId || '',
      roleIds: parsed.data.roleIds,
      status: 'ACTIVE',
      mustSetPassword: true,
      claimsVersion: 0,
      loginHistory: [],
      createdAt: now,
      updatedAt: now,
    };

    await db.collection('users').doc(uid).set(userPayload, { merge: true });
    if (parsed.data.empId) {
      await db.collection('employees').doc(parsed.data.empId).set({ userId: uid }, { merge: true });
    }

    await writeAuditLog(req.user!, 'user.added', 'users', uid, null, {
      email,
      roleIds: parsed.data.roleIds,
      empId: parsed.data.empId,
      mustSetPassword: true,
    });

    res.status(201).json({
      id: uid,
      ...userPayload,
      pendingAuth: true,
    });
  } catch (err) {
    handleServerError(res, err);
  }
};

app.post('/api/users/invite', requireAuth, requireModulePerm('users', 'create'), handleInviteUser);
app.post('/api/hr-users/create', requireAuth, requireModulePerm('users', 'create'), handleInviteUser);

app.post('/api/users/:id/roles', requireAuth, requireModulePerm('users', 'edit'), async (req, res) => {
  try {
    const uid = String(req.params.id);
    const schema = z.object({
      roleIds: z.array(z.string()).max(15),
      empId: z.string().max(128).optional(),
      displayName: z.string().min(1).max(160).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD' });
      return;
    }
    const ref = db.collection('users').doc(uid);
    const beforeSnap = await ref.get();
    if (!beforeSnap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const before = beforeSnap.data()!;
    const updates: Record<string, unknown> = {
      roleIds: parsed.data.roleIds,
      updatedAt: new Date().toISOString(),
    };
    if (parsed.data.displayName !== undefined) {
      updates.displayName = parsed.data.displayName;
    }
    if (parsed.data.empId !== undefined) {
      if (before.empId && before.empId !== parsed.data.empId) {
        await db.collection('employees').doc(String(before.empId)).set({ userId: '' }, { merge: true }).catch(() => {});
      }
      updates.empId = parsed.data.empId;
      if (parsed.data.empId) {
        await db.collection('employees').doc(parsed.data.empId).set({ userId: uid }, { merge: true });
      }
    }
    await ref.set(updates, { merge: true });
    let claims = null;
    if (!uid.startsWith('pending_')) {
      claims = await rebuildUserClaims(uid);
    }
    await writeAuditLog(req.user!, 'user.roles_updated', 'users', uid, { roleIds: before.roleIds, empId: before.empId }, {
      roleIds: parsed.data.roleIds,
      empId: updates.empId ?? before.empId,
      claimsVersion: claims?.claimsVersion ?? before.claimsVersion ?? 0,
    });
    res.json({ ok: true, claims, user: { id: uid, ...before, ...updates } });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.delete('/api/users/:id', requireAuth, requireModulePerm('users', 'edit'), async (req, res) => {
  try {
    const uid = String(req.params.id);
    if (uid === req.user!.uid) {
      res.status(400).json({ error: 'CANNOT_DELETE_SELF', message: 'You cannot remove your own active account.' });
      return;
    }
    const ref = db.collection('users').doc(uid);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const before = snap.data()!;
    if (before.empId) {
      await db.collection('employees').doc(String(before.empId)).set({ userId: '' }, { merge: true }).catch(() => {});
    }
    await ref.delete();
    if (!uid.startsWith('pending_')) {
      await adminAuth.deleteUser(uid).catch((err) => {
        console.warn('adminAuth.deleteUser skipped:', err instanceof Error ? err.message : String(err));
      });
    }
    await writeAuditLog(req.user!, 'user.deleted', 'users', uid, before, null);
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.post('/api/users/:id/suspend', requireAuth, requireModulePerm('users', 'edit'), async (req, res) => {
  try {
    const uid = String(req.params.id);
    const suspend = Boolean(req.body?.suspend);
    const status = suspend ? 'SUSPENDED' : 'ACTIVE';
    await adminAuth.updateUser(uid, { disabled: suspend });
    await db.collection('users').doc(uid).set({ status, updatedAt: new Date().toISOString() }, { merge: true });
    const claims = await rebuildUserClaims(uid);
    if (suspend) {
      await adminAuth.revokeRefreshTokens(uid);
    }
    await writeAuditLog(req.user!, suspend ? 'user.suspended' : 'user.reactivated', 'users', uid, null, { status });
    res.json({ ok: true, status, claims });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.post('/api/users/:id/reset-password', requireAuth, requireModulePerm('users', 'edit'), async (req, res) => {
  try {
    const uid = String(req.params.id);
    const userRecord = await adminAuth.getUser(uid);
    if (!userRecord.email) {
      res.status(400).json({ error: 'NO_EMAIL' });
      return;
    }
    const resetLink = await adminAuth.generatePasswordResetLink(userRecord.email);
    await writeAuditLog(req.user!, 'user.password_reset', 'users', uid, null, { email: userRecord.email });
    res.json({ ok: true, resetLink });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.post('/api/users/:id/revoke', requireAuth, requireModulePerm('users', 'edit'), async (req, res) => {
  try {
    const uid = String(req.params.id);
    await adminAuth.revokeRefreshTokens(uid);
    await writeAuditLog(req.user!, 'user.sessions_revoked', 'users', uid, null, { uid });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err);
  }
});

// Roles CRUD
app.get('/api/roles', requireAuth, async (req, res) => {
  try {
    if (!hasPerm(req.user!.claims.perms, 'users', 'view') && !hasPerm(req.user!.claims.perms, 'employees', 'view')) {
      res.status(403).json({ error: 'FORBIDDEN' });
      return;
    }
    const snap = await db.collection('roles').get();
    res.json({ roles: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.post('/api/roles', requireAuth, requireModulePerm('users', 'create'), async (req, res) => {
  try {
    const schema = z.object({
      id: z.string().regex(/^[a-z0-9_-]+$/).max(64).optional(),
      nameEn: z.string().min(1).max(100),
      nameAr: z.string().min(1).max(100),
      description: z.string().max(300).optional().default(''),
      permissions: z.record(z.string(), z.any()),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD' });
      return;
    }
    const docId =
      parsed.data.id ||
      parsed.data.nameEn.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const payload = {
      nameEn: parsed.data.nameEn,
      nameAr: parsed.data.nameAr,
      description: parsed.data.description,
      isSystem: false,
      permissions: parsed.data.permissions,
      updatedAt: new Date().toISOString(),
    };
    await db.collection('roles').doc(docId).set(payload);
    await writeAuditLog(req.user!, 'role.created', 'roles', docId, null, payload);
    res.status(201).json({ id: docId, ...payload });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.patch('/api/roles/:id', requireAuth, requireModulePerm('users', 'edit'), async (req, res) => {
  try {
    const roleId = String(req.params.id);
    const ref = db.collection('roles').doc(roleId);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const before = snap.data()!;
    const schema = z.object({
      nameEn: z.string().min(1).max(100).optional(),
      nameAr: z.string().min(1).max(100).optional(),
      description: z.string().max(300).optional(),
      permissions: z.record(z.string(), z.any()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD' });
      return;
    }
    const updates = { ...parsed.data, updatedAt: new Date().toISOString() };
    await ref.set(updates, { merge: true });

    // Rebuild claims for every user assigned to this role
    const usersSnap = await db.collection('users').where('roleIds', 'array-contains', roleId).get();
    await Promise.allSettled(usersSnap.docs.map((u) => rebuildUserClaims(u.id)));

    await writeAuditLog(req.user!, 'role.updated', 'roles', roleId, before, { ...before, ...updates });
    res.json({ id: roleId, ...before, ...updates, affectedUsers: usersSnap.size });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.delete('/api/roles/:id', requireAuth, requireModulePerm('users', 'edit'), async (req, res) => {
  try {
    const roleId = String(req.params.id);
    const ref = db.collection('roles').doc(roleId);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    if (snap.data()?.isSystem) {
      res.status(400).json({ error: 'SYSTEM_ROLE', message: 'System roles cannot be deleted.' });
      return;
    }
    const usersSnap = await db.collection('users').where('roleIds', 'array-contains', roleId).limit(1).get();
    if (!usersSnap.empty) {
      res.status(409).json({ error: 'IN_USE', message: 'Role is assigned to one or more users.' });
      return;
    }
    await ref.delete();
    await writeAuditLog(req.user!, 'role.deleted', 'roles', roleId, snap.data()!, null);
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err);
  }
});

// --- ORGANISATION DATA API ---
const ALLOWED_ORG = new Set(['departments', 'jobTitles', 'jobLevels', 'jobTypes']);

app.get('/api/org', requireAuth, async (_req, res) => {
  try {
    const [dSnap, tSnap, lSnap, jtSnap] = await Promise.all([
      db.collection('departments').get(),
      db.collection('jobTitles').get(),
      db.collection('jobLevels').orderBy('rank', 'asc').get(),
      db.collection('jobTypes').get(),
    ]);
    res.json({
      departments: dSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      jobTitles: tSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      jobLevels: lSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      jobTypes: jtSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.post('/api/org/:collection', requireAuth, requireModulePerm('org', 'create'), async (req, res) => {
  try {
    const col = String(req.params.collection);
    if (!ALLOWED_ORG.has(col)) {
      res.status(400).json({ error: 'INVALID_COLLECTION' });
      return;
    }
    const data = { ...req.body, active: req.body?.active !== false };
    const ref = await db.collection(col).add(data);
    await writeAuditLog(req.user!, `org.${col}.created`, col, ref.id, null, data);
    res.status(201).json({ id: ref.id, ...data });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.patch('/api/org/:collection/:id', requireAuth, requireModulePerm('org', 'edit'), async (req, res) => {
  try {
    const col = String(req.params.collection);
    const id = String(req.params.id);
    if (!ALLOWED_ORG.has(col)) {
      res.status(400).json({ error: 'INVALID_COLLECTION' });
      return;
    }
    const ref = db.collection(col).doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const before = snap.data()!;
    const after = { ...before, ...req.body };
    await ref.set(req.body, { merge: true });
    await writeAuditLog(req.user!, `org.${col}.updated`, col, id, before, after);
    res.json({ id, ...after });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.delete('/api/org/:collection/:id', requireAuth, requireModulePerm('org', 'edit'), async (req, res) => {
  try {
    const col = String(req.params.collection);
    const id = String(req.params.id);
    if (!ALLOWED_ORG.has(col)) {
      res.status(400).json({ error: 'INVALID_COLLECTION' });
      return;
    }

    // Block deletion when referenced
    const refFieldMap: Record<string, string> = {
      departments: 'deptId',
      jobTitles: 'titleId',
      jobLevels: 'levelId',
      jobTypes: 'typeId',
    };
    const empCheck = await db.collection('employees').where(refFieldMap[col], '==', id).limit(1).get();
    if (!empCheck.empty) {
      res.status(409).json({
        error: 'IN_USE',
        message: 'This record is currently assigned to employees. Deactivate it instead.',
      });
      return;
    }
    if (col === 'departments') {
      const childDept = await db.collection('departments').where('parentId', '==', id).limit(1).get();
      if (!childDept.empty) {
        res.status(409).json({
          error: 'IN_USE',
          message: 'Department has child departments. Deactivate it instead.',
        });
        return;
      }
    }

    const ref = db.collection(col).doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    await ref.delete();
    await writeAuditLog(req.user!, `org.${col}.deleted`, col, id, snap.data()!, null);
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err);
  }
});

// --- WEBHOOKS API ---
app.get('/api/webhooks', requireAuth, requireModulePerm('users', 'view'), async (_req, res) => {
  try {
    const snap = await db.collection('webhooks').get();
    res.json({ webhooks: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.post('/api/webhooks', requireAuth, requireModulePerm('users', 'edit'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(120),
      url: z.string().url().max(500),
      events: z.array(z.enum(['employee.created', 'employee.updated', 'employee.terminated'])).min(1),
      active: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_PAYLOAD' });
      return;
    }
    if (!isSafeWebhookUrl(parsed.data.url)) {
      res.status(400).json({ error: 'UNSAFE_URL', message: 'Webhook URL must be a public HTTP/HTTPS endpoint.' });
      return;
    }
    const payload = { ...parsed.data, createdAt: new Date().toISOString() };
    const ref = await db.collection('webhooks').add(payload);
    await writeAuditLog(req.user!, 'webhook.created', 'webhooks', ref.id, null, payload);
    res.status(201).json({ id: ref.id, ...payload });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.patch('/api/webhooks/:id', requireAuth, requireModulePerm('users', 'edit'), async (req, res) => {
  try {
    const id = String(req.params.id);
    const ref = db.collection('webhooks').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    if (req.body?.url && !isSafeWebhookUrl(String(req.body.url))) {
      res.status(400).json({ error: 'UNSAFE_URL' });
      return;
    }
    const before = snap.data()!;
    await ref.set(req.body, { merge: true });
    await writeAuditLog(req.user!, 'webhook.updated', 'webhooks', id, before, { ...before, ...req.body });
    res.json({ id, ...before, ...req.body });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.delete('/api/webhooks/:id', requireAuth, requireModulePerm('users', 'edit'), async (req, res) => {
  try {
    const id = String(req.params.id);
    const ref = db.collection('webhooks').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    await ref.delete();
    await writeAuditLog(req.user!, 'webhook.deleted', 'webhooks', id, snap.data()!, null);
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.post('/api/webhooks/:id/test', requireAuth, requireModulePerm('users', 'edit'), async (req, res) => {
  try {
    await dispatchWebhooks('employee.updated', { test: true, triggeredBy: req.user!.email });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err);
  }
});

// --- AUDIT LOGS API ---
app.get('/api/audit-logs', requireAuth, requireModulePerm('users', 'view'), async (_req, res) => {
  try {
    const snap = await db.collection('auditLogs').orderBy('timestamp', 'desc').limit(100).get();
    res.json({ logs: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  } catch (err) {
    handleServerError(res, err);
  }
});

// Mount Onboarding Module routes
registerOnboardingRoutes(app, {
  db,
  requireAuth,
  requireModulePerm,
  requireModuleSecret,
  hasPerm,
  writeAuditLog,
  handleServerError,
  dispatchWebhooks,
});

// Mount Attendance Module routes
registerAttendanceRoutes(app, {
  db,
  requireAuth,
  requireModulePerm,
  hasPerm,
  writeAuditLog,
  handleServerError,
});

// Mount Time Off (Leave) Module routes
registerLeaveRoutes(app, {
  db,
  requireAuth,
  requireModulePerm,
  hasPerm,
  writeAuditLog,
  handleServerError,
});

// Mount Shifts & Rosters Module routes
registerShiftsRoutes(app, {
  db,
  requireAuth,
  requireModulePerm,
  hasPerm,
  writeAuditLog,
  handleServerError,
});

// Mount HR Helpdesk Module routes
registerHelpdeskRoutes(app, {
  db,
  requireAuth,
  requireModulePerm,
  hasPerm,
  writeAuditLog,
  handleServerError,
});

// Mount Compensation & Benefits Module routes
registerBenefitsRoutes(app, {
  db,
  requireAuth,
  requireModulePerm,
  hasPerm,
  writeAuditLog,
  handleServerError,
});

// Mount Assets & Custody Module routes
registerAssetsRoutes(app, {
  db,
  requireAuth,
  requireModulePerm,
  hasPerm,
  writeAuditLog,
  handleServerError,
});

// --- GLOBAL APPLICATION SETTINGS API ---
const DEFAULT_GLOBAL_SETTINGS = {
  appNameEn: 'HR Main',
  appNameAr: 'المنظومة الرئيسية للموارد البشرية',
  logoUrl: '',
  colorScheme: 'teal',
  brandColor: '#0F766E',
  brandHover: '#0D9488',
  brandSoft: '#CCFBF1',
  brandInk: '#115E59',
  defaultCameraId: '',
  defaultCameraFacing: 'environment',
  defaultCameraLabel: '',
  locationEnabled: true,
  defaultLocationName: '',
  defaultLat: null as number | null,
  defaultLng: null as number | null,
  defaultRadiusMeters: 250,
  devices: [] as Array<Record<string, unknown>>,
  disabledModules: [] as string[],
};

app.get('/api/settings', requireAuth, async (_req, res) => {
  try {
    const snap = await db.collection('appSettings').doc('global').get();
    res.json({ settings: { ...DEFAULT_GLOBAL_SETTINGS, ...(snap.exists ? snap.data() : {}) } });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.put('/api/settings', requireAuth, async (req, res) => {
  try {
    const isAdmin =
      req.user!.claims.roleIds.includes('super_admin') ||
      hasPerm(req.user!.claims.perms, 'users', 'edit');
    if (!isAdmin) {
      res.status(403).json({ error: 'FORBIDDEN', message: 'Admin permission required to update global settings.' });
      return;
    }
    const ref = db.collection('appSettings').doc('global');
    const beforeSnap = await ref.get();
    const before = beforeSnap.exists ? beforeSnap.data()! : DEFAULT_GLOBAL_SETTINGS;
    const body = req.body || {};
    const next = {
      ...DEFAULT_GLOBAL_SETTINGS,
      ...before,
      ...(body.appNameEn !== undefined ? { appNameEn: String(body.appNameEn).slice(0, 80) } : {}),
      ...(body.appNameAr !== undefined ? { appNameAr: String(body.appNameAr).slice(0, 80) } : {}),
      ...(body.logoUrl !== undefined ? { logoUrl: String(body.logoUrl).slice(0, 200000) } : {}),
      ...(body.colorScheme !== undefined ? { colorScheme: String(body.colorScheme).slice(0, 32) } : {}),
      ...(body.brandColor !== undefined ? { brandColor: String(body.brandColor).slice(0, 16) } : {}),
      ...(body.brandHover !== undefined ? { brandHover: String(body.brandHover).slice(0, 16) } : {}),
      ...(body.brandSoft !== undefined ? { brandSoft: String(body.brandSoft).slice(0, 16) } : {}),
      ...(body.brandInk !== undefined ? { brandInk: String(body.brandInk).slice(0, 16) } : {}),
      ...(body.defaultCameraId !== undefined ? { defaultCameraId: String(body.defaultCameraId).slice(0, 200) } : {}),
      ...(body.defaultCameraFacing !== undefined ? { defaultCameraFacing: body.defaultCameraFacing === 'user' ? 'user' : 'environment' } : {}),
      ...(body.defaultCameraLabel !== undefined ? { defaultCameraLabel: String(body.defaultCameraLabel).slice(0, 120) } : {}),
      ...(body.locationEnabled !== undefined ? { locationEnabled: Boolean(body.locationEnabled) } : {}),
      ...(body.defaultLocationName !== undefined ? { defaultLocationName: String(body.defaultLocationName).slice(0, 160) } : {}),
      ...(body.defaultLat !== undefined ? { defaultLat: body.defaultLat === null || body.defaultLat === '' ? null : Number(body.defaultLat) } : {}),
      ...(body.defaultLng !== undefined ? { defaultLng: body.defaultLng === null || body.defaultLng === '' ? null : Number(body.defaultLng) } : {}),
      ...(body.defaultRadiusMeters !== undefined ? { defaultRadiusMeters: Math.max(10, Number(body.defaultRadiusMeters || 250)) } : {}),
      ...(Array.isArray(body.devices) ? { devices: body.devices.slice(0, 50) } : {}),
      ...(Array.isArray(body.disabledModules) ? { disabledModules: body.disabledModules.map((x: unknown) => String(x)).slice(0, 40) } : {}),
      updatedAt: new Date().toISOString(),
      updatedBy: req.user!.email,
    };
    await ref.set(next, { merge: true });
    await writeAuditLog(req.user!, 'settings.updated', 'appSettings', 'global', before, {
      appNameEn: next.appNameEn,
      colorScheme: next.colorScheme,
      disabledModules: next.disabledModules,
      deviceCount: Array.isArray(next.devices) ? next.devices.length : 0,
    });
    res.json({ ok: true, settings: next });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.get('/api/settings/access', requireAuth, async (req, res) => {
  try {
    const isAdmin =
      req.user!.claims.roleIds.includes('super_admin') ||
      hasPerm(req.user!.claims.perms, 'users', 'view');
    if (!isAdmin) {
      res.status(403).json({ error: 'FORBIDDEN' });
      return;
    }
    const [modSnap, roleSnap, userSnap] = await Promise.all([
      db.collection('moduleRegistry').orderBy('order', 'asc').get(),
      db.collection('roles').get(),
      db.collection('users').limit(200).get(),
    ]);
    res.json({
      modules: modSnap.docs.map((d) => ({ key: d.id, ...d.data() })),
      roles: roleSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      users: userSnap.docs.map((d) => {
        const u = d.data();
        return { id: d.id, email: u.email, displayName: u.displayName, roleIds: u.roleIds || [], status: u.status || 'ACTIVE' };
      }),
    });
  } catch (err) {
    handleServerError(res, err);
  }
});

app.post('/api/settings/roles/:roleId/module', requireAuth, async (req, res) => {
  try {
    const isAdmin =
      req.user!.claims.roleIds.includes('super_admin') ||
      hasPerm(req.user!.claims.perms, 'users', 'edit');
    if (!isAdmin) {
      res.status(403).json({ error: 'FORBIDDEN' });
      return;
    }
    const roleId = String(req.params.roleId);
    const moduleKey = String(req.body?.moduleKey || '');
    const enabled = Boolean(req.body?.enabled);
    if (!moduleKey) {
      res.status(400).json({ error: 'INVALID_PAYLOAD' });
      return;
    }
    const ref = db.collection('roles').doc(roleId);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const before = snap.data()!;
    const perms = { ...(before.permissions || {}) };
    const existing = perms[moduleKey] || { view: false, create: false, edit: false, approve: false, export: false, scope: 'own' };
    perms[moduleKey] = { ...existing, view: enabled };
    await ref.set({ permissions: perms, updatedAt: new Date().toISOString() }, { merge: true });

    const usersSnap = await db.collection('users').where('roleIds', 'array-contains', roleId).get();
    await Promise.allSettled(usersSnap.docs.map((u) => rebuildUserClaims(u.id)));
    await writeAuditLog(req.user!, 'settings.role_module_toggled', 'roles', roleId, { moduleKey, enabled: Boolean(before.permissions?.[moduleKey]?.view) }, { moduleKey, enabled });
    res.json({ ok: true, roleId, moduleKey, enabled, affectedUsers: usersSnap.size });
  } catch (err) {
    handleServerError(res, err);
  }
});

// Global Vite / Static mount
async function start() {
  const PORT = Number(process.env.PORT || 3000);
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HR Main server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start HR Main server:', err);
  process.exit(1);
});
