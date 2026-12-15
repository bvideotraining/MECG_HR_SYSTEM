import type { Express, Request, RequestHandler, Response } from 'express';
import type { Firestore } from 'firebase-admin/firestore';

type AnyDoc = Record<string, any>;

export interface AssetsRouteDeps {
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

const DEFAULT_ASSET_SETTINGS = {
  tagFormat: 'AST-{CAT}-{SEQ}',
  companyNameEn: 'Al-Binaa Construction Group',
  companyNameAr: 'مجموعة البناء للإنشاءات',
  conditions: ['NEW', 'GOOD', 'FAIR', 'DAMAGED', 'NEEDS_REPAIR'],
  depreciationMethod: 'STRAIGHT_LINE',
  defaultUsefulLifeMonths: 48,
  financeApprovalThreshold: 15000, // EGP
  calibrationMode: 'WARN', // WARN or BLOCK
  lostBadgeFee: 150, // EGP placeholder
  chargeConsentRequired: true,
  maxDeductionPct: 25, // Placeholder — HR must verify against local labor law
  ppeCycleDays: 180,
  retentionDays: 365,
  clearanceChecklist: [
    { key: 'items', labelEn: 'All assigned tools, IT & devices returned', labelAr: 'إرجاع جميع الأدوات والأجهزة والعهد' },
    { key: 'keys', labelEn: 'Site, camp & office keys returned', labelAr: 'إرجاع مفاتيح الموقع والسكن والمكتب' },
    { key: 'badge', labelEn: 'ID badge deactivated & collected', labelAr: 'إيقاف واستلام بطاقة التعريف' },
    { key: 'accounts', labelEn: 'System accounts & email revoked (IT hook)', labelAr: 'إيقاف حسابات الأنظمة والبريد الإلكتروني' },
  ],
};

const DEFAULT_ASSET_CATEGORIES = [
  {
    id: 'cat_laptop',
    code: 'LAP',
    nameEn: 'Laptops & IT',
    nameAr: 'أجهزة لابتوب وتقنية معلومات',
    kind: 'LAPTOP',
    usefulLifeMonths: 36,
    customFields: [
      { key: 'specs', labelEn: 'CPU / RAM / SSD', labelAr: 'المواصفات' },
      { key: 'accessories', labelEn: 'Accessories (Charger, Bag)', labelAr: 'الملحقات' },
      { key: 'encrypted', labelEn: 'Disk Encrypted', labelAr: 'تشفير القرص' },
      { key: 'accountChecklist', labelEn: 'MDM / Account Ready', labelAr: 'حسابات العمل جاهزة' },
    ],
    active: true,
  },
  {
    id: 'cat_phone',
    code: 'PHN',
    nameEn: 'Phones & SIMs',
    nameAr: 'هواتف وشرائح اتصال',
    kind: 'PHONE',
    usefulLifeMonths: 24,
    customFields: [
      { key: 'simNumber', labelEn: 'SIM / Phone Number', labelAr: 'رقم الشريحة' },
      { key: 'planName', labelEn: 'Carrier Plan', labelAr: 'الباقة' },
      { key: 'monthlyLimit', labelEn: 'Monthly Limit (EGP)', labelAr: 'الحد الشهري' },
    ],
    active: true,
  },
  {
    id: 'cat_badge',
    code: 'BDG',
    nameEn: 'ID Cards & Badges',
    nameAr: 'بطاقات التعريف والشارات',
    kind: 'BADGE',
    usefulLifeMonths: 60,
    customFields: [
      { key: 'accessZones', labelEn: 'Access Zones', labelAr: 'مناطق الدخول' },
    ],
    active: true,
  },
  {
    id: 'cat_tool',
    code: 'TOL',
    nameEn: 'Tools & Instruments',
    nameAr: 'أدوات وأجهزة قياس',
    kind: 'TOOL',
    usefulLifeMonths: 48,
    customFields: [
      { key: 'calibrationCert', labelEn: 'Calibration Cert No.', labelAr: 'رقم شهادة المعايرة' },
      { key: 'voltage', labelEn: 'Power / Spec', labelAr: 'القدرة / المواصفة' },
    ],
    active: true,
  },
  {
    id: 'cat_key',
    code: 'KEY',
    nameEn: 'Keys',
    nameAr: 'مفاتيح',
    kind: 'KEY',
    usefulLifeMonths: 60,
    customFields: [
      { key: 'doorRef', labelEn: 'Room / Gate', labelAr: 'البوابة / الغرفة' },
    ],
    active: true,
  },
  {
    id: 'cat_ppe',
    code: 'PPE',
    nameEn: 'PPE & Uniforms',
    nameAr: 'مهمات السلامة والزي الموحد',
    kind: 'PPE',
    usefulLifeMonths: 6,
    customFields: [
      { key: 'size', labelEn: 'Size', labelAr: 'المقاس' },
      { key: 'replacementCycleDays', labelEn: 'Replacement Cycle (days)', labelAr: 'دورة الاستبدال (يوم)' },
    ],
    active: true,
  },
  {
    id: 'cat_vehicle',
    code: 'VEH',
    nameEn: 'Vehicles & Fuel Cards',
    nameAr: 'سيارات الشركة وبطاقات الوقود',
    kind: 'VEHICLE',
    usefulLifeMonths: 60,
    customFields: [
      { key: 'plateNo', labelEn: 'Plate No.', labelAr: 'رقم اللوحة' },
      { key: 'licenceExpiry', labelEn: 'Licence Expiry', labelAr: 'انتهاء الرخصة' },
      { key: 'insuranceExpiry', labelEn: 'Insurance Expiry', labelAr: 'انتهاء التأمين' },
      { key: 'fuelCardNo', labelEn: 'Fuel Card No.', labelAr: 'رقم بطاقة الوقود' },
      { key: 'odometerKm', labelEn: 'Odometer (km)', labelAr: 'عداد المسافة' },
    ],
    active: true,
  },
];

const DEFAULT_ASSET_LOCATIONS = [
  { id: 'loc_hq', code: 'HQ-WH', nameEn: 'HQ Central Warehouse', nameAr: 'المخزن الرئيسي - المقر', type: 'WAREHOUSE', parentId: '', siteId: 'site_hq', active: true },
  { id: 'loc_nac_b', code: 'NAC-B-STR', nameEn: 'New Capital Lot B — Site Store', nameAr: 'مخزن موقع برج العاصمة - قطاع B', type: 'SITE_STORE', parentId: 'loc_hq', siteId: 'site_capital_b', active: true },
  { id: 'loc_nac_crib', code: 'NAC-B-CRIB', nameEn: 'Lot B Tool Crib', nameAr: 'كشك الأدوات - قطاع B', type: 'TOOL_CRIB', parentId: 'loc_nac_b', siteId: 'site_capital_b', active: true },
];

const DEFAULT_ASSET_VENDORS = [
  { id: 'vnd_it', nameEn: 'Delta Tech Systems', nameAr: 'دلتا تك للأنظمة', category: 'IT', phone: '+20 2 2400 1122', email: 'sales@deltatech.example', active: true },
  { id: 'vnd_tools', nameEn: 'Nile Hardware & Survey', nameAr: 'النيل للعدد وأجهزة المساحة', category: 'TOOLS', phone: '+20 2 2670 3344', email: 'support@niletools.example', active: true },
  { id: 'vnd_safety', nameEn: 'SafeSite PPE Supply', nameAr: 'سيف سايت لمهمات السلامة', category: 'PPE', phone: '+20 100 555 8899', email: 'orders@safesite.example', active: true },
];

function getAssetFlags(req: Request, hasPerm: AssetsRouteDeps['hasPerm']) {
  const perms = req.user?.claims?.perms || {};
  const roleIds = req.user?.claims?.roleIds || [];
  const empId = String(req.user?.claims?.empId || '');
  const isSuper = roleIds.includes('super_admin');
  const isHr = isSuper || roleIds.includes('hr_manager');
  const isFinance = isSuper || roleIds.includes('finance_approver');
  const isAuditor = roleIds.includes('auditor');
  const ap = perms.assets || { view: false, create: false, edit: false, approve: false, export: false, scope: 'own' };
  const canView = isSuper || hasPerm(perms, 'assets', 'view');
  const canCreate = isSuper || Boolean(ap.create);
  const canEdit = isSuper || Boolean(ap.edit);
  const canApprove = isSuper || Boolean(ap.approve);
  const canExport = isSuper || Boolean(ap.export);
  const canValue = isSuper || isHr || isFinance || isAuditor || Boolean(ap.value);
  const canCharge = isSuper || isHr || isFinance || Boolean(ap.charge);
  const scope: string = isSuper ? 'all' : ap.scope || 'own';
  return { empId, roleIds, isSuper, isHr, isFinance, isAuditor, canView, canCreate, canEdit, canApprove, canExport, canValue, canCharge, scope };
}

function maskItemCost(item: AnyDoc, canValue: boolean): AnyDoc {
  if (canValue) return item;
  const { cost: _c, ...rest } = item;
  return { ...rest, costMasked: true };
}

async function emitAssetEvent(
  db: Firestore,
  event: string,
  payload: Record<string, unknown>,
  dispatchWebhook?: AssetsRouteDeps['dispatchWebhook']
) {
  const now = new Date().toISOString();
  await db.collection('assetEvents').add({ event, payload, createdAt: now }).catch(() => {});
  if (dispatchWebhook) {
    await dispatchWebhook(event, payload).catch(() => {});
  }
}

async function nextAssetTag(db: Firestore, catCode: string): Promise<string> {
  const counterRef = db.collection('counters').doc('assetTag');
  const seq = await db.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const cur = snap.exists ? Number(snap.data()?.value || 0) : 0;
    const next = cur + 1;
    tx.set(counterRef, { value: next, prefix: 'AST-' }, { merge: true });
    return next;
  });
  return `AST-${(catCode || 'GEN').toUpperCase()}-${String(seq).padStart(4, '0')}`;
}

async function nextRefCounter(db: Firestore, key: string, prefix: string): Promise<string> {
  const ref = db.collection('counters').doc(key);
  const seq = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const cur = snap.exists ? Number(snap.data()?.value || 0) : 0;
    const next = cur + 1;
    tx.set(ref, { value: next, prefix }, { merge: true });
    return next;
  });
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${String(seq).padStart(5, '0')}`;
}

// Exported internal hook: getCustody(empId)
export async function getCustodyForEmployee(db: Firestore, empId: string) {
  const [custodySnap, badgesSnap, clearSnap] = await Promise.all([
    db.collection('assetCustody').where('holderId', '==', empId).get(),
    db.collection('assetBadges').where('holderId', '==', empId).get(),
    db.collection('assetClearances').where('empId', '==', empId).get(),
  ]);
  const custody = custodySnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const active = custody.filter((c: AnyDoc) => c.status === 'ACTIVE');
  const badges = badgesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const clearances = clearSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const hasOpenClearance = clearances.some((c: AnyDoc) => c.status !== 'CLEARED');
  return { empId, activeCount: active.length, active, history: custody, badges, hasOpenClearance, clearances };
}

// Exported internal hook: auto-open clearance & suspend badges on employee termination
export async function openClearanceOnTermination(
  db: Firestore,
  empId: string,
  reason: string,
  actor: { uid: string; email: string },
  writeAuditLog: AssetsRouteDeps['writeAuditLog']
) {
  const now = new Date().toISOString();
  const existing = await db
    .collection('assetClearances')
    .where('empId', '==', empId)
    .get();
  const openOne = existing.docs.find((d) => d.data().status !== 'CLEARED');
  if (!openOne) {
    const empSnap = await db.collection('employees').doc(empId).get();
    const emp = empSnap.exists ? empSnap.data()! : {};
    const custSnap = await db.collection('assetCustody').where('holderId', '==', empId).where('status', '==', 'ACTIVE').get();
    const refNo = await nextRefCounter(db, 'assetClearance', 'CLR');
    const doc = {
      refNo,
      empId,
      empNameEn: emp.nameEn || empId,
      empNameAr: emp.nameAr || empId,
      trigger: 'TERMINATION',
      reason: reason || 'Employee terminated in HR Main',
      status: 'OPENED',
      pendingItemCount: custSnap.size,
      checklist: {
        items: custSnap.size === 0,
        keys: false,
        badge: false,
        accounts: false,
      },
      createdAt: now,
      updatedAt: now,
    };
    const ref = await db.collection('assetClearances').add(doc);
    await writeAuditLog(actor, 'asset.clearance_auto_opened', 'assetClearances', ref.id, null, doc);
  }
  // Auto-suspend any active badges for this employee
  const badgeSnap = await db.collection('assetBadges').where('holderId', '==', empId).get();
  for (const b of badgeSnap.docs) {
    if (['ACTIVE', 'PRINTED', 'REQUESTED'].includes(String(b.data().status))) {
      await b.ref.set({ status: 'SUSPENDED', suspendedReason: 'TERMINATION', updatedAt: now }, { merge: true });
      await writeAuditLog(actor, 'asset.badge_auto_suspended', 'assetBadges', b.id, b.data(), { status: 'SUSPENDED' });
    }
  }
}

// Exported internal hook: Onboarding & Helpdesk create assetRequests here
export async function createAssetRequestFromExternal(
  db: Firestore,
  payload: {
    source: 'ONBOARDING' | 'HELPDESK';
    sourceRefId: string;
    requesterEmpId: string;
    requesterNameEn?: string;
    requesterNameAr?: string;
    categoryId: string;
    itemName: string;
    size?: string;
    notes?: string;
    siteId?: string;
    estimatedCost?: number;
  }
) {
  const now = new Date().toISOString();
  const refNo = await nextRefCounter(db, 'assetRequest', 'ARQ');
  const reqDoc = {
    refNo,
    source: payload.source,
    sourceRefId: payload.sourceRefId,
    requesterEmpId: payload.requesterEmpId,
    requesterNameEn: payload.requesterNameEn || payload.requesterEmpId,
    requesterNameAr: payload.requesterNameAr || payload.requesterEmpId,
    categoryId: payload.categoryId,
    itemName: payload.itemName,
    size: payload.size || '',
    notes: payload.notes || '',
    siteId: payload.siteId || 'site_hq',
    estimatedCost: Number(payload.estimatedCost || 0),
    status: 'FULFILMENT',
    purchaseRequired: false,
    history: [{ step: 'FULFILMENT', by: payload.source.toLowerCase(), at: now, note: `Auto-created from ${payload.source}` }],
    createdAt: now,
    updatedAt: now,
  };
  const ref = await db.collection('assetRequests').add(reqDoc);
  return { id: ref.id, ...reqDoc };
}

export async function seedAssetsInternal(db: Firestore, actor: { uid: string; email: string }) {
  const now = new Date().toISOString();
  const batch = db.batch();
  batch.set(db.collection('assetSettings').doc('default'), { ...DEFAULT_ASSET_SETTINGS, updatedAt: now }, { merge: true });
  for (const c of DEFAULT_ASSET_CATEGORIES) {
    batch.set(db.collection('assetCategories').doc(c.id), c, { merge: true });
  }
  for (const l of DEFAULT_ASSET_LOCATIONS) {
    batch.set(db.collection('assetLocations').doc(l.id), l, { merge: true });
  }
  for (const v of DEFAULT_ASSET_VENDORS) {
    batch.set(db.collection('assetVendors').doc(v.id), v, { merge: true });
  }
  await batch.commit();

  // Only seed sample operational records if assetItems is empty
  const check = await db.collection('assetItems').limit(1).get();
  if (!check.empty) return { seeded: false, message: 'Settings/categories ensured; items already exist.' };

  const in30 = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  const past5 = new Date(Date.now() - 5 * 86400_000).toISOString().slice(0, 10);
  const in120 = new Date(Date.now() + 120 * 86400_000).toISOString().slice(0, 10);

  const sampleItems = [
    {
      id: 'item_lap_01',
      assetTag: 'AST-LAP-0001',
      categoryId: 'cat_laptop',
      name: 'Dell Latitude 5540',
      brand: 'Dell',
      model: 'Latitude 5540',
      serial: 'DL-5540-EG001',
      imei: '',
      cost: 42000,
      purchaseDate: '2025-03-10',
      warrantyEnd: in120,
      vendorId: 'vnd_it',
      status: 'IN_STOCK',
      condition: 'GOOD',
      locationId: 'loc_hq',
      holder: null,
      customFields: { specs: 'i7-1365U / 16GB / 512GB', accessories: 'Charger + Bag', encrypted: 'Yes', accountChecklist: 'MDM Enrolled' },
      photos: [],
      calibrationDue: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'item_phn_01',
      assetTag: 'AST-PHN-0001',
      categoryId: 'cat_phone',
      name: 'Samsung Galaxy A55 + SIM',
      brand: 'Samsung',
      model: 'A55 5G',
      serial: 'SM-A55-9001',
      imei: '356789101112131',
      cost: 16500,
      purchaseDate: '2025-05-01',
      warrantyEnd: in30,
      vendorId: 'vnd_it',
      status: 'IN_STOCK',
      condition: 'GOOD',
      locationId: 'loc_hq',
      holder: null,
      customFields: { simNumber: '+20 100 223 4455', planName: 'Business 250', monthlyLimit: '500' },
      photos: [],
      calibrationDue: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'item_tol_01',
      assetTag: 'AST-TOL-0001',
      categoryId: 'cat_tool',
      name: 'Leica Total Station TS07',
      brand: 'Leica',
      model: 'TS07',
      serial: 'LC-TS07-8812',
      imei: '',
      cost: 185000,
      purchaseDate: '2024-09-15',
      warrantyEnd: in120,
      vendorId: 'vnd_tools',
      status: 'IN_STOCK',
      condition: 'GOOD',
      locationId: 'loc_nac_crib',
      holder: null,
      customFields: { calibrationCert: 'CAL-2025-441', voltage: 'Battery Li-Ion' },
      photos: [],
      calibrationDue: past5, // overdue calibration sample
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'item_tol_02',
      assetTag: 'AST-TOL-0002',
      categoryId: 'cat_tool',
      name: 'Hilti Rotary Hammer TE 70',
      brand: 'Hilti',
      model: 'TE 70-ATC',
      serial: 'HL-TE70-3321',
      imei: '',
      cost: 34000,
      purchaseDate: '2025-01-20',
      warrantyEnd: in120,
      vendorId: 'vnd_tools',
      status: 'IN_STOCK',
      condition: 'GOOD',
      locationId: 'loc_nac_crib',
      holder: null,
      customFields: { calibrationCert: 'TT-2026-102', voltage: '220V / 1800W' },
      photos: [],
      calibrationDue: in30,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'item_veh_01',
      assetTag: 'AST-VEH-0001',
      categoryId: 'cat_vehicle',
      name: 'Toyota Hilux Double Cab 4x4',
      brand: 'Toyota',
      model: 'Hilux 2024',
      serial: 'TOY-HLX-2024-77',
      imei: '',
      cost: 1450000,
      purchaseDate: '2024-06-01',
      warrantyEnd: in120,
      vendorId: 'vnd_tools',
      status: 'IN_STOCK',
      condition: 'GOOD',
      locationId: 'loc_nac_b',
      holder: null,
      customFields: { plateNo: 'ق ب ط 4821', licenceExpiry: in30, insuranceExpiry: in120, fuelCardNo: 'FC-99210', odometerKm: '28450' },
      photos: [],
      calibrationDue: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'item_key_01',
      assetTag: 'AST-KEY-0001',
      categoryId: 'cat_key',
      name: 'Lot B Main Store Padlock Key Set',
      brand: 'Yale',
      model: 'Master-B',
      serial: 'KEY-NACB-01',
      imei: '',
      cost: 650,
      purchaseDate: '2025-02-01',
      warrantyEnd: '',
      vendorId: 'vnd_safety',
      status: 'IN_STOCK',
      condition: 'GOOD',
      locationId: 'loc_nac_b',
      holder: null,
      customFields: { doorRef: 'Gate B / Site Store 1' },
      photos: [],
      calibrationDue: '',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const b2 = db.batch();
  for (const it of sampleItems) {
    b2.set(db.collection('assetItems').doc(it.id), it, { merge: true });
  }
  b2.set(db.collection('assetStock').doc('stk_helmet_nac'), {
    locationId: 'loc_nac_b',
    categoryId: 'cat_ppe',
    sku: 'PPE-HLM-WHT',
    nameEn: 'Safety Helmet (White)',
    nameAr: 'خوذة سلامة بيضاء',
    size: 'STD',
    qty: 24,
    minQty: 10,
    unitCost: 220,
    replacementCycleDays: 365,
    updatedAt: now,
  });
  b2.set(db.collection('assetStock').doc('stk_boots_42_nac'), {
    locationId: 'loc_nac_b',
    categoryId: 'cat_ppe',
    sku: 'PPE-BOT-42',
    nameEn: 'Safety Boots Steel Toe',
    nameAr: 'حذاء سلامة بمقدمة حديدية',
    size: '42',
    qty: 4, // low stock sample!
    minQty: 8,
    unitCost: 950,
    replacementCycleDays: 180,
    updatedAt: now,
  });
  b2.set(db.collection('assetStock').doc('stk_vest_xl_nac'), {
    locationId: 'loc_nac_b',
    categoryId: 'cat_ppe',
    sku: 'PPE-VST-XL',
    nameEn: 'High-Vis Reflective Vest',
    nameAr: 'سترة عاكسة للسلامة',
    size: 'XL',
    qty: 30,
    minQty: 15,
    unitCost: 110,
    replacementCycleDays: 90,
    updatedAt: now,
  });
  b2.set(db.collection('assetBadges').doc('bdg_demo_01'), {
    badgeNo: 'BDG-EMP-0001',
    type: 'EMPLOYEE',
    holderId: actor.uid,
    holderNameEn: 'Site Engineer (Demo)',
    holderNameAr: 'مهندس موقع (تجريبي)',
    accessZones: ['HQ', 'NAC-LOT-B'],
    validFrom: '2026-01-01',
    validTo: '2027-12-31',
    status: 'ACTIVE',
    feeCharged: 0,
    photoUrl: '',
    createdAt: now,
    updatedAt: now,
  });
  b2.set(db.collection('assetMaintenance').doc('mnt_cal_01'), {
    itemId: 'item_tol_01',
    assetTag: 'AST-TOL-0001',
    itemName: 'Leica Total Station TS07',
    type: 'CALIBRATION',
    vendorId: 'vnd_tools',
    dueDate: past5,
    status: 'DUE',
    cost: 3500,
    notes: 'Annual optical calibration overdue — verify before field survey.',
    createdAt: now,
    updatedAt: now,
  });
  b2.set(db.collection('assetStockMoves').doc('smv_init_01'), {
    stockId: 'stk_boots_42_nac',
    sku: 'PPE-BOT-42',
    locationId: 'loc_nac_b',
    moveType: 'RECEIVE',
    qty: 4,
    notes: 'Initial opening stock',
    actorUid: actor.uid,
    actorEmail: actor.email,
    createdAt: now,
  });
  b2.set(db.collection('counters').doc('assetTag'), { value: 10, prefix: 'AST-' }, { merge: true });
  await b2.commit();
  return { seeded: true, items: sampleItems.length };
}

export function registerAssetsRoutes(app: Express, deps: AssetsRouteDeps) {
  const { db, requireAuth, hasPerm, writeAuditLog, handleServerError, dispatchWebhook } = deps;

  const ensureView = (req: Request, res: Response): ReturnType<typeof getAssetFlags> | null => {
    const f = getAssetFlags(req, hasPerm);
    if (!f.canView) {
      res.status(403).json({ error: 'FORBIDDEN', message: 'Missing assets.view permission' });
      return null;
    }
    return f;
  };

  // --- SEED ---
  app.post('/api/assets/seed', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.isSuper && !f.isHr) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const out = await seedAssetsInternal(db, req.user!);
      await writeAuditLog(req.user!, 'asset.seed', 'assetSettings', 'default', null, out);
      res.json({ ok: true, ...out });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- BOOTSTRAP / DASHBOARD ---
  app.get('/api/assets/bootstrap', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const siteFilter = String(req.query.siteId || '').trim();

      const [settingsSnap, catsSnap, locsSnap, vendorsSnap, itemsSnap, custSnap, reqSnap, clrSnap, stockSnap, mntSnap, incSnap, attSitesSnap] =
        await Promise.all([
          db.collection('assetSettings').doc('default').get(),
          db.collection('assetCategories').get(),
          db.collection('assetLocations').get(),
          db.collection('assetVendors').get(),
          db.collection('assetItems').get(),
          db.collection('assetCustody').get(),
          db.collection('assetRequests').get(),
          db.collection('assetClearances').get(),
          db.collection('assetStock').get(),
          db.collection('assetMaintenance').get(),
          db.collection('assetIncidents').get(),
          db.collection('attendanceSites').get(),
        ]);

      const settings = settingsSnap.exists ? settingsSnap.data() : DEFAULT_ASSET_SETTINGS;
      const categories = catsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const locations = locsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const vendors = vendorsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const attendanceSites = attSitesSnap.docs.map((d) => {
        const x = d.data() || {};
        return {
          id: d.id,
          code: String(x.code || d.id),
          nameEn: String(x.nameEn || x.name || x.code || d.id),
          nameAr: String(x.nameAr || x.nameEn || x.name || x.code || d.id),
          active: x.active !== false,
        };
      });
      const locSiteMap = new Map(locations.map((l: AnyDoc) => [l.id, l.siteId]));

      const allItems = itemsSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as AnyDoc[];
      const filteredItems = siteFilter
        ? allItems.filter((it) => locSiteMap.get(it.locationId) === siteFilter || it.locationId === siteFilter)
        : allItems;

      const today = new Date().toISOString().slice(0, 10);
      const in30 = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
      const thisMonth = today.slice(0, 7);

      const byStatus: Record<string, number> = {};
      let calibrationDue = 0;
      let warrantyDue = 0;
      let totalValue = 0;
      for (const it of filteredItems) {
        const s = String(it.status || 'IN_STOCK');
        byStatus[s] = (byStatus[s] || 0) + 1;
        if (it.calibrationDue && String(it.calibrationDue) <= in30) calibrationDue++;
        if (it.warrantyEnd && String(it.warrantyEnd) <= in30) warrantyDue++;
        totalValue += Number(it.cost || 0);
      }

      const overdueReturns = custSnap.docs.filter((d) => {
        const x = d.data();
        return x.status === 'ACTIVE' && x.dueReturnAt && String(x.dueReturnAt).slice(0, 10) < today;
      }).length;
      const openRequests = reqSnap.docs.filter((d) => !['CONFIRMED', 'REJECTED'].includes(String(d.data().status))).length;
      const pendingClearances = clrSnap.docs.filter((d) => d.data().status !== 'CLEARED').length;
      const lowStock = stockSnap.docs.filter((d) => {
        const x = d.data();
        if (siteFilter && locSiteMap.get(x.locationId) !== siteFilter) return false;
        return Number(x.qty || 0) <= Number(x.minQty || 0);
      }).length;
      const lostDamagedThisMonth = incSnap.docs.filter((d) => String(d.data().createdAt || '').startsWith(thisMonth)).length;
      const dueMaintenance = mntSnap.docs.filter((d) => ['DUE', 'OVERDUE'].includes(String(d.data().status))).length;

      res.json({
        settings,
        categories,
        locations,
        vendors,
        attendanceSites,
        kpis: {
          totalItems: filteredItems.length,
          byStatus,
          overdueReturns,
          openRequests,
          pendingClearances,
          lowStock,
          calibrationDue,
          warrantyDue,
          dueMaintenance,
          lostDamagedThisMonth,
          ...(f.canValue ? { totalValue } : {}),
        },
        flags: { canValue: f.canValue, canCharge: f.canCharge, canCreate: f.canCreate, canEdit: f.canEdit, canApprove: f.canApprove, scope: f.scope },
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- SETTINGS / CATEGORIES / LOCATIONS ---
  app.post('/api/assets/settings', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.isSuper && !f.isHr) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const ref = db.collection('assetSettings').doc('default');
      const before = (await ref.get()).data() || null;
      const next = { ...(before || DEFAULT_ASSET_SETTINGS), ...(req.body || {}), updatedAt: new Date().toISOString() };
      await ref.set(next, { merge: true });
      await writeAuditLog(req.user!, 'asset.settings_updated', 'assetSettings', 'default', before, next);
      res.json(next);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/categories', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canEdit) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const body = req.body || {};
      const id = String(body.id || `cat_${Date.now()}`);
      const doc = {
        code: String(body.code || 'GEN').toUpperCase().slice(0, 8),
        nameEn: String(body.nameEn || 'Category'),
        nameAr: String(body.nameAr || body.nameEn || 'فئة'),
        kind: String(body.kind || 'GENERAL'),
        usefulLifeMonths: Number(body.usefulLifeMonths || 48),
        customFields: Array.isArray(body.customFields) ? body.customFields : [],
        active: body.active !== false,
      };
      await db.collection('assetCategories').doc(id).set(doc, { merge: true });
      await writeAuditLog(req.user!, 'asset.category_saved', 'assetCategories', id, null, doc);
      res.json({ id, ...doc });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/locations', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canEdit) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const body = req.body || {};
      const id = String(body.id || `loc_${Date.now()}`);
      const doc = {
        code: String(body.code || 'LOC').toUpperCase().slice(0, 16),
        nameEn: String(body.nameEn || 'Store'),
        nameAr: String(body.nameAr || body.nameEn || 'مخزن'),
        type: String(body.type || 'SITE_STORE'),
        parentId: String(body.parentId || ''),
        siteId: String(body.siteId || ''),
        active: body.active !== false,
      };
      await db.collection('assetLocations').doc(id).set(doc, { merge: true });
      await writeAuditLog(req.user!, 'asset.location_saved', 'assetLocations', id, null, doc);
      res.json({ id, ...doc });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- ITEMS REGISTER ---
  app.get('/api/assets/items', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const catId = String(req.query.categoryId || '').trim();
      const status = String(req.query.status || '').trim();
      const q = String(req.query.q || '').trim().toLowerCase();

      const snap = await db.collection('assetItems').get();
      let items = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as AnyDoc[];
      if (f.scope === 'own') {
        items = items.filter((it) => it.holder?.id === f.empId);
      }
      if (catId) items = items.filter((it) => it.categoryId === catId);
      if (status) items = items.filter((it) => it.status === status);
      if (q) {
        items = items.filter((it) =>
          [it.assetTag, it.name, it.serial, it.imei, it.brand, it.model]
            .some((v) => String(v || '').toLowerCase().includes(q))
        );
      }
      res.json({ items: items.map((it) => maskItemCost(it, f.canValue)) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.get('/api/assets/items/:id', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const id = String(req.params.id);
      const snap = await db.collection('assetItems').doc(id).get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const item = maskItemCost({ id: snap.id, ...snap.data() }, f.canValue);
      const [custSnap, mntSnap, incSnap] = await Promise.all([
        db.collection('assetCustody').where('itemId', '==', id).get(),
        db.collection('assetMaintenance').where('itemId', '==', id).get(),
        db.collection('assetIncidents').where('itemId', '==', id).get(),
      ]);
      res.json({
        item,
        history: custSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a: AnyDoc, b: AnyDoc) => String(b.issuedAt).localeCompare(String(a.issuedAt))),
        maintenance: mntSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        incidents: incSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/items', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canCreate) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const body = req.body || {};
      const catId = String(body.categoryId || 'cat_tool');
      const catSnap = await db.collection('assetCategories').doc(catId).get();
      const catCode = catSnap.exists ? String(catSnap.data()?.code || 'GEN') : 'GEN';
      const serial = String(body.serial || '').trim();
      if (serial) {
        const dup = await db.collection('assetItems').where('serial', '==', serial).limit(1).get();
        if (!dup.empty) {
          res.status(409).json({ error: 'DUPLICATE_SERIAL', message: `Serial ${serial} already exists.` });
          return;
        }
      }
      const assetTag = String(body.assetTag || '').trim() || (await nextAssetTag(db, catCode));
      const now = new Date().toISOString();
      const doc = {
        assetTag,
        categoryId: catId,
        name: String(body.name || 'Unnamed Asset'),
        brand: String(body.brand || ''),
        model: String(body.model || ''),
        serial,
        imei: String(body.imei || ''),
        cost: Number(body.cost || 0),
        purchaseDate: String(body.purchaseDate || now.slice(0, 10)),
        warrantyEnd: String(body.warrantyEnd || ''),
        vendorId: String(body.vendorId || ''),
        status: 'IN_STOCK',
        condition: String(body.condition || 'GOOD'),
        locationId: String(body.locationId || 'loc_hq'),
        holder: null,
        customFields: body.customFields && typeof body.customFields === 'object' ? body.customFields : {},
        photos: Array.isArray(body.photos) ? body.photos.slice(0, 6) : [],
        calibrationDue: String(body.calibrationDue || ''),
        createdAt: now,
        updatedAt: now,
      };
      const ref = await db.collection('assetItems').add(doc);
      await writeAuditLog(req.user!, 'asset.item_created', 'assetItems', ref.id, null, doc);
      res.status(201).json({ id: ref.id, ...maskItemCost(doc, f.canValue) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/assets/items/:id', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canEdit) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const id = String(req.params.id);
      const ref = db.collection('assetItems').doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const body = req.body || {};
      const updates: AnyDoc = { updatedAt: new Date().toISOString() };
      for (const k of ['name', 'brand', 'model', 'serial', 'imei', 'warrantyEnd', 'vendorId', 'condition', 'locationId', 'calibrationDue', 'customFields', 'photos', 'status']) {
        if (body[k] !== undefined) updates[k] = body[k];
      }
      if (f.canValue && body.cost !== undefined) updates.cost = Number(body.cost || 0);
      await ref.set(updates, { merge: true });
      const after = { ...before, ...updates };
      await writeAuditLog(req.user!, 'asset.item_updated', 'assetItems', id, before, after);
      res.json({ id, ...maskItemCost(after, f.canValue) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- BULK IMPORT (with validation & serial deduplication) ---
  app.post('/api/assets/import', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canCreate) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const rows: AnyDoc[] = Array.isArray(req.body?.rows) ? req.body.rows : [];
      if (rows.length === 0) {
        res.status(400).json({ error: 'EMPTY_IMPORT' });
        return;
      }
      const existingSnap = await db.collection('assetItems').get();
      const serialSet = new Set(existingSnap.docs.map((d) => String(d.data().serial || '').toLowerCase()).filter(Boolean));
      const now = new Date().toISOString();
      let imported = 0;
      const skipped: Array<{ row: number; reason: string }> = [];

      for (let i = 0; i < Math.min(rows.length, 200); i++) {
        const r = rows[i] || {};
        const name = String(r.name || '').trim();
        const serial = String(r.serial || '').trim();
        if (!name) {
          skipped.push({ row: i + 1, reason: 'Missing name' });
          continue;
        }
        if (serial && serialSet.has(serial.toLowerCase())) {
          skipped.push({ row: i + 1, reason: `Duplicate serial: ${serial}` });
          continue;
        }
        const catId = String(r.categoryId || 'cat_tool');
        const assetTag = String(r.assetTag || '').trim() || (await nextAssetTag(db, catId.replace('cat_', '').slice(0, 3)));
        await db.collection('assetItems').add({
          assetTag,
          categoryId: catId,
          name,
          brand: String(r.brand || ''),
          model: String(r.model || ''),
          serial,
          imei: String(r.imei || ''),
          cost: Number(r.cost || 0),
          purchaseDate: String(r.purchaseDate || now.slice(0, 10)),
          warrantyEnd: String(r.warrantyEnd || ''),
          vendorId: String(r.vendorId || ''),
          status: 'IN_STOCK',
          condition: String(r.condition || 'GOOD'),
          locationId: String(r.locationId || 'loc_hq'),
          holder: null,
          customFields: {},
          photos: [],
          calibrationDue: String(r.calibrationDue || ''),
          createdAt: now,
          updatedAt: now,
        });
        if (serial) serialSet.add(serial.toLowerCase());
        imported++;
      }
      await writeAuditLog(req.user!, 'asset.import', 'assetItems', 'bulk', null, { imported, skippedCount: skipped.length });
      res.json({ ok: true, imported, skipped });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- EXPORT CSV ---
  app.get('/api/assets/export', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canExport && !f.isSuper && !f.isHr) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const snap = await db.collection('assetItems').get();
      const headers = ['assetTag', 'categoryId', 'name', 'brand', 'model', 'serial', 'status', 'condition', 'locationId', 'holderId'];
      if (f.canValue) headers.push('cost');
      const lines = [headers.join(',')];
      for (const d of snap.docs) {
        const x = d.data();
        const vals = [
          x.assetTag || '',
          x.categoryId || '',
          String(x.name || '').replace(/,/g, ' '),
          x.brand || '',
          x.model || '',
          x.serial || '',
          x.status || '',
          x.condition || '',
          x.locationId || '',
          x.holder?.id || '',
        ];
        if (f.canValue) vals.push(String(x.cost || 0));
        lines.push(vals.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="assets-register.csv"');
      res.send(lines.join('\n'));
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- CUSTODY ---
  app.get('/api/assets/custody', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const snap = await db.collection('assetCustody').get();
      let list = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as AnyDoc[];
      if (f.scope === 'own') {
        list = list.filter((c) => c.holderId === f.empId);
      }
      list.sort((a, b) => String(b.issuedAt || '').localeCompare(String(a.issuedAt || '')));
      res.json({ custody: list });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.get('/api/assets/custody/:empId', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const empId = String(req.params.empId);
      if (f.scope === 'own' && empId !== f.empId) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const data = await getCustodyForEmployee(db, empId);
      res.json(data);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- ISSUE ---
  app.post('/api/assets/issue', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canCreate && !f.canEdit) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const body = req.body || {};
      const itemId = String(body.itemId || '').trim();
      const holderType = String(body.holderType || 'PERSON');
      const holderId = String(body.holderId || '').trim();
      const holderName = String(body.holderName || holderId);
      if (!itemId || !holderId) {
        res.status(400).json({ error: 'INVALID_PAYLOAD', message: 'itemId and holderId are required.' });
        return;
      }

      // Check open clearance blocker
      if (holderType === 'PERSON') {
        const clrSnap = await db.collection('assetClearances').where('empId', '==', holderId).get();
        if (clrSnap.docs.some((d) => d.data().status !== 'CLEARED')) {
          res.status(409).json({
            error: 'CLEARANCE_OPEN',
            message: 'This person has an open clearance case and cannot receive new items.',
          });
          return;
        }
      }

      const settingsSnap = await db.collection('assetSettings').doc('default').get();
      const settings = settingsSnap.exists ? settingsSnap.data()! : DEFAULT_ASSET_SETTINGS;
      const warnings: string[] = [];

      const itemRef = db.collection('assetItems').doc(itemId);
      const itemSnap = await itemRef.get();
      if (!itemSnap.exists) {
        res.status(404).json({ error: 'ITEM_NOT_FOUND' });
        return;
      }
      const item = itemSnap.data()!;
      if (item.status === 'ASSIGNED') {
        res.status(409).json({ error: 'ALREADY_ASSIGNED', message: `${item.assetTag} is already assigned.` });
        return;
      }

      // Calibration check
      const today = new Date().toISOString().slice(0, 10);
      if (item.calibrationDue && String(item.calibrationDue) < today) {
        if (settings.calibrationMode === 'BLOCK') {
          res.status(409).json({ error: 'CALIBRATION_OVERDUE', message: 'Item calibration is overdue and issue is blocked by policy.' });
          return;
        }
        warnings.push('Calibration / inspection due date has passed.');
      }

      // TODO: Compensation & Benefits entitlement hook for company car and phone
      if (holderType === 'PERSON' && ['cat_vehicle', 'cat_phone'].includes(String(item.categoryId))) {
        try {
          const benSnap = await db.collection('benEnrollments').where('empId', '==', holderId).get();
          const hasEnt = benSnap.docs.some((d) => {
            const code = String(d.data().planCode || d.data().planId || '').toUpperCase();
            return item.categoryId === 'cat_vehicle' ? code.includes('CAR') || code.includes('VEH') : code.includes('PHONE') || code.includes('MOB');
          });
          if (!hasEnt) {
            warnings.push('Entitlement notice: no matching car/phone benefit enrollment found in Compensation & Benefits.');
          }
        } catch {
          // Graceful hook when Benefits enrollment is absent
        }
      }

      const now = new Date().toISOString();
      const custodyDoc = {
        itemId,
        assetTag: item.assetTag || '',
        itemName: item.name || '',
        categoryId: item.categoryId || '',
        holderType,
        holderId,
        holderName,
        issuedBy: req.user!.uid,
        issuedByEmail: req.user!.email,
        issuedAt: now,
        dueReturnAt: String(body.dueReturnAt || ''),
        ackAt: body.signatureDataUrl ? now : '',
        ackMethod: body.signatureDataUrl ? 'SIGNATURE' : body.ackMethod || 'PENDING',
        signatureUrl: String(body.signatureDataUrl || '').slice(0, 150000),
        workerPhotoUrl: String(body.workerPhotoUrl || '').slice(0, 150000),
        conditionOut: String(body.conditionOut || item.condition || 'GOOD'),
        photosOut: Array.isArray(body.photosOut) ? body.photosOut.slice(0, 4) : [],
        returnedAt: '',
        conditionIn: '',
        odometerOut: body.odometerOut ? Number(body.odometerOut) : null,
        requestId: String(body.requestId || ''),
        status: 'ACTIVE',
      };

      const custRef = await db.collection('assetCustody').add(custodyDoc);
      await itemRef.set({
        status: 'ASSIGNED',
        holder: { type: holderType, id: holderId, name: holderName },
        updatedAt: now,
      }, { merge: true });

      // Auto-close linked asset request / onboarding / helpdesk hook if supplied
      if (body.requestId) {
        const reqRef = db.collection('assetRequests').doc(String(body.requestId));
        const rSnap = await reqRef.get();
        if (rSnap.exists) {
          const rData = rSnap.data()!;
          await reqRef.set({ status: 'CONFIRMED', fulfilledItemId: itemId, custodyId: custRef.id, updatedAt: now }, { merge: true });
          if (rData.source === 'ONBOARDING' && rData.sourceRefId) {
            await db.collection('onboardingTasks').doc(String(rData.sourceRefId)).set({ status: 'DONE', completedAt: now, completedBy: req.user!.uid }, { merge: true }).catch(() => {});
          }
          if (rData.source === 'HELPDESK' && rData.sourceRefId) {
            await db.collection('helpRequests').doc(String(rData.sourceRefId)).set({ status: 'RESOLVED', resolvedAt: now, outcome: `Asset ${item.assetTag} handed over` }, { merge: true }).catch(() => {});
          }
        }
      }

      await writeAuditLog(req.user!, 'asset.issued', 'assetCustody', custRef.id, null, { itemId, holderType, holderId });
      await emitAssetEvent(db, 'custody.issued', { custodyId: custRef.id, itemId, assetTag: item.assetTag, holderType, holderId, issuedAt: now }, dispatchWebhook);
      res.status(201).json({ id: custRef.id, ...custodyDoc, warnings });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- RETURN ---
  app.post('/api/assets/return', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canEdit && !f.canCreate) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const body = req.body || {};
      const custodyId = String(body.custodyId || '').trim();
      const itemId = String(body.itemId || '').trim();
      const outcome = String(body.outcome || 'IN_STOCK'); // IN_STOCK | IN_REPAIR | DAMAGED | MISSING
      const conditionIn = String(body.conditionIn || 'GOOD');
      const now = new Date().toISOString();

      let custRef = custodyId ? db.collection('assetCustody').doc(custodyId) : null;
      let custSnap = custRef ? await custRef.get() : null;
      if ((!custSnap || !custSnap.exists) && itemId) {
        const q = await db.collection('assetCustody').where('itemId', '==', itemId).where('status', '==', 'ACTIVE').limit(1).get();
        if (!q.empty) {
          custRef = q.docs[0].ref;
          custSnap = q.docs[0];
        }
      }
      if (!custRef || !custSnap || !custSnap.exists) {
        res.status(404).json({ error: 'CUSTODY_NOT_FOUND' });
        return;
      }
      const cust = custSnap.data()!;
      const resolvedItemId = String(cust.itemId);
      await custRef.set({
        status: 'RETURNED',
        returnedAt: now,
        conditionIn,
        missingParts: String(body.missingParts || ''),
        returnOutcome: outcome,
        returnedToLocationId: String(body.locationId || ''),
        odometerIn: body.odometerIn ? Number(body.odometerIn) : null,
      }, { merge: true });

      const nextStatus = outcome === 'IN_REPAIR' ? 'IN_REPAIR' : outcome === 'MISSING' ? 'LOST' : 'IN_STOCK';
      await db.collection('assetItems').doc(resolvedItemId).set({
        status: nextStatus,
        condition: outcome === 'DAMAGED' ? 'DAMAGED' : conditionIn,
        holder: null,
        ...(body.locationId ? { locationId: String(body.locationId) } : {}),
        updatedAt: now,
      }, { merge: true });

      const retRef = await db.collection('assetReturns').add({
        custodyId: custRef.id,
        itemId: resolvedItemId,
        assetTag: cust.assetTag || '',
        empId: cust.holderId || '',
        outcome,
        conditionIn,
        missingParts: String(body.missingParts || ''),
        notes: String(body.notes || ''),
        inspectedBy: req.user!.uid,
        createdAt: now,
      });

      await writeAuditLog(req.user!, 'asset.returned', 'assetReturns', retRef.id, cust, { outcome, conditionIn, nextStatus });
      await emitAssetEvent(db, 'custody.returned', { custodyId: custRef.id, itemId: resolvedItemId, empId: cust.holderId, outcome, returnedAt: now }, dispatchWebhook);
      res.json({ ok: true, returnId: retRef.id, status: nextStatus });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- TRANSFER ---
  app.post('/api/assets/transfer', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canEdit) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const { itemId, newHolderType = 'PERSON', newHolderId, newHolderName, notes } = req.body || {};
      if (!itemId || !newHolderId) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const now = new Date().toISOString();
      const itemRef = db.collection('assetItems').doc(String(itemId));
      const itemSnap = await itemRef.get();
      if (!itemSnap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const item = itemSnap.data()!;
      const oldCust = await db.collection('assetCustody').where('itemId', '==', String(itemId)).where('status', '==', 'ACTIVE').get();
      for (const d of oldCust.docs) {
        await d.ref.set({ status: 'TRANSFERRED', returnedAt: now, conditionIn: item.condition || 'GOOD', notes: `Transferred to ${newHolderId}` }, { merge: true });
      }
      const newCustRef = await db.collection('assetCustody').add({
        itemId: String(itemId),
        assetTag: item.assetTag || '',
        itemName: item.name || '',
        categoryId: item.categoryId || '',
        holderType: String(newHolderType),
        holderId: String(newHolderId),
        holderName: String(newHolderName || newHolderId),
        issuedBy: req.user!.uid,
        issuedAt: now,
        ackMethod: 'TRANSFER',
        conditionOut: item.condition || 'GOOD',
        notes: String(notes || ''),
        status: 'ACTIVE',
      });
      await itemRef.set({
        status: 'ASSIGNED',
        holder: { type: String(newHolderType), id: String(newHolderId), name: String(newHolderName || newHolderId) },
        updatedAt: now,
      }, { merge: true });
      await writeAuditLog(req.user!, 'asset.transferred', 'assetItems', String(itemId), item.holder || null, { holderType: newHolderType, holderId: newHolderId });
      res.json({ ok: true, custodyId: newCustRef.id });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- EMPLOYEE SELF ACK ---
  app.post('/api/assets/custody/:id/ack', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const ref = db.collection('assetCustody').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const now = new Date().toISOString();
      await ref.set({ ackAt: now, ackMethod: 'MOBILE_ACK' }, { merge: true });
      res.json({ ok: true, ackAt: now });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- OFFLINE TOOL CRIB SYNC ---
  app.post('/api/assets/sync', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canCreate && !f.canEdit) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const queue: AnyDoc[] = Array.isArray(req.body?.actions) ? req.body.actions : [];
      const results: AnyDoc[] = [];
      const now = new Date().toISOString();

      for (const act of queue) {
        const offlineId = String(act.offlineId || `off_${Date.now()}`);
        try {
          if (act.type === 'ISSUE') {
            const itemSnap = await db.collection('assetItems').doc(String(act.itemId)).get();
            if (!itemSnap.exists) throw new Error('Item not found');
            const item = itemSnap.data()!;
            if (item.status === 'ASSIGNED') {
              const conflict = { offlineId, type: 'ISSUE', itemId: act.itemId, assetTag: item.assetTag, holderId: act.holderId, reason: 'Item already assigned to another holder', raw: act, status: 'OPEN', createdAt: now };
              await db.collection('assetSyncConflicts').add(conflict);
              results.push({ offlineId, ok: false, conflict: true, reason: conflict.reason });
              continue;
            }
            const cRef = await db.collection('assetCustody').add({
              itemId: act.itemId,
              assetTag: item.assetTag || '',
              itemName: item.name || '',
              holderType: 'PERSON',
              holderId: String(act.holderId),
              holderName: String(act.holderName || act.holderId),
              issuedBy: req.user!.uid,
              issuedAt: act.clientTime || now,
              ackAt: act.signatureDataUrl ? now : '',
              ackMethod: 'CRIB_OFFLINE',
              signatureUrl: String(act.signatureDataUrl || '').slice(0, 150000),
              conditionOut: String(act.conditionOut || item.condition || 'GOOD'),
              status: 'ACTIVE',
            });
            await itemSnap.ref.set({ status: 'ASSIGNED', holder: { type: 'PERSON', id: String(act.holderId), name: String(act.holderName || act.holderId) }, updatedAt: now }, { merge: true });
            results.push({ offlineId, ok: true, custodyId: cRef.id });
          } else if (act.type === 'RETURN') {
            const q = await db.collection('assetCustody').where('itemId', '==', String(act.itemId)).where('status', '==', 'ACTIVE').limit(1).get();
            if (q.empty) {
              const conflict = { offlineId, type: 'RETURN', itemId: act.itemId, reason: 'No active custody found for item', raw: act, status: 'OPEN', createdAt: now };
              await db.collection('assetSyncConflicts').add(conflict);
              results.push({ offlineId, ok: false, conflict: true, reason: conflict.reason });
              continue;
            }
            await q.docs[0].ref.set({ status: 'RETURNED', returnedAt: act.clientTime || now, conditionIn: String(act.conditionIn || 'GOOD') }, { merge: true });
            await db.collection('assetItems').doc(String(act.itemId)).set({ status: 'IN_STOCK', holder: null, updatedAt: now }, { merge: true });
            results.push({ offlineId, ok: true });
          }
        } catch (err) {
          results.push({ offlineId, ok: false, reason: err instanceof Error ? err.message : 'Sync failed' });
        }
      }
      res.json({ ok: true, results });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.get('/api/assets/sync/conflicts', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const snap = await db.collection('assetSyncConflicts').get();
      res.json({ conflicts: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- BADGES ---
  app.get('/api/assets/badges', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const snap = await db.collection('assetBadges').get();
      let badges = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as AnyDoc[];
      if (f.scope === 'own') badges = badges.filter((b) => b.holderId === f.empId);
      res.json({ badges });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/badges', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canCreate) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const b = req.body || {};
      const now = new Date().toISOString();
      const badgeNo = await nextRefCounter(db, 'assetBadge', 'BDG');
      const doc = {
        badgeNo,
        type: String(b.type || 'EMPLOYEE'),
        holderId: String(b.holderId || ''),
        holderNameEn: String(b.holderNameEn || 'Card Holder'),
        holderNameAr: String(b.holderNameAr || b.holderNameEn || 'حامل البطاقة'),
        accessZones: Array.isArray(b.accessZones) ? b.accessZones : String(b.accessZones || 'HQ').split(',').map((s) => s.trim()).filter(Boolean),
        validFrom: String(b.validFrom || now.slice(0, 10)),
        validTo: String(b.validTo || ''),
        status: 'REQUESTED',
        feeCharged: 0,
        photoUrl: String(b.photoUrl || ''),
        createdAt: now,
        updatedAt: now,
      };
      const ref = await db.collection('assetBadges').add(doc);
      await writeAuditLog(req.user!, 'asset.badge_created', 'assetBadges', ref.id, null, doc);
      res.status(201).json({ id: ref.id, ...doc });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/assets/badges/:id', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canEdit) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const ref = db.collection('assetBadges').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const before = snap.data()!;
      const updates: AnyDoc = { status: String(req.body?.status || before.status), updatedAt: new Date().toISOString() };
      if (req.body?.feeCharged !== undefined) updates.feeCharged = Number(req.body.feeCharged || 0);
      if (req.body?.notes !== undefined) updates.notes = String(req.body.notes);
      await ref.set(updates, { merge: true });
      await writeAuditLog(req.user!, 'asset.badge_status', 'assetBadges', ref.id, before, { ...before, ...updates });
      res.json({ id: ref.id, ...before, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- STORES & STOCK (transactional, append-only moves) ---
  app.get('/api/assets/stock', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const [stkSnap, movSnap] = await Promise.all([
        db.collection('assetStock').get(),
        db.collection('assetStockMoves').get(),
      ]);
      const stock = stkSnap.docs.map((d) => {
        const x = { id: d.id, ...d.data() } as AnyDoc;
        if (!f.canValue) delete x.unitCost;
        return x;
      });
      const moves = movSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a: AnyDoc, b: AnyDoc) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .slice(0, 100);
      res.json({ stock, moves });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/stock/move', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canCreate && !f.canEdit) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const { stockId, moveType = 'ISSUE', qty, toLocationId, recipientEmpId, notes, sku, nameEn, nameAr, size, locationId, minQty, unitCost } = req.body || {};
      const amount = Math.abs(Number(qty || 0));
      if (amount <= 0) {
        res.status(400).json({ error: 'INVALID_QTY' });
        return;
      }
      const now = new Date().toISOString();

      if (moveType === 'NEW_ITEM') {
        const ref = await db.collection('assetStock').add({
          locationId: String(locationId || 'loc_nac_b'),
          categoryId: 'cat_ppe',
          sku: String(sku || `PPE-${Date.now()}`),
          nameEn: String(nameEn || 'Consumable'),
          nameAr: String(nameAr || nameEn || 'مستهلك'),
          size: String(size || 'STD'),
          qty: amount,
          minQty: Number(minQty || 5),
          unitCost: Number(unitCost || 0),
          replacementCycleDays: 180,
          updatedAt: now,
        });
        await db.collection('assetStockMoves').add({
          stockId: ref.id,
          sku: String(sku || ''),
          locationId: String(locationId || 'loc_nac_b'),
          moveType: 'RECEIVE',
          qty: amount,
          notes: String(notes || 'New SKU opening balance'),
          actorUid: req.user!.uid,
          actorEmail: req.user!.email,
          createdAt: now,
        });
        res.status(201).json({ ok: true, stockId: ref.id });
        return;
      }

      const ref = db.collection('assetStock').doc(String(stockId));
      const newQty = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) throw new Error('STOCK_NOT_FOUND');
        const cur = Number(snap.data()?.qty || 0);
        const delta = moveType === 'RECEIVE' ? amount : -amount;
        if (cur + delta < 0) throw new Error('INSUFFICIENT_STOCK');
        const next = cur + delta;
        tx.update(ref, { qty: next, updatedAt: now });
        const moveRef = db.collection('assetStockMoves').doc();
        tx.set(moveRef, {
          stockId: ref.id,
          sku: snap.data()?.sku || '',
          locationId: snap.data()?.locationId || '',
          toLocationId: String(toLocationId || ''),
          recipientEmpId: String(recipientEmpId || ''),
          moveType: String(moveType),
          qty: amount,
          notes: String(notes || ''),
          actorUid: req.user!.uid,
          actorEmail: req.user!.email,
          createdAt: now,
        });
        return next;
      });
      await writeAuditLog(req.user!, `asset.stock_${String(moveType).toLowerCase()}`, 'assetStock', ref.id, null, { qty: amount, newQty });
      res.json({ ok: true, newQty });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'INSUFFICIENT_STOCK' || msg === 'STOCK_NOT_FOUND') {
        res.status(409).json({ error: msg, message: msg });
        return;
      }
      handleServerError(res, err);
    }
  });

  // --- REQUESTS ---
  app.get('/api/assets/requests', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const snap = await db.collection('assetRequests').get();
      let list = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as AnyDoc[];
      if (f.scope === 'own') list = list.filter((r) => r.requesterEmpId === f.empId);
      list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      res.json({ requests: list });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/requests', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const b = req.body || {};
      const now = new Date().toISOString();
      const refNo = await nextRefCounter(db, 'assetRequest', 'ARQ');
      const doc = {
        refNo,
        source: String(b.source || 'EMPLOYEE'),
        sourceRefId: String(b.sourceRefId || ''),
        requesterEmpId: String(b.requesterEmpId || f.empId || req.user!.uid),
        requesterNameEn: String(b.requesterNameEn || req.user!.displayName || req.user!.email),
        requesterNameAr: String(b.requesterNameAr || b.requesterNameEn || req.user!.displayName || ''),
        categoryId: String(b.categoryId || 'cat_tool'),
        itemName: String(b.itemName || 'Requested Item'),
        size: String(b.size || ''),
        notes: String(b.notes || ''),
        siteId: String(b.siteId || 'site_hq'),
        estimatedCost: Number(b.estimatedCost || 0),
        status: b.submit === false ? 'DRAFT' : 'MANAGER',
        purchaseRequired: Boolean(b.purchaseRequired),
        history: [{ step: b.submit === false ? 'DRAFT' : 'MANAGER', by: req.user!.email, at: now, note: String(b.notes || 'Created') }],
        createdAt: now,
        updatedAt: now,
      };
      const ref = await db.collection('assetRequests').add(doc);
      await writeAuditLog(req.user!, 'asset.request_created', 'assetRequests', ref.id, null, doc);
      res.status(201).json({ id: ref.id, ...doc });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/requests/:id/decide', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const ref = db.collection('assetRequests').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const cur = snap.data()!;
      const action = String(req.body?.action || 'APPROVE'); // APPROVE | REJECT | MARK_READY | HAND_OVER | CONFIRM | PURCHASE
      const note = String(req.body?.note || '');
      const settingsSnap = await db.collection('assetSettings').doc('default').get();
      const threshold = Number(settingsSnap.exists ? settingsSnap.data()?.financeApprovalThreshold : 15000);
      const now = new Date().toISOString();

      let nextStatus = cur.status;
      if (action === 'REJECT') nextStatus = 'REJECTED';
      else if (action === 'PURCHASE') nextStatus = 'PURCHASE_REQUESTED';
      else if (action === 'MARK_READY') nextStatus = 'READY';
      else if (action === 'HAND_OVER') nextStatus = 'HANDED_OVER';
      else if (action === 'CONFIRM') nextStatus = 'CONFIRMED';
      else if (cur.status === 'DRAFT') nextStatus = 'MANAGER';
      else if (cur.status === 'MANAGER') nextStatus = Number(cur.estimatedCost || 0) >= threshold ? 'FINANCE' : 'FULFILMENT';
      else if (cur.status === 'FINANCE') nextStatus = 'FULFILMENT';
      else if (cur.status === 'FULFILMENT') nextStatus = 'READY';
      else if (cur.status === 'READY') nextStatus = 'HANDED_OVER';
      else if (cur.status === 'HANDED_OVER') nextStatus = 'CONFIRMED';

      const history = [...(Array.isArray(cur.history) ? cur.history : []), { step: nextStatus, by: req.user!.email, at: now, note }];
      await ref.set({ status: nextStatus, ...(action === 'PURCHASE' ? { purchaseRequired: true } : {}), history, updatedAt: now }, { merge: true });
      await writeAuditLog(req.user!, 'asset.request_decided', 'assetRequests', ref.id, cur, { status: nextStatus, note });
      res.json({ ok: true, status: nextStatus });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- CLEARANCES ---
  app.get('/api/assets/clearances', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const snap = await db.collection('assetClearances').get();
      let list = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as AnyDoc[];
      if (f.scope === 'own') list = list.filter((c) => c.empId === f.empId);
      res.json({ clearances: list });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/clearances', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canCreate && !f.isHr) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const { empId, empNameEn, trigger = 'DEMOBILIZATION', reason = '' } = req.body || {};
      if (!empId) {
        res.status(400).json({ error: 'INVALID_PAYLOAD' });
        return;
      }
      const custSnap = await db.collection('assetCustody').where('holderId', '==', String(empId)).where('status', '==', 'ACTIVE').get();
      const now = new Date().toISOString();
      const refNo = await nextRefCounter(db, 'assetClearance', 'CLR');
      const doc = {
        refNo,
        empId: String(empId),
        empNameEn: String(empNameEn || empId),
        empNameAr: String(empNameEn || empId),
        trigger: String(trigger),
        reason: String(reason),
        status: 'OPENED',
        pendingItemCount: custSnap.size,
        checklist: { items: custSnap.size === 0, keys: false, badge: false, accounts: false },
        createdAt: now,
        updatedAt: now,
      };
      const ref = await db.collection('assetClearances').add(doc);
      await writeAuditLog(req.user!, 'asset.clearance_opened', 'assetClearances', ref.id, null, doc);
      res.status(201).json({ id: ref.id, ...doc });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/clearances/:id/step', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const ref = db.collection('assetClearances').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const cur = snap.data()!;
      const nextStep = String(req.body?.step || '');
      const stepsOrder = ['OPENED', 'ITEMS_RETURNED', 'BADGE_AND_ACCESS_CLOSED', 'HR_SIGNED_OFF', 'CLEARED'];
      const target = stepsOrder.includes(nextStep) ? nextStep : stepsOrder[Math.min(stepsOrder.indexOf(cur.status) + 1, stepsOrder.length - 1)];
      const now = new Date().toISOString();
      const checklist = { ...(cur.checklist || {}), ...(req.body?.checklist || {}) };
      await ref.set({ status: target, checklist, updatedAt: now, ...(target === 'CLEARED' ? { clearedAt: now, clearedBy: req.user!.email } : {}) }, { merge: true });
      await writeAuditLog(req.user!, 'asset.clearance_step', 'assetClearances', ref.id, cur, { status: target, checklist });
      if (target === 'CLEARED') {
        await emitAssetEvent(db, 'clearance.completed', { clearanceId: ref.id, empId: cur.empId, clearedAt: now }, dispatchWebhook);
      }
      res.json({ ok: true, status: target, checklist });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- INCIDENTS & CHARGES ---
  app.get('/api/assets/incidents', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const [incSnap, chgSnap] = await Promise.all([
        db.collection('assetIncidents').get(),
        db.collection('assetCharges').get(),
      ]);
      let incidents = incSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as AnyDoc[];
      let charges = chgSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as AnyDoc[];
      if (!f.canCharge && !f.canValue && f.scope === 'own') {
        charges = charges.filter((c) => c.empId === f.empId);
      }
      res.json({ incidents, charges });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/incidents', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const b = req.body || {};
      const now = new Date().toISOString();
      const doc = {
        itemId: String(b.itemId || ''),
        assetTag: String(b.assetTag || ''),
        type: String(b.type || 'DAMAGED'), // LOST | STOLEN | DAMAGED
        empId: String(b.empId || f.empId || ''),
        reportedByEmpId: f.empId || req.user!.uid,
        description: String(b.description || ''),
        attachmentUrl: String(b.attachmentUrl || ''),
        investigationNotes: String(b.investigationNotes || ''),
        estimatedAmount: Number(b.estimatedAmount || 0),
        status: 'OPEN',
        outcome: '',
        createdAt: now,
        updatedAt: now,
      };
      const ref = await db.collection('assetIncidents').add(doc);
      if (doc.itemId && (doc.type === 'LOST' || doc.type === 'STOLEN')) {
        await db.collection('assetItems').doc(doc.itemId).set({ status: 'LOST', updatedAt: now }, { merge: true }).catch(() => {});
      }
      await writeAuditLog(req.user!, 'asset.incident_created', 'assetIncidents', ref.id, null, doc);
      res.status(201).json({ id: ref.id, ...doc });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/incidents/:id/decide', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canEdit && !f.canApprove && !f.canCharge) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const ref = db.collection('assetIncidents').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const cur = snap.data()!;
      const outcome = String(req.body?.outcome || 'REPAIR'); // WRITE_OFF | REPAIR | CHARGE_EMPLOYEE | INSURANCE_CLAIM
      const chargeAmount = Number(req.body?.chargeAmount ?? cur.estimatedAmount ?? 0);
      const now = new Date().toISOString();
      await ref.set({ status: 'RESOLVED', outcome, investigationNotes: String(req.body?.investigationNotes || cur.investigationNotes || ''), updatedAt: now }, { merge: true });

      let chargeId = '';
      if (outcome === 'CHARGE_EMPLOYEE') {
        const chRef = await db.collection('assetCharges').add({
          incidentId: ref.id,
          itemId: cur.itemId || '',
          assetTag: cur.assetTag || '',
          empId: cur.empId || '',
          amount: chargeAmount,
          currency: 'EGP',
          reason: cur.description || cur.type,
          status: 'PROPOSED',
          consentRequired: true,
          createdBy: req.user!.email,
          createdAt: now,
          updatedAt: now,
        });
        chargeId = chRef.id;
      }
      await writeAuditLog(req.user!, 'asset.incident_decided', 'assetIncidents', ref.id, cur, { outcome, chargeId });
      res.json({ ok: true, outcome, chargeId });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/charges/:id/decide', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const ref = db.collection('assetCharges').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const cur = snap.data()!;
      const next = String(req.body?.status || '');
      const allowed = ['HR_REVIEW', 'EMPLOYEE_ACK', 'DISPUTED', 'FINANCE', 'SENT_TO_PAYROLL', 'CANCELLED'];
      if (!allowed.includes(next)) {
        res.status(400).json({ error: 'INVALID_STATUS' });
        return;
      }
      if (next === 'FINANCE' || next === 'SENT_TO_PAYROLL') {
        if (!f.canCharge && !f.isFinance && !f.isSuper) {
          res.status(403).json({ error: 'FORBIDDEN' });
          return;
        }
      }
      const now = new Date().toISOString();
      await ref.set({ status: next, note: String(req.body?.note || ''), updatedAt: now }, { merge: true });
      if (next === 'SENT_TO_PAYROLL') {
        // TODO: Payroll deduction request hook
        await emitAssetEvent(db, 'payroll.deduction_requested', { chargeId: ref.id, empId: cur.empId, amount: cur.amount, currency: 'EGP' }, dispatchWebhook);
      }
      await writeAuditLog(req.user!, 'asset.charge_decided', 'assetCharges', ref.id, cur, { status: next });
      res.json({ ok: true, status: next });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- MAINTENANCE & CALIBRATION ---
  app.get('/api/assets/maintenance', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const snap = await db.collection('assetMaintenance').get();
      res.json({ records: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/maintenance', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canCreate && !f.canEdit) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const b = req.body || {};
      const now = new Date().toISOString();
      const doc = {
        itemId: String(b.itemId || ''),
        assetTag: String(b.assetTag || ''),
        itemName: String(b.itemName || ''),
        type: String(b.type || 'CALIBRATION'), // CALIBRATION | INSPECTION | REPAIR | WARRANTY
        vendorId: String(b.vendorId || ''),
        dueDate: String(b.dueDate || now.slice(0, 10)),
        status: String(b.status || 'SCHEDULED'),
        cost: Number(b.cost || 0),
        notes: String(b.notes || ''),
        createdAt: now,
        updatedAt: now,
      };
      const ref = await db.collection('assetMaintenance').add(doc);
      await writeAuditLog(req.user!, 'asset.maintenance_created', 'assetMaintenance', ref.id, null, doc);
      res.status(201).json({ id: ref.id, ...doc });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/assets/maintenance/:id', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canEdit) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const ref = db.collection('assetMaintenance').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const now = new Date().toISOString();
      const updates: AnyDoc = { status: String(req.body?.status || 'COMPLETED'), updatedAt: now };
      if (req.body?.nextDueDate && snap.data()?.itemId) {
        await db.collection('assetItems').doc(String(snap.data()!.itemId)).set({ calibrationDue: String(req.body.nextDueDate), updatedAt: now }, { merge: true }).catch(() => {});
      }
      await ref.set(updates, { merge: true });
      res.json({ ok: true, ...updates });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- AUDITS & CUSTODY CONFIRMATION CAMPAIGNS ---
  app.get('/api/assets/audits', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const snap = await db.collection('assetAudits').get();
      res.json({ audits: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/audits', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.canCreate) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const b = req.body || {};
      const now = new Date().toISOString();
      const doc = {
        name: String(b.name || 'Site Stocktake'),
        kind: String(b.kind || 'STOCKTAKE'), // STOCKTAKE | CUSTODY_CONFIRMATION
        locationId: String(b.locationId || 'loc_nac_b'),
        status: 'OPEN',
        lines: [],
        createdBy: req.user!.email,
        createdAt: now,
        updatedAt: now,
      };
      const ref = await db.collection('assetAudits').add(doc);
      res.status(201).json({ id: ref.id, ...doc });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/assets/audits/:id/line', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const ref = db.collection('assetAudits').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'NOT_FOUND' });
        return;
      }
      const cur = snap.data()!;
      const line = {
        assetTag: String(req.body?.assetTag || ''),
        result: String(req.body?.result || 'FOUND'), // FOUND | MISSING | WRONG_LOCATION | CONFIRMED
        note: String(req.body?.note || ''),
        by: req.user!.email,
        at: new Date().toISOString(),
      };
      const lines = [...(Array.isArray(cur.lines) ? cur.lines : []), line];
      await ref.set({ lines, updatedAt: new Date().toISOString() }, { merge: true });
      res.json({ ok: true, line, totalLines: lines.length });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- REPORTS ---
  app.get('/api/assets/reports', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const [itemsSnap, custSnap, stockSnap, incSnap, auditsSnap] = await Promise.all([
        db.collection('assetItems').get(),
        db.collection('assetCustody').get(),
        db.collection('assetStock').get(),
        db.collection('assetIncidents').get(),
        db.collection('assetAudits').get(),
      ]);
      const items = itemsSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as AnyDoc[];
      const today = new Date().toISOString().slice(0, 10);
      const nowMs = Date.now();
      const depreciation = f.canValue
        ? items.map((it) => {
            const cost = Number(it.cost || 0);
            const monthsElapsed = Math.max(0, Math.floor((nowMs - new Date(it.purchaseDate || today).getTime()) / (30 * 86400_000)));
            const life = 48;
            const monthly = Math.round(cost / life);
            const bookValue = Math.max(0, cost - monthly * monthsElapsed);
            return { assetTag: it.assetTag, name: it.name, cost, monthlyDep: monthly, bookValue };
          })
        : [];
      const overdue = custSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((c: AnyDoc) => c.status === 'ACTIVE' && c.dueReturnAt && c.dueReturnAt < today);
      const lowStock = stockSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((s: AnyDoc) => Number(s.qty || 0) <= Number(s.minQty || 0));
      const varianceLines = auditsSnap.docs.flatMap((d) =>
        (d.data().lines || []).filter((l: AnyDoc) => l.result === 'MISSING' || l.result === 'WRONG_LOCATION')
      );
      res.json({
        canValue: f.canValue,
        totalItems: items.length,
        depreciation,
        overdue,
        lowStock,
        incidentCount: incSnap.size,
        varianceLines,
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- SCHEDULED REMINDERS ---
  app.post('/api/assets/scheduled/run', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      if (!f.isSuper && !f.isHr) {
        res.status(403).json({ error: 'FORBIDDEN' });
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      const in30 = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
      const [custSnap, itemsSnap, stockSnap] = await Promise.all([
        db.collection('assetCustody').get(),
        db.collection('assetItems').get(),
        db.collection('assetStock').get(),
      ]);
      const overdueReturns = custSnap.docs.filter((d) => d.data().status === 'ACTIVE' && d.data().dueReturnAt && d.data().dueReturnAt < today).length;
      const calibrationReminders = itemsSnap.docs.filter((d) => d.data().calibrationDue && d.data().calibrationDue <= in30).length;
      const warrantyReminders = itemsSnap.docs.filter((d) => d.data().warrantyEnd && d.data().warrantyEnd <= in30).length;
      const ppeLowStock = stockSnap.docs.filter((d) => Number(d.data().qty || 0) <= Number(d.data().minQty || 0)).length;
      const summary = { overdueReturns, calibrationReminders, warrantyReminders, ppeLowStock, ranAt: new Date().toISOString() };
      await emitAssetEvent(db, 'assets.scheduled_reminders', summary, dispatchWebhook);
      res.json({ ok: true, ...summary });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- EVENTS LOG ---
  app.get('/api/assets/events', requireAuth, async (req, res) => {
    try {
      const f = ensureView(req, res);
      if (!f) return;
      const snap = await db.collection('assetEvents').limit(50).get();
      res.json({ events: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch (err) {
      handleServerError(res, err);
    }
  });
}
