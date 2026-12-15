import type { Express, Request, Response, RequestHandler } from 'express';
import crypto from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';

type AnyDoc = Record<string, any>;

export interface HelpdeskRouteDeps {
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
}

const DEFAULT_HELP_SETTINGS = {
  businessDays: [6, 0, 1, 2, 3, 4], // Sat–Thu (Friday = 5 rest day)
  workStart: '09:00',
  workEnd: '17:00',
  timezone: 'Africa/Cairo',
  autoCloseDays: 10,
  allowAdminExtendAutoClose: true,
  companyNameEn: 'Al-Binaa Construction Group',
  companyNameAr: 'مجموعة البناء للمقاولات',
  signatoryNameEn: 'HR Director',
  signatoryNameAr: 'مدير الموارد البشرية',
  signatoryTitleEn: 'Human Resources Department',
  signatoryTitleAr: 'إدارة الموارد البشرية',
  signatureDataUrl: '',
  stampDataUrl: '',
  holidays: ['2026-01-01', '2026-01-07', '2026-04-25', '2026-05-01'],
  patternAlertThreshold: 4,
};

const DEFAULT_HELP_QUEUES = [
  { id: 'q_hr_general', nameEn: 'HR General Support', nameAr: 'الدعم العام للموارد البشرية', assignmentRule: 'ROUND_ROBIN', agentIds: [], active: true },
  { id: 'q_letters', nameEn: 'Letters & Certificates', nameAr: 'الخطابات والشهادات', assignmentRule: 'ROUND_ROBIN', agentIds: [], active: true },
  { id: 'q_payroll_qs', nameEn: 'Payroll Inquiries', nameAr: 'استفسارات الرواتب', assignmentRule: 'LOWEST_LOAD', agentIds: [], active: true },
  { id: 'q_services', nameEn: 'Admin & Site Services', nameAr: 'الخدمات الإدارية والمواقع', assignmentRule: 'LOWEST_LOAD', agentIds: [], active: true },
  { id: 'q_confidential', nameEn: 'Confidential Ethics Desk', nameAr: 'مكتب الشكاوى السرية', assignmentRule: 'MANUAL', agentIds: [], active: true },
];

const DEFAULT_HELP_CATEGORIES = [
  { id: 'cat_general', code: 'GENERAL', kind: 'TICKET', nameEn: 'General HR Inquiry', nameAr: 'استفسار عام للموارد البشرية', queueId: 'q_hr_general', defaultPriority: 'NORMAL', requiresApproval: false, confidential: false, salaryRelated: false, active: true },
  { id: 'cat_payroll', code: 'PAYROLL', kind: 'TICKET', nameEn: 'Salary & Deductions', nameAr: 'الرواتب والاستقطاعات', queueId: 'q_payroll_qs', defaultPriority: 'HIGH', requiresApproval: false, confidential: false, salaryRelated: true, active: true },
  { id: 'cat_attendance', code: 'ATTENDANCE', kind: 'TICKET', nameEn: 'Attendance & Shifts', nameAr: 'الحضور والورديات', queueId: 'q_hr_general', defaultPriority: 'NORMAL', requiresApproval: false, confidential: false, salaryRelated: false, active: true },
  { id: 'cat_letter', code: 'LETTER', kind: 'LETTER', nameEn: 'Official HR Letter', nameAr: 'خطاب رسمي من الموارد البشرية', queueId: 'q_letters', defaultPriority: 'NORMAL', requiresApproval: false, confidential: false, salaryRelated: false, active: true },
  { id: 'cat_service', code: 'SERVICE', kind: 'SERVICE', nameEn: 'Site & Admin Service', nameAr: 'خدمة إدارية أو موقع', queueId: 'q_services', defaultPriority: 'NORMAL', requiresApproval: true, confidential: false, salaryRelated: false, active: true },
  { id: 'cat_data_change', code: 'DATA_CHANGE', kind: 'DATA_CHANGE', nameEn: 'Personal Data Change', nameAr: 'تعديل بيانات شخصية', queueId: 'q_hr_general', defaultPriority: 'NORMAL', requiresApproval: true, confidential: false, salaryRelated: false, active: true },
  { id: 'cat_grievance', code: 'GRIEVANCE', kind: 'GRIEVANCE', nameEn: 'Grievance / Complaint', nameAr: 'شكوى أو تظلم', queueId: 'q_confidential', defaultPriority: 'HIGH', requiresApproval: false, confidential: true, salaryRelated: false, active: true },
];

const DEFAULT_HELP_SLA = [
  { id: 'sla_low', priority: 'LOW', firstResponseMinutes: 480, resolutionMinutes: 2400, active: true },
  { id: 'sla_normal', priority: 'NORMAL', firstResponseMinutes: 240, resolutionMinutes: 1440, active: true },
  { id: 'sla_high', priority: 'HIGH', firstResponseMinutes: 120, resolutionMinutes: 480, active: true },
  { id: 'sla_urgent', priority: 'URGENT', firstResponseMinutes: 30, resolutionMinutes: 240, active: true },
];

const DEFAULT_LETTER_TYPES = [
  { id: 'ltr_emp_verify', code: 'EMP_VERIFY', nameEn: 'Employment Verification', nameAr: 'شهادة تعريف بالعمل', includesSalary: false, autoApprove: true, active: true },
  { id: 'ltr_salary', code: 'SALARY_CERT', nameEn: 'Salary Certificate', nameAr: 'شهادة راتب', includesSalary: true, autoApprove: false, active: true },
  { id: 'ltr_experience', code: 'EXPERIENCE', nameEn: 'Experience Certificate', nameAr: 'شهادة خبرة', includesSalary: false, autoApprove: false, active: true },
  { id: 'ltr_noc', code: 'NOC', nameEn: 'No Objection Certificate (NOC)', nameAr: 'شهادة عدم ممانعة', includesSalary: false, autoApprove: true, active: true },
  { id: 'ltr_bank', code: 'BANK', nameEn: 'Bank Introduction Letter', nameAr: 'خطاب موجه للبنك', includesSalary: true, autoApprove: false, active: true },
  { id: 'ltr_visa', code: 'VISA', nameEn: 'Embassy / Visa Support Letter', nameAr: 'خطاب سفارة / تأشيرة', includesSalary: false, autoApprove: false, active: true },
  { id: 'ltr_site_access', code: 'SITE_ACCESS', nameEn: 'Site Access Authorization', nameAr: 'تصريح دخول موقع', includesSalary: false, autoApprove: true, active: true },
];

const DEFAULT_LETTER_TEMPLATES = [
  {
    id: 'ltpl_emp_verify_ar',
    letterTypeId: 'ltr_emp_verify',
    lang: 'AR',
    titleEn: 'Employment Verification (AR)',
    titleAr: 'شهادة تعريف بالعمل (عربي)',
    body: 'تشهد {{companyNameAr}} بأن السيد/السيدة {{employeeNameAr}} (رقم وظيفي: {{empNo}}) يعمل لدينا بوظيفة {{jobTitle}} بإدارة {{department}} منذ تاريخ {{hireDate}} وما زال على رأس العمل حتى تاريخ إصدار هذه الشهادة.\n\nوقد أُعطيت له/لها هذه الشهادة بناءً على طلبه/طلبها لتقديمها إلى: {{addressee}}، دون أدنى مسؤولية على الشركة تجاه الغير.',
    active: true,
  },
  {
    id: 'ltpl_emp_verify_bi',
    letterTypeId: 'ltr_emp_verify',
    lang: 'BILINGUAL',
    titleEn: 'Employment Verification (Bilingual)',
    titleAr: 'شهادة تعريف بالعمل (عربي / إنجليزي)',
    body: 'To Whom It May Concern / إلى من يهمه الأمر:\n\nThis is to certify that {{employeeNameEn}} ({{employeeNameAr}}), Employee No. {{empNo}}, is currently employed with {{companyNameEn}} as {{jobTitle}} in {{department}} since {{hireDate}}.\n\nتشهد {{companyNameAr}} بأن المذكور أعلاه يعمل لدينا بوظيفة {{jobTitle}} منذ {{hireDate}} وما زال على رأس العمل حتى تاريخه.\n\nAddressed to / موجهة إلى: {{addressee}}.',
    active: true,
  },
  {
    id: 'ltpl_salary_ar',
    letterTypeId: 'ltr_salary',
    lang: 'AR',
    titleEn: 'Salary Certificate (AR)',
    titleAr: 'شهادة مفردات راتب (عربي)',
    body: 'تشهد {{companyNameAr}} بأن السيد/السيدة {{employeeNameAr}} (رقم وظيفي: {{empNo}}) يعمل لدينا بوظيفة {{jobTitle}} منذ تاريخ {{hireDate}}، ويتقاضى راتباً شهرياً إجمالياً قدره {{grossSalary}} {{currency}}.\n\nأُصدرت هذه الشهادة بناءً على طلب الموظف لتقديمها إلى: {{addressee}}.',
    active: true,
  },
  {
    id: 'ltpl_site_access_bi',
    letterTypeId: 'ltr_site_access',
    lang: 'BILINGUAL',
    titleEn: 'Site Access Letter (Bilingual)',
    titleAr: 'تصريح دخول موقع (ثنائي اللغة)',
    body: 'Site Access Authorization / تصريح دخول موقع:\n\nPlease allow {{employeeNameEn}} ({{employeeNameAr}}), ID/Emp No: {{empNo}}, role: {{jobTitle}}, access to the designated project site as requested for {{addressee}}.\n\nيرجى السماح للمذكور أعلاه بدخول موقع المشروع المعتمد.',
    active: true,
  },
];

const DEFAULT_SERVICES = [
  { id: 'srv_badge', code: 'ID_BADGE', nameEn: 'Company ID / Site Badge', nameAr: 'بطاقة هوية / تصريح موقع', queueId: 'q_services', slaDays: 2, requiresApproval: false, active: true },
  { id: 'srv_ppe', code: 'PPE_UNIFORM', nameEn: 'Uniform / PPE Size Change', nameAr: 'تغيير مقاس الزي / مهمات السلامة', queueId: 'q_services', slaDays: 3, requiresApproval: false, active: true },
  { id: 'srv_sim', code: 'COMPANY_SIM', nameEn: 'Company SIM / Line Request', nameAr: 'طلب شريحة اتصال عمل', queueId: 'q_services', slaDays: 3, requiresApproval: true, active: true },
  { id: 'srv_housing', code: 'CAMP_HOUSING', nameEn: 'Camp / Accommodation Issue', nameAr: 'مشكلة سكن / مخيم موقع', queueId: 'q_services', slaDays: 2, requiresApproval: false, active: true },
  { id: 'srv_transport', code: 'TRANSPORT', nameEn: 'Site Transport Request', nameAr: 'طلب مواصلات موقع', queueId: 'q_services', slaDays: 2, requiresApproval: true, active: true },
];

const DEFAULT_ARTICLES = [
  {
    id: 'kb_letter_how',
    categoryId: 'cat_letter',
    titleEn: 'How to request an Employment Verification Letter',
    titleAr: 'كيف تطلب شهادة تعريف بالعمل',
    bodyEn: 'Open Helpdesk > Letters & Certificates, choose Employment Verification, enter the addressee name, and submit. Routine verification letters are issued immediately with a QR code.',
    bodyAr: 'افتح خدمات الموارد البشرية > الخطابات والشهادات، اختر شهادة تعريف بالعمل، أدخل اسم الجهة الموجه إليها الخطاب، ثم أرسل الطلب. يتم إصدار الشهادات الاعتيادية فوراً مع رمز تحقق QR.',
    tags: ['letter', 'certificate', 'خطاب', 'شهادة', 'تعريف'],
    helpfulYes: 14,
    helpfulNo: 1,
    published: true,
  },
  {
    id: 'kb_payroll_date',
    categoryId: 'cat_payroll',
    titleEn: 'When are monthly salaries transferred?',
    titleAr: 'متى يتم صرف الرواتب الشهرية؟',
    bodyEn: 'Salaries are processed on the 28th of each month. If you notice a missing allowance or overtime discrepancy, open a Payroll Inquiry ticket with the month and site code.',
    bodyAr: 'يتم تحويل الرواتب يوم 28 من كل شهر. في حال وجود فرق في البدلات أو الساعات الإضافية يرجى فتح تذكرة استفسار رواتب مع ذكر الشهر وكود الموقع.',
    tags: ['salary', 'payroll', 'overtime', 'راتب', 'مرتب', 'إضافي'],
    helpfulYes: 22,
    helpfulNo: 2,
    published: true,
  },
  {
    id: 'kb_ppe',
    categoryId: 'cat_service',
    titleEn: 'Replacing damaged PPE or safety boots',
    titleAr: 'استبدال مهمات السلامة أو أحذية الأمان التالفة',
    bodyEn: 'Submit an Internal Service Request for Uniform / PPE Size Change and attach a quick photo of the item. Site HR Desk can also log this on your behalf.',
    bodyAr: 'قدم طلب خدمة داخلية لتغيير الزي أو مهمات السلامة مع إرفاق صورة سريعة. يمكن لمكتب موارد بشرية الموقع تقديم الطلب نيابةً عنك.',
    tags: ['ppe', 'boots', 'uniform', 'helmet', 'خوذة', 'حذاء', 'سلامة'],
    helpfulYes: 9,
    helpfulNo: 0,
    published: true,
  },
  {
    id: 'kb_grievance',
    categoryId: 'cat_grievance',
    titleEn: 'How anonymous grievances protect your privacy',
    titleAr: 'كيف تحمي الشكاوى المجهولة خصوصيتك',
    bodyEn: 'When you choose Anonymous mode, the system does not store your name, employee ID, or user account. Save the generated receipt number and private PIN to check status and reply securely.',
    bodyAr: 'عند اختيار الوضع المجهول لا يقوم النظام بتخزين اسمك أو رقمك الوظيفي أو حسابك. احتفظ برقم الإيصال والرمز السري لمتابعة الحالة والرد بأمان.',
    tags: ['grievance', 'anonymous', 'complaint', 'شكوى', 'مجهول', 'سرية'],
    helpfulYes: 18,
    helpfulNo: 0,
    published: true,
  },
];

const DEFAULT_CANNED_REPLIES = [
  {
    id: 'can_received',
    titleEn: 'Request Received',
    titleAr: 'تم استلام الطلب',
    bodyEn: 'Dear {{employeeName}}, we have received your request {{refNo}} and our team is reviewing it.',
    bodyAr: 'عزيزي {{employeeName}}، تم استلام طلبك رقم {{refNo}} وجارٍ مراجعته من قِبل الفريق المختص.',
    active: true,
  },
  {
    id: 'can_need_info',
    titleEn: 'Need More Details',
    titleAr: 'مطلوب تفاصيل إضافية',
    bodyEn: 'Please provide the requested supporting document or clarification so we can continue processing {{refNo}}. SLA timer is paused while waiting.',
    bodyAr: 'يرجى تزويدنا بالمستند أو التوضيح المطلوب لاستكمال معالجة الطلب رقم {{refNo}}. تم إيقاف عداد SLA مؤقتاً لحين الرد.',
    active: true,
  },
  {
    id: 'can_resolved',
    titleEn: 'Issue Resolved',
    titleAr: 'تم حل الطلب',
    bodyEn: 'Your request {{refNo}} has been completed. If you need anything else, you may reopen it within the auto-close window or rate our service.',
    bodyAr: 'تم تنفيذ طلبك رقم {{refNo}}. في حال وجود أي استفسار إضافي يمكنك إعادة فتحه خلال فترة الإغلاق التلقائي أو تقييم الخدمة.',
    active: true,
  },
];

const DEFAULT_ANNOUNCEMENTS = [
  {
    id: 'ann_welcome',
    titleEn: 'New HR Helpdesk & Instant Letters',
    titleAr: 'إطلاق مكتب خدمة الموارد البشرية والخطابات الفورية',
    bodyEn: 'You can now submit HR inquiries, request official letters with QR verification, and report site service issues directly from your phone.',
    bodyAr: 'يمكنك الآن إرسال استفسارات الموارد البشرية وطلب الخطابات الرسمية المزودة برمز QR والإبلاغ عن طلبات المواقع مباشرة من هاتفك.',
    priority: 'NORMAL',
    readBy: [],
    active: true,
    createdAt: new Date().toISOString(),
  },
];

function nowIso() {
  return new Date().toISOString();
}

function hashPin(pin: string): string {
  return crypto.createHash('sha256').update(`hd_pin_v1:${pin}`).digest('hex');
}

function generatePin(): string {
  return String(crypto.randomInt(100000, 999999));
}

function generateVerifyCode(): string {
  return crypto.randomBytes(5).toString('hex').toUpperCase();
}

async function nextCounter(db: Firestore, prefix: 'HD' | 'LTR'): Promise<string> {
  const year = new Date().getFullYear();
  const ref = db.collection('counters').doc(`help_${prefix}_${year}`);
  const seq = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const current = snap.exists ? Number(snap.data()?.seq || 0) : 0;
    const next = current + 1;
    tx.set(ref, { seq: next, updatedAt: nowIso() }, { merge: true });
    return next;
  });
  return `${prefix}-${year}-${String(seq).padStart(6, '0')}`;
}

function parseHm(hm: string): number {
  const [h, m] = String(hm || '09:00').split(':').map((n) => Number(n) || 0);
  return h * 60 + m;
}

/**
 * Computes a due timestamp advancing only during business days/hours (Sat-Thu 09:00-17:00 default).
 */
function addBusinessMinutes(startDate: Date, minutesToAdd: number, settings: AnyDoc): Date {
  const businessDays: number[] = Array.isArray(settings.businessDays)
    ? settings.businessDays
    : [6, 0, 1, 2, 3, 4];
  const holidays = new Set<string>(Array.isArray(settings.holidays) ? settings.holidays : []);
  const startMin = parseHm(settings.workStart || '09:00');
  const endMin = parseHm(settings.workEnd || '17:00');
  const dailyMin = Math.max(60, endMin - startMin);

  let remaining = Math.max(1, Math.round(minutesToAdd));
  const cursor = new Date(startDate.getTime());

  // Safety bound to prevent infinite loops
  for (let guard = 0; guard < 180; guard += 1) {
    const ymd = cursor.toISOString().slice(0, 10);
    const dow = cursor.getUTCDay();
    const curMin = cursor.getUTCHours() * 60 + cursor.getUTCMinutes();

    if (!businessDays.includes(dow) || holidays.has(ymd)) {
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      cursor.setUTCHours(Math.floor(startMin / 60), startMin % 60, 0, 0);
      continue;
    }

    if (curMin < startMin) {
      cursor.setUTCHours(Math.floor(startMin / 60), startMin % 60, 0, 0);
    } else if (curMin >= endMin) {
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      cursor.setUTCHours(Math.floor(startMin / 60), startMin % 60, 0, 0);
      continue;
    }

    const activeMin = cursor.getUTCHours() * 60 + cursor.getUTCMinutes();
    const availToday = Math.max(0, Math.min(dailyMin, endMin - activeMin));
    if (remaining <= availToday) {
      cursor.setUTCMinutes(cursor.getUTCMinutes() + remaining);
      return cursor;
    }
    remaining -= availToday;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    cursor.setUTCHours(Math.floor(startMin / 60), startMin % 60, 0, 0);
  }
  return new Date(startDate.getTime() + minutesToAdd * 60000);
}

async function getHelpSettings(db: Firestore): Promise<AnyDoc> {
  const snap = await db.collection('helpSettings').doc('default').get();
  return snap.exists ? { ...DEFAULT_HELP_SETTINGS, ...(snap.data() as AnyDoc) } : { ...DEFAULT_HELP_SETTINGS };
}

function getHelpFlags(user: any) {
  const claims = user?.claims || user || {};
  const hp = claims?.perms?.helpdesk || {};
  const roleIds = Array.isArray(claims?.roleIds) ? claims.roleIds : [];
  const isSuper = roleIds.includes('super_admin');
  const isHrMgr = roleIds.includes('hr_manager');
  return {
    scope: String(hp.scope || 'own'),
    canViewAll: isSuper || isHrMgr || hp.scope === 'all',
    canApprove: Boolean(isSuper || isHrMgr || hp.approve),
    canEdit: Boolean(isSuper || isHrMgr || hp.edit),
    canExport: Boolean(isSuper || isHrMgr || hp.export),
    canConfidential: Boolean(isSuper || isHrMgr || hp.confidential),
    canSalary: Boolean(isSuper || isHrMgr || hp.salary),
  };
}

async function writeNotification(db: Firestore, empId: string, titleEn: string, titleAr: string, bodyEn: string, bodyAr: string, link: string) {
  if (!empId) return;
  try {
    const empSnap = await db.collection('employees').doc(empId).get();
    const userId = empSnap.exists ? String(empSnap.data()?.userId || '') : '';
    if (!userId) return;
    await db.collection('notifications').add({
      userId,
      titleEn,
      titleAr,
      bodyEn,
      bodyAr,
      link,
      read: false,
      createdAt: nowIso(),
    });
  } catch {
    // Non-blocking notification
  }
}

export async function closeOpenHelpRequestsForEmployee(
  db: Firestore,
  empId: string,
  reason: string
): Promise<number> {
  if (!empId) return 0;
  const openStatuses = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_EMPLOYEE', 'PENDING_APPROVAL', 'REOPENED'];
  const snap = await db.collection('helpRequests').where('requesterEmpId', '==', empId).get();
  let closedCount = 0;
  const batch = db.batch();
  for (const doc of snap.docs) {
    const data = doc.data() as AnyDoc;
    if (openStatuses.includes(String(data.status || ''))) {
      batch.update(doc.ref, {
        status: 'CLOSED',
        closedAt: nowIso(),
        closeReason: `Auto-closed on termination: ${reason}`,
        updatedAt: nowIso(),
      });
      closedCount += 1;
    }
  }
  if (closedCount > 0) await batch.commit();
  return closedCount;
}

const verifyRateMap = new Map<string, { count: number; resetAt: number }>();

function interpolateTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) => vars[k] ?? '');
}

async function seedHelpdeskCollections(db: Firestore) {
  const settingsRef = db.collection('helpSettings').doc('default');
  if (!(await settingsRef.get()).exists) {
    await settingsRef.set(DEFAULT_HELP_SETTINGS);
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
  await seedList('helpQueues', DEFAULT_HELP_QUEUES);
  await seedList('helpCategories', DEFAULT_HELP_CATEGORIES);
  await seedList('helpSlaPolicies', DEFAULT_HELP_SLA);
  await seedList('helpLetterTypes', DEFAULT_LETTER_TYPES);
  await seedList('helpLetterTemplates', DEFAULT_LETTER_TEMPLATES);
  await seedList('helpServices', DEFAULT_SERVICES);
  await seedList('helpArticles', DEFAULT_ARTICLES);
  await seedList('helpCannedReplies', DEFAULT_CANNED_REPLIES);
  await seedList('helpAnnouncements', DEFAULT_ANNOUNCEMENTS);
}

export function registerHelpdeskRoutes(app: Express, deps: HelpdeskRouteDeps) {
  const { db, requireAuth, requireModulePerm, writeAuditLog, handleServerError } = deps;

  // Ensure starter helpdesk config exists on boot (non-blocking)
  void seedHelpdeskCollections(db).catch(() => {});

  // --- PUBLIC LETTER VERIFICATION (rate-limited, minimal fields only) ---
  app.get('/api/help/verify/:refNo/:code', async (req: Request, res: Response) => {
    try {
      const ip = String(req.ip || req.headers['x-forwarded-for'] || 'unknown');
      const now = Date.now();
      const bucket = verifyRateMap.get(ip) || { count: 0, resetAt: now + 60_000 };
      if (now > bucket.resetAt) {
        bucket.count = 0;
        bucket.resetAt = now + 60_000;
      }
      bucket.count += 1;
      verifyRateMap.set(ip, bucket);
      if (bucket.count > 30) {
        res.status(429).json({ valid: false, error: 'Too many verification attempts. Please wait a minute.' });
        return;
      }

      const refNo = String(req.params.refNo || '').trim().toUpperCase();
      const code = String(req.params.code || '').trim().toUpperCase();
      const snap = await db.collection('helpLetters').where('refNo', '==', refNo).limit(1).get();
      if (snap.empty) {
        res.json({ valid: false, status: 'NOT_FOUND' });
        return;
      }
      const data = snap.docs[0].data() as AnyDoc;
      const matches = String(data.verifyCode || '').toUpperCase() === code;
      if (!matches) {
        res.json({ valid: false, status: 'INVALID_CODE' });
        return;
      }
      const isIssued = data.status === 'ISSUED';
      res.json({
        valid: isIssued,
        status: String(data.status || 'INVALID'),
        refNo: String(data.refNo || ''),
        employeeName: String(data.employeeNameEn || data.employeeNameAr || ''),
        employeeNameAr: String(data.employeeNameAr || ''),
        issueDate: String(data.issuedAt || ''),
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- ANONYMOUS GRIEVANCE SUBMISSION (Zero identity stored) ---
  app.post('/api/help/grievances/anonymous', async (req: Request, res: Response) => {
    try {
      const { subject, description, siteId, categoryTopic } = req.body || {};
      if (!subject || !description) {
        res.status(400).json({ error: 'Subject and description are required.' });
        return;
      }
      const refNo = await nextCounter(db, 'HD');
      const pin = generatePin();
      const settings = await getHelpSettings(db);
      const dueAt = addBusinessMinutes(new Date(), 480, settings).toISOString();
      const createdAt = nowIso();

      const docRef = await db.collection('helpRequests').add({
        refNo,
        kind: 'GRIEVANCE',
        categoryId: 'cat_grievance',
        queueId: 'q_confidential',
        subject: String(subject).slice(0, 160),
        description: String(description).slice(0, 4000),
        priority: 'HIGH',
        status: 'NEW',
        isAnonymous: true,
        pinHash: hashPin(pin),
        // Explicitly store ZERO requester identity fields
        requesterEmpId: '',
        requesterName: 'Anonymous',
        requesterDeptId: '',
        siteId: String(siteId || ''),
        payload: { categoryTopic: String(categoryTopic || 'General Ethics / Grievance') },
        slaDueAt: dueAt,
        slaFirstResponseDueAt: addBusinessMinutes(new Date(), 120, settings).toISOString(),
        slaPaused: false,
        escalationLevel: 0,
        attachments: [],
        createdAt,
        updatedAt: createdAt,
      });

      res.status(201).json({
        id: docRef.id,
        refNo,
        pin,
        message: 'Anonymous grievance submitted. Save this receipt number and private PIN to track replies.',
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- ANONYMOUS GRIEVANCE TRACK BY RECEIPT + PIN ---
  app.post('/api/help/grievances/track', async (req: Request, res: Response) => {
    try {
      const refNo = String(req.body?.refNo || '').trim().toUpperCase();
      const pin = String(req.body?.pin || '').trim();
      if (!refNo || !pin) {
        res.status(400).json({ error: 'Receipt number and private PIN are required.' });
        return;
      }
      const snap = await db.collection('helpRequests').where('refNo', '==', refNo).limit(1).get();
      if (snap.empty) {
        res.status(404).json({ error: 'Grievance not found.' });
        return;
      }
      const doc = snap.docs[0];
      const data = doc.data() as AnyDoc;
      if (!data.isAnonymous || data.pinHash !== hashPin(pin)) {
        res.status(403).json({ error: 'Invalid receipt number or PIN.' });
        return;
      }
      const msgsSnap = await db.collection('helpMessages').where('requestId', '==', doc.id).get();
      const messages = msgsSnap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
        .filter((m) => m.visibility === 'PUBLIC')
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));

      res.json({
        request: {
          id: doc.id,
          refNo: data.refNo,
          subject: data.subject,
          description: data.description,
          status: data.status,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
          resolvedAt: data.resolvedAt || '',
        },
        messages,
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/help/grievances/track-reply', async (req: Request, res: Response) => {
    try {
      const refNo = String(req.body?.refNo || '').trim().toUpperCase();
      const pin = String(req.body?.pin || '').trim();
      const body = String(req.body?.body || '').trim();
      if (!refNo || !pin || !body) {
        res.status(400).json({ error: 'Receipt number, PIN, and message are required.' });
        return;
      }
      const snap = await db.collection('helpRequests').where('refNo', '==', refNo).limit(1).get();
      if (snap.empty) {
        res.status(404).json({ error: 'Grievance not found.' });
        return;
      }
      const doc = snap.docs[0];
      const data = doc.data() as AnyDoc;
      if (!data.isAnonymous || data.pinHash !== hashPin(pin)) {
        res.status(403).json({ error: 'Invalid receipt number or PIN.' });
        return;
      }
      const msg = {
        requestId: doc.id,
        senderName: 'Anonymous Reporter',
        senderEmpId: '',
        visibility: 'PUBLIC',
        body: body.slice(0, 3000),
        createdAt: nowIso(),
      };
      const mRef = await db.collection('helpMessages').add(msg);
      await doc.ref.update({ updatedAt: nowIso() });
      res.status(201).json({ id: mRef.id, ...msg });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- SEED ENDPOINT ---
  app.post('/api/help/seed', requireAuth, requireModulePerm('helpdesk', 'edit'), async (_req, res) => {
    try {
      await seedHelpdeskCollections(db);
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- SETTINGS ---
  app.get('/api/help/settings', requireAuth, requireModulePerm('helpdesk', 'view'), async (_req, res) => {
    try {
      res.json(await getHelpSettings(db));
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/help/settings', requireAuth, requireModulePerm('helpdesk', 'edit'), async (req, res) => {
    try {
      const before = await getHelpSettings(db);
      const allowed = [
        'businessDays', 'workStart', 'workEnd', 'timezone', 'autoCloseDays',
        'allowAdminExtendAutoClose', 'companyNameEn', 'companyNameAr',
        'signatoryNameEn', 'signatoryNameAr', 'signatoryTitleEn', 'signatoryTitleAr',
        'signatureDataUrl', 'stampDataUrl', 'holidays', 'patternAlertThreshold',
      ];
      const patch: AnyDoc = {};
      for (const k of allowed) {
        if (k in (req.body || {})) patch[k] = req.body[k];
      }
      if ('autoCloseDays' in patch) patch.autoCloseDays = Math.max(1, Math.min(90, Number(patch.autoCloseDays) || 10));
      patch.updatedAt = nowIso();
      await db.collection('helpSettings').doc('default').set({ ...before, ...patch }, { merge: true });
      await writeAuditLog(req.user!, 'helpdesk.settings.updated', 'helpSettings', 'default', before, patch);
      res.json({ ...before, ...patch });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- DASHBOARD ---
  app.get('/api/help/dashboard', requireAuth, requireModulePerm('helpdesk', 'view'), async (req, res) => {
    try {
      const flags = getHelpFlags(req.user);
      const myEmpId = String(req.user?.claims?.empId || '');
      const settings = await getHelpSettings(db);
      const [reqSnap, queuesSnap, catsSnap, annSnap] = await Promise.all([
        db.collection('helpRequests').get(),
        db.collection('helpQueues').get(),
        db.collection('helpCategories').get(),
        db.collection('helpAnnouncements').where('active', '==', true).get(),
      ]);

      const queues = queuesSnap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }));
      const allReqs = reqSnap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
        .filter((r) => {
          if (r.kind === 'GRIEVANCE' && !flags.canConfidential && r.requesterEmpId !== myEmpId) return false;
          if (!flags.canViewAll && r.requesterEmpId !== myEmpId && r.onBehalfByEmpId !== myEmpId) return false;
          return true;
        });

      const openStatuses = new Set(['NEW', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_EMPLOYEE', 'PENDING_APPROVAL', 'REOPENED']);
      const now = Date.now();
      const openReqs = allReqs.filter((r) => openStatuses.has(r.status));
      const slaAtRisk = openReqs.filter((r) => r.slaDueAt && !r.slaPaused && new Date(r.slaDueAt).getTime() > now && new Date(r.slaDueAt).getTime() - now < 2 * 3600 * 1000).length;
      const slaBreached = openReqs.filter((r) => r.slaDueAt && !r.slaPaused && new Date(r.slaDueAt).getTime() <= now).length;
      const myAssigned = openReqs.filter((r) => r.assigneeEmpId === myEmpId).length;
      const waitingEmployee = openReqs.filter((r) => r.status === 'WAITING_EMPLOYEE').length;
      const pendingApproval = openReqs.filter((r) => r.status === 'PENDING_APPROVAL').length;

      const byQueue: Record<string, number> = {};
      for (const r of openReqs) {
        const qid = String(r.queueId || 'q_hr_general');
        byQueue[qid] = (byQueue[qid] || 0) + 1;
      }

      const rated = allReqs.filter((r) => typeof r.csatRating === 'number' && r.csatRating >= 1);
      const csatAvg = rated.length ? Number((rated.reduce((s, r) => s + Number(r.csatRating), 0) / rated.length).toFixed(2)) : 0;

      const bySiteCat = new Map<string, { siteId: string; categoryId: string; count: number }>();
      for (const r of allReqs) {
        if (r.siteId && r.categoryId) {
          const key = `${r.siteId}::${r.categoryId}`;
          const prev = bySiteCat.get(key) || { siteId: r.siteId, categoryId: r.categoryId, count: 0 };
          prev.count += 1;
          bySiteCat.set(key, prev);
        }
      }
      const threshold = Number(settings.patternAlertThreshold || 4);
      const patternAlerts = Array.from(bySiteCat.values()).filter((p) => p.count >= threshold);

      const catMap = new Map(catsSnap.docs.map((d) => [d.id, d.data() as AnyDoc]));
      const byCategory: Record<string, number> = {};
      for (const r of allReqs) {
        const c = catMap.get(r.categoryId);
        const label = c ? String(c.nameEn) : String(r.categoryId || 'Other');
        byCategory[label] = (byCategory[label] || 0) + 1;
      }
      const topIssues = Object.entries(byCategory)
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      res.json({
        kpis: {
          openCount: openReqs.length,
          slaAtRisk,
          slaBreached,
          myAssigned,
          waitingEmployee,
          pendingApproval,
          csatAvg,
          csatCount: rated.length,
        },
        byQueue: queues.map((q) => ({ id: q.id, nameEn: q.nameEn, nameAr: q.nameAr, count: byQueue[q.id] || 0 })),
        topIssues,
        patternAlerts,
        announcements: annSnap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) })).slice(0, 3),
        autoCloseDays: Number(settings.autoCloseDays || 10),
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- GENERIC CONFIG CRUD HELPERS ---
  const registerConfigCrud = (pathSeg: string, collection: string) => {
    app.get(`/api/help/${pathSeg}`, requireAuth, requireModulePerm('helpdesk', 'view'), async (_req, res) => {
      try {
        const snap = await db.collection(collection).get();
        res.json(snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) })));
      } catch (err) {
        handleServerError(res, err);
      }
    });
    app.post(`/api/help/${pathSeg}`, requireAuth, requireModulePerm('helpdesk', 'edit'), async (req, res) => {
      try {
        const body = req.body || {};
        const docRef = body.id ? db.collection(collection).doc(String(body.id)) : db.collection(collection).doc();
        const data = { ...body, id: docRef.id, updatedAt: nowIso() };
        await docRef.set(data, { merge: true });
        res.status(201).json(data);
      } catch (err) {
        handleServerError(res, err);
      }
    });
    app.patch(`/api/help/${pathSeg}/:id`, requireAuth, requireModulePerm('helpdesk', 'edit'), async (req, res) => {
      try {
        const ref = db.collection(collection).doc(String(req.params.id));
        const patch = { ...(req.body || {}), updatedAt: nowIso() };
        await ref.set(patch, { merge: true });
        const snap = await ref.get();
        res.json({ id: snap.id, ...(snap.data() as AnyDoc) });
      } catch (err) {
        handleServerError(res, err);
      }
    });
    app.delete(`/api/help/${pathSeg}/:id`, requireAuth, requireModulePerm('helpdesk', 'edit'), async (req, res) => {
      try {
        await db.collection(collection).doc(String(req.params.id)).delete();
        res.json({ ok: true });
      } catch (err) {
        handleServerError(res, err);
      }
    });
  };

  registerConfigCrud('categories', 'helpCategories');
  registerConfigCrud('queues', 'helpQueues');
  registerConfigCrud('sla', 'helpSlaPolicies');
  registerConfigCrud('letter-types', 'helpLetterTypes');
  registerConfigCrud('letter-templates', 'helpLetterTemplates');
  registerConfigCrud('services', 'helpServices');
  registerConfigCrud('articles', 'helpArticles');
  registerConfigCrud('canned', 'helpCannedReplies');
  registerConfigCrud('announcements', 'helpAnnouncements');

  app.post('/api/help/articles/:id/vote', requireAuth, requireModulePerm('helpdesk', 'view'), async (req, res) => {
    try {
      const ref = db.collection('helpArticles').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Article not found' });
        return;
      }
      const data = snap.data() as AnyDoc;
      const helpful = Boolean(req.body?.helpful);
      const patch = helpful
        ? { helpfulYes: Number(data.helpfulYes || 0) + 1 }
        : { helpfulNo: Number(data.helpfulNo || 0) + 1 };
      await ref.update(patch);
      res.json({ ok: true, ...patch });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/help/announcements/:id/read', requireAuth, requireModulePerm('helpdesk', 'view'), async (req, res) => {
    try {
      const ref = db.collection('helpAnnouncements').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Announcement not found' });
        return;
      }
      const data = snap.data() as AnyDoc;
      const uid = String(req.user?.uid || req.user?.claims?.empId || '');
      const readBy = Array.from(new Set([...(Array.isArray(data.readBy) ? data.readBy : []), uid].filter(Boolean)));
      await ref.update({ readBy });
      res.json({ ok: true, readBy });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- REQUESTS ---
  app.get('/api/help/requests', requireAuth, requireModulePerm('helpdesk', 'view'), async (req, res) => {
    try {
      const flags = getHelpFlags(req.user);
      const myEmpId = String(req.user?.claims?.empId || '');
      const { scope, kind, status, queueId, siteId, q } = req.query as Record<string, string>;

      const snap = await db.collection('helpRequests').get();
      let rows = snap.docs.map((d): AnyDoc => {
        const data = d.data() as AnyDoc;
        // Never expose pinHash to client
        const { pinHash: _omit, ...safe } = data;
        return { id: d.id, ...safe };
      });

      if (scope === 'my') {
        rows = rows.filter((r) => r.requesterEmpId === myEmpId || r.onBehalfByEmpId === myEmpId);
      } else {
        rows = rows.filter((r) => {
          if (r.kind === 'GRIEVANCE' && !flags.canConfidential && r.requesterEmpId !== myEmpId) return false;
          if (!flags.canViewAll && r.requesterEmpId !== myEmpId && r.onBehalfByEmpId !== myEmpId) return false;
          return true;
        });
      }

      if (kind) rows = rows.filter((r) => r.kind === kind);
      if (status) rows = rows.filter((r) => r.status === status);
      if (queueId) rows = rows.filter((r) => r.queueId === queueId);
      if (siteId) rows = rows.filter((r) => r.siteId === siteId);
      if (q) {
        const term = q.toLowerCase();
        rows = rows.filter(
          (r) =>
            String(r.refNo || '').toLowerCase().includes(term) ||
            String(r.subject || '').toLowerCase().includes(term) ||
            String(r.requesterName || '').toLowerCase().includes(term)
        );
      }

      rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      res.json(rows);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/help/requests', requireAuth, requireModulePerm('helpdesk', 'create'), async (req, res) => {
    try {
      const body = req.body || {};
      const kind = String(body.kind || 'TICKET');
      const subject = String(body.subject || '').trim();
      const description = String(body.description || '').trim();
      if (!subject) {
        res.status(400).json({ error: 'Subject is required.' });
        return;
      }
      const settings = await getHelpSettings(db);
      const catsSnap = await db.collection('helpCategories').get();
      const cat = catsSnap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) })).find((c) => c.id === body.categoryId || c.kind === kind);
      const priority = String(body.priority || cat?.defaultPriority || 'NORMAL');
      const slaSnap = await db.collection('helpSlaPolicies').where('priority', '==', priority).limit(1).get();
      const sla = slaSnap.empty ? { firstResponseMinutes: 240, resolutionMinutes: 1440 } : (slaSnap.docs[0].data() as AnyDoc);

      const isOnBehalf = Boolean(body.onBehalfEmpId || body.onBehalfWorkerName);
      const requesterEmpId = isOnBehalf ? String(body.onBehalfEmpId || '') : String(req.user?.claims?.empId || '');
      let requesterName = String(body.onBehalfWorkerName || req.user?.displayName || req.user?.email || 'Employee');
      let requesterDeptId = '';
      if (requesterEmpId) {
        const empSnap = await db.collection('employees').doc(requesterEmpId).get();
        if (empSnap.exists) {
          const ed = empSnap.data() as AnyDoc;
          requesterName = String(ed.nameEn || ed.nameAr || requesterName);
          requesterDeptId = String(ed.deptId || '');
        }
      }

      // Duplicate hint check (same requester + same category in last 48h)
      let possibleDuplicateRef = '';
      if (requesterEmpId && cat?.id) {
        const recent = await db.collection('helpRequests').where('requesterEmpId', '==', requesterEmpId).get();
        const cutoff = Date.now() - 48 * 3600 * 1000;
        const dup = recent.docs
          .map((d): AnyDoc => d.data() as AnyDoc)
          .find((r) => r.categoryId === cat.id && new Date(r.createdAt || 0).getTime() >= cutoff && r.status !== 'CLOSED');
        if (dup) possibleDuplicateRef = String(dup.refNo || '');
      }

      const refNo = await nextCounter(db, 'HD');
      const now = new Date();
      const docData: AnyDoc = {
        refNo,
        kind,
        categoryId: String(cat?.id || body.categoryId || 'cat_general'),
        queueId: String(body.queueId || cat?.queueId || 'q_hr_general'),
        subject: subject.slice(0, 180),
        description: description.slice(0, 4000),
        priority,
        status: cat?.requiresApproval || kind === 'DATA_CHANGE' ? 'PENDING_APPROVAL' : 'NEW',
        requesterEmpId,
        requesterName,
        requesterDeptId,
        siteId: String(body.siteId || ''),
        onBehalfByEmpId: isOnBehalf ? String(req.user?.claims?.empId || '') : '',
        onBehalfByName: isOnBehalf ? String(req.user?.displayName || req.user?.email || '') : '',
        payload: body.payload || {},
        attachments: Array.isArray(body.attachments) ? body.attachments.slice(0, 5) : [],
        slaFirstResponseDueAt: addBusinessMinutes(now, Number(sla.firstResponseMinutes || 240), settings).toISOString(),
        slaDueAt: addBusinessMinutes(now, Number(sla.resolutionMinutes || 1440), settings).toISOString(),
        slaPaused: false,
        escalationLevel: 0,
        possibleDuplicateRef,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };

      const ref = await db.collection('helpRequests').add(docData);
      await writeAuditLog(req.user!, 'helpdesk.request.created', 'helpRequests', ref.id, null, { refNo, kind, status: docData.status });
      res.status(201).json({ id: ref.id, ...docData });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.get('/api/help/requests/:id', requireAuth, requireModulePerm('helpdesk', 'view'), async (req, res) => {
    try {
      const flags = getHelpFlags(req.user);
      const myEmpId = String(req.user?.claims?.empId || '');
      const ref = db.collection('helpRequests').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }
      const data = snap.data() as AnyDoc;
      if (data.kind === 'GRIEVANCE' && !flags.canConfidential && data.requesterEmpId !== myEmpId) {
        res.status(403).json({ error: 'Confidential access required.' });
        return;
      }
      if (!flags.canViewAll && data.requesterEmpId !== myEmpId && data.onBehalfByEmpId !== myEmpId) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }

      const msgsSnap = await db.collection('helpMessages').where('requestId', '==', snap.id).get();
      const messages = msgsSnap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
        .filter((m) => (flags.canViewAll || flags.canConfidential ? true : m.visibility === 'PUBLIC'))
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));

      const { pinHash: _omit, ...safe } = data;
      res.json({ request: { id: snap.id, ...safe }, messages });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/help/requests/:id/message', requireAuth, requireModulePerm('helpdesk', 'view'), async (req, res) => {
    try {
      const flags = getHelpFlags(req.user);
      const myEmpId = String(req.user?.claims?.empId || '');
      const ref = db.collection('helpRequests').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }
      const data = snap.data() as AnyDoc;
      const bodyText = String(req.body?.body || '').trim();
      if (!bodyText) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }
      const requestedVis = String(req.body?.visibility || 'PUBLIC').toUpperCase();
      const visibility = requestedVis === 'INTERNAL' && (flags.canViewAll || flags.canConfidential) ? 'INTERNAL' : 'PUBLIC';

      const msg = {
        requestId: snap.id,
        senderEmpId: myEmpId,
        senderName: String(req.user?.displayName || req.user?.email || 'User'),
        visibility,
        body: bodyText.slice(0, 4000),
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments.slice(0, 3) : [],
        createdAt: nowIso(),
      };
      const mRef = await db.collection('helpMessages').add(msg);
      const updates: AnyDoc = { updatedAt: nowIso() };
      if (!data.firstRespondedAt && visibility === 'PUBLIC' && flags.canViewAll && data.requesterEmpId !== myEmpId) {
        updates.firstRespondedAt = nowIso();
      }
      if (data.status === 'WAITING_EMPLOYEE' && data.requesterEmpId === myEmpId) {
        updates.status = 'IN_PROGRESS';
        updates.slaPaused = false;
      }
      await ref.update(updates);
      if (visibility === 'PUBLIC' && data.requesterEmpId && data.requesterEmpId !== myEmpId) {
        void writeNotification(
          db,
          data.requesterEmpId,
          `New reply on ${data.refNo}`,
          `رد جديد على الطلب ${data.refNo}`,
          bodyText.slice(0, 120),
          bodyText.slice(0, 120),
          '/helpdesk/my'
        );
      }
      res.status(201).json({ id: mRef.id, ...msg });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/help/requests/:id/assign', requireAuth, requireModulePerm('helpdesk', 'edit'), async (req, res) => {
    try {
      const ref = db.collection('helpRequests').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }
      const patch = {
        assigneeEmpId: String(req.body?.assigneeEmpId || ''),
        assigneeName: String(req.body?.assigneeName || ''),
        queueId: String(req.body?.queueId || snap.data()?.queueId || 'q_hr_general'),
        status: snap.data()?.status === 'NEW' ? 'ASSIGNED' : snap.data()?.status,
        updatedAt: nowIso(),
      };
      await ref.update(patch);
      res.json({ ok: true, ...patch });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/help/requests/:id/status', requireAuth, requireModulePerm('helpdesk', 'view'), async (req, res) => {
    try {
      const flags = getHelpFlags(req.user);
      const ref = db.collection('helpRequests').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }
      const before = snap.data() as AnyDoc;
      const nextStatus = String(req.body?.status || '');
      const allowed = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_EMPLOYEE', 'PENDING_APPROVAL', 'RESOLVED', 'CLOSED', 'CANCELLED', 'REOPENED'];
      if (!allowed.includes(nextStatus)) {
        res.status(400).json({ error: 'Invalid status.' });
        return;
      }
      const isRequester = before.requesterEmpId === String(req.user?.claims?.empId || '');
      if (!flags.canEdit && !flags.canConfidential && !(isRequester && ['CANCELLED', 'REOPENED'].includes(nextStatus))) {
        res.status(403).json({ error: 'Forbidden to change status.' });
        return;
      }

      const settings = await getHelpSettings(db);
      const patch: AnyDoc = {
        status: nextStatus,
        updatedAt: nowIso(),
        slaPaused: nextStatus === 'WAITING_EMPLOYEE',
      };
      if (nextStatus === 'RESOLVED') {
        const days = Number(settings.autoCloseDays || 10);
        patch.resolvedAt = nowIso();
        patch.autoCloseAt = new Date(Date.now() + days * 86400_000).toISOString();
      }
      if (nextStatus === 'CLOSED') patch.closedAt = nowIso();
      if (nextStatus === 'REOPENED') {
        patch.autoCloseAt = '';
        patch.closedAt = '';
      }
      if (req.body?.note) patch.statusNote = String(req.body.note).slice(0, 500);

      await ref.update(patch);
      await writeAuditLog(req.user!, 'helpdesk.request.status', 'helpRequests', snap.id, { status: before.status }, { status: nextStatus });
      if (before.requesterEmpId && ['RESOLVED', 'WAITING_EMPLOYEE', 'CLOSED'].includes(nextStatus)) {
        void writeNotification(
          db,
          before.requesterEmpId,
          `Request ${before.refNo} is now ${nextStatus}`,
          `تحديث حالة الطلب ${before.refNo}: ${nextStatus}`,
          before.subject || '',
          before.subject || '',
          '/helpdesk/my'
        );
      }
      res.json({ ok: true, ...patch });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.patch('/api/help/requests/:id/extend-autoclose', requireAuth, requireModulePerm('helpdesk', 'edit'), async (req, res) => {
    try {
      const ref = db.collection('helpRequests').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }
      const data = snap.data() as AnyDoc;
      const extraDays = Math.max(1, Math.min(60, Number(req.body?.extraDays || 10)));
      const baseMs = data.autoCloseAt ? Math.max(Date.now(), new Date(data.autoCloseAt).getTime()) : Date.now();
      const newAutoCloseAt = new Date(baseMs + extraDays * 86400_000).toISOString();
      await ref.update({ autoCloseAt: newAutoCloseAt, updatedAt: nowIso() });
      await writeAuditLog(req.user!, 'helpdesk.request.autoclose_extended', 'helpRequests', snap.id, { autoCloseAt: data.autoCloseAt }, { autoCloseAt: newAutoCloseAt, extraDays });
      res.json({ ok: true, autoCloseAt: newAutoCloseAt });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/help/requests/:id/approve', requireAuth, requireModulePerm('helpdesk', 'approve'), async (req, res) => {
    try {
      const ref = db.collection('helpRequests').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }
      await ref.update({
        status: 'IN_PROGRESS',
        approvedBy: String(req.user?.displayName || req.user?.email || ''),
        approvedAt: nowIso(),
        updatedAt: nowIso(),
      });
      res.json({ ok: true, status: 'IN_PROGRESS' });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/help/requests/:id/reject', requireAuth, requireModulePerm('helpdesk', 'approve'), async (req, res) => {
    try {
      const reason = String(req.body?.reason || '').trim();
      if (!reason) {
        res.status(400).json({ error: 'Rejection reason is required.' });
        return;
      }
      const ref = db.collection('helpRequests').doc(String(req.params.id));
      await ref.update({
        status: 'CANCELLED',
        rejectionReason: reason,
        rejectedBy: String(req.user?.displayName || req.user?.email || ''),
        updatedAt: nowIso(),
      });
      res.json({ ok: true, status: 'CANCELLED' });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- APPLY DATA CHANGE ---
  app.post('/api/help/data-changes/:id/apply', requireAuth, requireModulePerm('helpdesk', 'approve'), async (req, res) => {
    try {
      const ref = db.collection('helpRequests').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Data change request not found.' });
        return;
      }
      const data = snap.data() as AnyDoc;
      if (data.kind !== 'DATA_CHANGE' || !data.requesterEmpId) {
        res.status(400).json({ error: 'Not a valid employee data change request.' });
        return;
      }
      const { field, newValue, targetCollection } = data.payload || {};
      const allowedPublic = ['phone', 'personalEmail', 'address', 'emergencyContactName', 'emergencyContactPhone'];
      const allowedPrivate = ['nationalId', 'bankAccount', 'iban', 'maritalStatus'];
      const isPrivate = targetCollection === 'employeesPrivate' || allowedPrivate.includes(String(field));
      const fieldKey = String(field || '');
      if (!isPrivate && !allowedPublic.includes(fieldKey)) {
        res.status(400).json({ error: `Field ${fieldKey} cannot be auto-applied.` });
        return;
      }
      if (isPrivate && !allowedPrivate.includes(fieldKey)) {
        res.status(400).json({ error: `Private field ${fieldKey} cannot be auto-applied.` });
        return;
      }

      const targetRef = db.collection(isPrivate ? 'employeesPrivate' : 'employees').doc(data.requesterEmpId);
      const before = (await targetRef.get()).data() || {};
      await targetRef.set({ [fieldKey]: String(newValue || ''), updatedAt: nowIso() }, { merge: true });
      await ref.update({
        status: 'RESOLVED',
        appliedAt: nowIso(),
        appliedBy: String(req.user?.displayName || req.user?.email || ''),
        resolvedAt: nowIso(),
        updatedAt: nowIso(),
      });
      await writeAuditLog(req.user!, 'helpdesk.data_change.applied', isPrivate ? 'employeesPrivate' : 'employees', data.requesterEmpId, { [fieldKey]: before[fieldKey] || '' }, { [fieldKey]: newValue });
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- CSAT ---
  app.post('/api/help/csat', requireAuth, requireModulePerm('helpdesk', 'view'), async (req, res) => {
    try {
      const requestId = String(req.body?.requestId || '');
      const rating = Math.max(1, Math.min(5, Number(req.body?.rating || 0)));
      if (!requestId || !rating) {
        res.status(400).json({ error: 'requestId and rating (1-5) are required.' });
        return;
      }
      await db.collection('helpRequests').doc(requestId).update({
        csatRating: rating,
        csatComment: String(req.body?.comment || '').slice(0, 500),
        csatAt: nowIso(),
      });
      res.json({ ok: true, rating });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- LETTERS & CERTIFICATES ---
  app.get('/api/help/letters', requireAuth, requireModulePerm('helpdesk', 'view'), async (req, res) => {
    try {
      const flags = getHelpFlags(req.user);
      const myEmpId = String(req.user?.claims?.empId || '');
      const snap = await db.collection('helpLetters').get();
      let rows = snap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }));
      if (!flags.canViewAll) {
        rows = rows.filter((l) => l.employeeId === myEmpId);
      }
      if (!flags.canSalary) {
        rows = rows.map((l) => (l.includesSalary && l.employeeId !== myEmpId ? { ...l, renderedBody: '[Salary protected — requires helpdesk.salary permission]', salaryAmount: '' } : l));
      }
      rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      res.json(rows);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/help/letters', requireAuth, requireModulePerm('helpdesk', 'create'), async (req, res) => {
    try {
      const flags = getHelpFlags(req.user);
      const body = req.body || {};
      const letterTypeId = String(body.letterTypeId || '');
      const templateId = String(body.templateId || '');
      const employeeId = String(body.employeeId || req.user?.claims?.empId || '');
      const addressee = String(body.addressee || 'To Whom It May Concern / إلى من يهمه الأمر').trim();

      const [ltSnap, tplSnap, empSnap, settings] = await Promise.all([
        db.collection('helpLetterTypes').doc(letterTypeId).get(),
        db.collection('helpLetterTemplates').doc(templateId).get(),
        employeeId ? db.collection('employees').doc(employeeId).get() : Promise.resolve(null),
        getHelpSettings(db),
      ]);

      const lt: AnyDoc = ltSnap.exists ? (ltSnap.data() as AnyDoc) : { nameEn: 'Official Letter', nameAr: 'خطاب رسمي', includesSalary: false, autoApprove: false };
      const tpl: AnyDoc = tplSnap.exists ? (tplSnap.data() as AnyDoc) : { lang: 'AR', body: 'تشهد {{companyNameAr}} بأن {{employeeNameAr}} يعمل لدينا.\nموجهة إلى: {{addressee}}' };
      const emp: AnyDoc = empSnap && empSnap.exists ? (empSnap.data() as AnyDoc) : {};

      if (lt.includesSalary && !flags.canSalary && body.salaryAmount) {
        res.status(403).json({ error: 'Salary values require helpdesk.salary permission.' });
        return;
      }

      const refNo = await nextCounter(db, 'LTR');
      const verifyCode = generateVerifyCode();
      const vars: Record<string, string> = {
        companyNameEn: String(settings.companyNameEn || ''),
        companyNameAr: String(settings.companyNameAr || ''),
        employeeNameEn: String(emp.nameEn || body.employeeNameEn || 'Employee'),
        employeeNameAr: String(emp.nameAr || body.employeeNameAr || emp.nameEn || 'موظف'),
        empNo: String(emp.empNo || employeeId || '-'),
        jobTitle: String(emp.jobTitleName || emp.jobTitle || '-'),
        department: String(emp.departmentName || emp.deptId || '-'),
        hireDate: String(emp.hireDate || '-'),
        addressee,
        grossSalary: lt.includesSalary && flags.canSalary ? String(body.salaryAmount || '—') : '[HR Only]',
        currency: String(body.currency || 'EGP'),
      };

      const renderedBody = interpolateTemplate(String(tpl.body || ''), vars);
      const shouldAutoIssue = Boolean(lt.autoApprove && !lt.includesSalary);
      const letterDoc: AnyDoc = {
        refNo,
        verifyCode,
        letterTypeId,
        letterTypeNameEn: String(lt.nameEn || ''),
        letterTypeNameAr: String(lt.nameAr || ''),
        templateId,
        lang: String(tpl.lang || 'AR'),
        employeeId,
        employeeNameEn: vars.employeeNameEn,
        employeeNameAr: vars.employeeNameAr,
        empNo: vars.empNo,
        addressee,
        includesSalary: Boolean(lt.includesSalary),
        salaryAmount: lt.includesSalary && flags.canSalary ? String(body.salaryAmount || '') : '',
        currency: vars.currency,
        renderedBody,
        status: shouldAutoIssue ? 'ISSUED' : 'PENDING_APPROVAL',
        issuedAt: shouldAutoIssue ? nowIso() : '',
        issuedBy: shouldAutoIssue ? 'AUTO' : '',
        createdBy: String(req.user?.displayName || req.user?.email || ''),
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      const ref = await db.collection('helpLetters').add(letterDoc);
      await writeAuditLog(req.user!, 'helpdesk.letter.created', 'helpLetters', ref.id, null, { refNo, status: letterDoc.status });
      res.status(201).json({ id: ref.id, ...letterDoc });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/help/letters/:id/issue', requireAuth, requireModulePerm('helpdesk', 'approve'), async (req, res) => {
    try {
      const ref = db.collection('helpLetters').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Letter not found.' });
        return;
      }
      const patch = {
        status: 'ISSUED',
        issuedAt: nowIso(),
        issuedBy: String(req.user?.displayName || req.user?.email || ''),
        updatedAt: nowIso(),
      };
      await ref.update(patch);
      await writeAuditLog(req.user!, 'helpdesk.letter.issued', 'helpLetters', snap.id, null, patch);
      res.json({ ok: true, ...patch });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/help/letters/:id/revoke', requireAuth, requireModulePerm('helpdesk', 'approve'), async (req, res) => {
    try {
      const ref = db.collection('helpLetters').doc(String(req.params.id));
      const patch = {
        status: 'REVOKED',
        revokedReason: String(req.body?.reason || 'Revoked by HR'),
        revokedAt: nowIso(),
        updatedAt: nowIso(),
      };
      await ref.update(patch);
      await writeAuditLog(req.user!, 'helpdesk.letter.revoked', 'helpLetters', ref.id, null, patch);
      res.json({ ok: true, ...patch });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- EMPLOYEE 360 HOOK ---
  app.get('/api/help/emp360/:empId', requireAuth, requireModulePerm('helpdesk', 'view'), async (req, res) => {
    try {
      const flags = getHelpFlags(req.user);
      if (!flags.canViewAll) {
        res.status(403).json({ error: 'Agent access required.' });
        return;
      }
      const empId = String(req.params.empId || '');
      const empSnap = await db.collection('employees').doc(empId).get();
      if (!empSnap.exists) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }
      const emp = empSnap.data() as AnyDoc;
      let leaveSummary: AnyDoc[] = [];
      try {
        const balSnap = await db.collection('leaveBalances').where('empId', '==', empId).get();
        leaveSummary = balSnap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) })).slice(0, 5);
      } catch {
        // Optional module
      }
      let recentAttendance: AnyDoc[] = [];
      try {
        const attSnap = await db.collection('attendanceDays').where('empId', '==', empId).limit(7).get();
        recentAttendance = attSnap.docs.map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }));
      } catch {
        // Optional module
      }
      res.json({
        employee: {
          id: empSnap.id,
          empNo: emp.empNo || '',
          nameEn: emp.nameEn || '',
          nameAr: emp.nameAr || '',
          status: emp.status || '',
          hireDate: emp.hireDate || '',
          deptId: emp.deptId || '',
          jobTitle: emp.jobTitle || emp.jobTitleName || '',
          workEmail: emp.workEmail || '',
          phone: emp.phone || '',
        },
        leaveSummary,
        recentAttendance,
      });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- EXPORT CSV ---
  app.get('/api/help/export', requireAuth, requireModulePerm('helpdesk', 'export'), async (_req, res) => {
    try {
      const flags = getHelpFlags(_req.user);
      const snap = await db.collection('helpRequests').get();
      const rows = snap.docs
        .map((d): AnyDoc => ({ id: d.id, ...(d.data() as AnyDoc) }))
        .filter((r) => (r.kind === 'GRIEVANCE' ? flags.canConfidential : true));
      const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const headers = ['refNo', 'kind', 'status', 'priority', 'requesterName', 'subject', 'siteId', 'createdAt', 'resolvedAt', 'csatRating'];
      const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="helpdesk-report.csv"');
      res.send('\uFEFF' + csv);
    } catch (err) {
      handleServerError(res, err);
    }
  });

  // --- SCHEDULED JOBS ---
  app.post('/api/help/jobs/sla-check', requireAuth, requireModulePerm('helpdesk', 'edit'), async (_req, res) => {
    try {
      const now = Date.now();
      const openStatuses = new Set(['NEW', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_APPROVAL', 'REOPENED']);
      const snap = await db.collection('helpRequests').get();
      let escalated = 0;
      const batch = db.batch();
      for (const doc of snap.docs) {
        const d = doc.data() as AnyDoc;
        if (!openStatuses.has(d.status) || d.slaPaused || !d.slaDueAt) continue;
        if (new Date(d.slaDueAt).getTime() <= now && Number(d.escalationLevel || 0) < 2) {
          batch.update(doc.ref, {
            escalationLevel: Number(d.escalationLevel || 0) + 1,
            escalatedAt: nowIso(),
            updatedAt: nowIso(),
          });
          escalated += 1;
        }
      }
      if (escalated > 0) await batch.commit();
      res.json({ ok: true, escalated });
    } catch (err) {
      handleServerError(res, err);
    }
  });

  app.post('/api/help/jobs/auto-close', requireAuth, requireModulePerm('helpdesk', 'edit'), async (_req, res) => {
    try {
      const now = Date.now();
      const snap = await db.collection('helpRequests').where('status', '==', 'RESOLVED').get();
      let closed = 0;
      const batch = db.batch();
      for (const doc of snap.docs) {
        const d = doc.data() as AnyDoc;
        if (d.autoCloseAt && new Date(d.autoCloseAt).getTime() <= now) {
          batch.update(doc.ref, {
            status: 'CLOSED',
            closedAt: nowIso(),
            closeReason: 'Auto-closed after resolution window',
            updatedAt: nowIso(),
          });
          closed += 1;
        }
      }
      if (closed > 0) await batch.commit();
      res.json({ ok: true, closed });
    } catch (err) {
      handleServerError(res, err);
    }
  });
}
