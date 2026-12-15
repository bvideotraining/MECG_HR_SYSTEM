export type Scope = 'own' | 'team' | 'dept' | 'all';

export interface ModulePermission {
  view: boolean;
  create: boolean;
  edit: boolean;
  approve: boolean;
  export: boolean;
  scope: Scope;
  private?: boolean;
  face?: boolean;
  confidential?: boolean;
  salary?: boolean;
  insurance?: boolean;
  value?: boolean;
  charge?: boolean;
}

export type PermissionMap = Record<string, ModulePermission>;

export interface UserClaims {
  empId?: string;
  roleIds: string[];
  perms: PermissionMap;
  deptId?: string;
  managerId?: string;
  claimsVersion?: number;
}

export interface ModuleRegistryEntry {
  key: string;
  nameEn: string;
  nameAr: string;
  descriptionEn?: string;
  descriptionAr?: string;
  icon: string;
  url: string;
  internalRoute?: string;
  status: 'active' | 'soon';
  order: number;
  color?: string;
}

export interface Role {
  id: string;
  nameEn: string;
  nameAr: string;
  description?: string;
  isSystem: boolean;
  permissions: PermissionMap;
  updatedAt?: string;
}

export interface LoginHistoryEntry {
  timestamp: string;
  ip?: string;
  userAgent?: string;
  provider?: string;
}

export interface UserAccount {
  id: string;
  uid: string;
  empId?: string;
  email: string;
  displayName: string;
  roleIds: string[];
  status: 'ACTIVE' | 'SUSPENDED';
  mustSetPassword?: boolean;
  claimsVersion: number;
  lastLoginAt?: string;
  loginHistory?: LoginHistoryEntry[];
  createdAt?: string;
  updatedAt?: string;
}

export type EmployeeStatus = 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED' | 'DRAFT';

export interface Employee {
  id: string;
  empNo: string;
  nameEn: string;
  nameAr: string;
  photo?: string;
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | '';
  birthDate?: string;
  workEmail: string;
  phone?: string;
  deptId?: string;
  titleId?: string;
  levelId?: string;
  typeId?: string;
  managerId?: string;
  hireDate?: string;
  probationEnd?: string;
  status: EmployeeStatus;
  terminationDate?: string;
  terminationReason?: string;
  userId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface EmployeePrivate {
  empId: string;
  nationalId?: string;
  passportNo?: string;
  bankName?: string;
  bankAccount?: string;
  iban?: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  updatedAt?: string;
}

export interface EmployeeDoc {
  id: string;
  empId: string;
  title: string;
  category: string;
  fileUrl: string;
  notes?: string;
  uploadedBy?: string;
  uploadedAt?: string;
}

export interface Department {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  parentId?: string;
  headEmpId?: string;
  active: boolean;
}

export interface JobTitle {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  deptId?: string;
  levelId?: string;
  active: boolean;
}

export interface JobLevel {
  id: string;
  rank: number;
  gradeName: string;
  nameEn: string;
  nameAr: string;
  active: boolean;
}

export interface JobType {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  active: boolean;
}

export type WebhookEvent = 'employee.created' | 'employee.updated' | 'employee.terminated';

export interface WebhookConfig {
  id: string;
  name: string;
  url: string;
  events: WebhookEvent[];
  active: boolean;
  lastStatus?: number;
  lastDeliveredAt?: string;
  createdAt?: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  timestamp: string;
}

export const SCOPE_RANK: Record<Scope, number> = {
  own: 1,
  team: 2,
  dept: 3,
  all: 4,
};

export const PERMISSION_MODULES: Array<{ key: string; nameEn: string; nameAr: string }> = [
  { key: 'employees', nameEn: 'Employees', nameAr: 'الموظفون' },
  { key: 'org', nameEn: 'Organization', nameAr: 'الهيكل التنظيمي' },
  { key: 'users', nameEn: 'Users & Roles', nameAr: 'المستخدمون والصلاحيات' },
  { key: 'recruitment', nameEn: 'Recruitment', nameAr: 'التوظيف' },
  { key: 'onboarding', nameEn: 'Onboarding', nameAr: 'التهيئة الوظيفية' },
  { key: 'attendance', nameEn: 'Attendance', nameAr: 'الحضور والانصراف' },
  { key: 'leave', nameEn: 'Time Off', nameAr: 'الإجازات' },
  { key: 'shifts', nameEn: 'Shifts & Rosters', nameAr: 'الورديات والجدولة' },
  { key: 'payroll', nameEn: 'Payroll', nameAr: 'الرواتب' },
  { key: 'benefits', nameEn: 'Compensation & Benefits', nameAr: 'التعويضات والمزايا' },
  { key: 'performance', nameEn: 'Performance', nameAr: 'تقييم الأداء' },
  { key: 'learning', nameEn: 'Learning (LMS)', nameAr: 'التدريب والتطوير' },
  { key: 'expenses', nameEn: 'Expenses', nameAr: 'المصروفات' },
  { key: 'assets', nameEn: 'Assets', nameAr: 'الأصول والعهد' },
  { key: 'helpdesk', nameEn: 'HR Helpdesk', nameAr: 'خدمات الموارد البشرية' },
  { key: 'documents', nameEn: 'Documents & Policies', nameAr: 'الوثائق والسياسات' },
  { key: 'analytics', nameEn: 'Analytics & Reports', nameAr: 'التحليلات والتقارير' },
];

export type OnboardingCaseStatus =
  | 'PRE_BOARDING'
  | 'DOCS_PENDING'
  | 'ORIENTATION'
  | 'PROBATION'
  | 'COMPLETED'
  | 'ON_HOLD'
  | 'CANCELLED';

export type OnboardingTaskStatus = 'PENDING' | 'DONE';
export type OnboardingDocStatus = 'MISSING' | 'UPLOADED' | 'VERIFIED' | 'REJECTED' | 'EXPIRED';
export type OnboardingAssetStatus = 'REQUESTED' | 'READY' | 'HANDED_OVER' | 'RETURNED';
export type OnboardingLocation = 'OFFICE' | 'SITE';
export type ProbationDecisionType = 'CONFIRM' | 'EXTEND' | 'TERMINATE';

export interface OnboardingCase {
  id: string;
  empId: string;
  empNo?: string;
  empNameEn?: string;
  empNameAr?: string;
  empEmail?: string;
  empStatus?: EmployeeStatus;
  jobTypeId?: string;
  levelId?: string;
  deptId?: string;
  titleId?: string;
  templateId: string;
  status: OnboardingCaseStatus;
  startDate: string;
  projectOrSite: string;
  location?: OnboardingLocation;
  managerId?: string;
  buddyId?: string;
  progressPct: number;
  holdReason?: string;
  cancelReason?: string;
  outstandingAssets?: string[];
  createdFrom?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OnboardingTemplate {
  id: string;
  nameEn: string;
  nameAr: string;
  descriptionEn?: string;
  descriptionAr?: string;
  jobTypeId?: string;
  levelId?: string;
  deptId?: string;
  location?: OnboardingLocation | '';
  isDefault?: boolean;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface OnboardingTemplateTask {
  id: string;
  templateId: string;
  titleEn: string;
  titleAr: string;
  section: string;
  ownerRole: string;
  dueOffsetDays: number;
  blocksStart: boolean;
  docTypeId?: string;
  targetModule?: string;
  instructions?: string;
  order: number;
}

export interface OnboardingTask {
  id: string;
  caseId: string;
  section: string;
  titleEn: string;
  titleAr: string;
  ownerRole: string;
  assigneeUid?: string;
  dueDate: string;
  status: OnboardingTaskStatus;
  blocksStart: boolean;
  docTypeId?: string;
  targetModule?: string;
  instructions?: string;
  completedBy?: string;
  completedAt?: string;
}

export interface OnboardingDocType {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  required: boolean;
  hasExpiry: boolean;
  expiryReminderDays?: number;
  mapsToPrivateField?: string;
  active: boolean;
}

export interface OnboardingDoc {
  id: string;
  caseId: string;
  docTypeId: string;
  fileUrl: string;
  fileName?: string;
  status: OnboardingDocStatus;
  rejectReason?: string;
  expiryDate?: string;
  submittedData?: Record<string, string>;
  uploadedBy?: string;
  uploadedAt?: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface OnboardingContractTemplate {
  id: string;
  nameEn: string;
  nameAr: string;
  jobTypeCode?: string;
  isFixedTerm?: boolean;
  probationMonths: number;
  bodyEn: string;
  bodyAr: string;
  active: boolean;
}

export interface OnboardingContract {
  id: string;
  caseId: string;
  templateId: string;
  titleEn: string;
  titleAr: string;
  renderedEn: string;
  renderedAr: string;
  isFixedTerm?: boolean;
  status: 'DRAFT' | 'SENT' | 'ACKNOWLEDGED';
  acknowledgedName?: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  createdAt: string;
}

export interface OnboardingPolicy {
  id: string;
  code: string;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  mandatory: boolean;
  version: string;
  active: boolean;
}

export interface OnboardingAck {
  id: string;
  caseId: string;
  policyId: string;
  empId: string;
  acknowledgedName?: string;
  acknowledgedAt: string;
  acknowledgedBy: string;
}

export interface OnboardingAssetCategory {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  requiresSize?: boolean;
  active: boolean;
}

export interface OnboardingAsset {
  id: string;
  caseId: string;
  categoryId: string;
  itemName: string;
  serialNo?: string;
  condition?: string;
  size?: string;
  status: OnboardingAssetStatus;
  requestedAt: string;
  handedOverAt?: string;
  employeeConfirmed?: boolean;
  confirmedAt?: string;
  returnedAt?: string;
  notes?: string;
}

export interface OnboardingScheduleItem {
  id: string;
  caseId: string;
  titleEn: string;
  titleAr: string;
  date: string;
  time: string;
  placeOrSite: string;
  host: string;
  mandatory: boolean;
  notes?: string;
  createdAt?: string;
}

export interface OnboardingCheckin {
  id: string;
  caseId: string;
  dayNumber: number;
  dueDate: string;
  status: 'PENDING' | 'COMPLETED';
  ratings?: {
    attendance: number;
    quality: number;
    teamwork: number;
    learning: number;
  };
  comments?: string;
  completedBy?: string;
  completedAt?: string;
}

export interface OnboardingSettings {
  probationDays: number[];
  taskDueReminderDays: number;
  licenceExpiryReminderDays: number;
  autoActivateOnStartDate: boolean;
  updatedAt?: string;
}

export interface NotificationItem {
  id: string;
  userId?: string;
  empId?: string;
  type: 'TASK_DUE' | 'DOC_REJECTED' | 'LICENCE_EXPIRING' | 'CHECKIN_DUE' | 'INFO';
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  route?: string;
  read: boolean;
  createdAt: string;
}

// --- Attendance Module Types ---
export type AttendancePunchType = 'IN' | 'OUT';
export type AttendancePunchSource = 'PHONE' | 'KIOSK' | 'MANUAL';
export type AttendancePunchResult = 'ACCEPTED' | 'REVIEW' | 'REJECTED';
export type AttendanceDayStatus =
  | 'PRESENT'
  | 'LATE'
  | 'EARLY_LEAVE'
  | 'ABSENT'
  | 'LEAVE'
  | 'MISSION'
  | 'HOLIDAY'
  | 'REST_DAY'
  | 'CLOSURE';
export type AttendanceOutsideRule = 'REJECT' | 'FLAG';
export type AttendanceSchedulePattern = 'DAY' | 'NIGHT' | 'ROTATING';
export type AttendanceApprovalStatus = 'PENDING_MANAGER' | 'PENDING_HR' | 'APPROVED' | 'REJECTED';
export type AttendancePeriodFrequency = 'MONTHLY' | 'WEEKLY' | 'BIWEEKLY';

export interface AttendanceSite {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  managerEmpId?: string;
  foremanPin?: string;
  outsideRule: AttendanceOutsideRule;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AttendanceDevice {
  id: string;
  empId?: string;
  siteId?: string;
  type: 'PHONE' | 'KIOSK';
  deviceId: string;
  label: string;
  status: 'ACTIVE' | 'PENDING' | 'LOCKED' | 'REVOKED';
  lastSeenAt?: string;
  createdAt?: string;
}

export interface AttendanceFaceProfile {
  id: string;
  empId: string;
  siteId?: string;
  jobTypeCode?: string;
  descriptors: number[][];
  refPhotoUrl?: string;
  consentAccepted: boolean;
  consentAt: string;
  enrolledBy: string;
  status: 'ACTIVE' | 'DISABLED' | 'DELETED';
  updatedAt: string;
}

export interface AttendancePunch {
  id: string;
  empId: string;
  empNo?: string;
  empNameEn?: string;
  empNameAr?: string;
  siteId: string;
  type: AttendancePunchType;
  source: AttendancePunchSource;
  deviceId: string;
  clientTime: string;
  serverTime: string;
  lat?: number;
  lng?: number;
  accuracy?: number;
  distanceMeters?: number;
  faceScore?: number;
  liveness?: boolean;
  result: AttendancePunchResult;
  flags?: string[];
  reason?: string;
  selfieUrl?: string;
  selfieExpiresAt?: string;
  supersededBy?: string;
  offlineId?: string;
}

export interface AttendanceDay {
  id: string;
  empId: string;
  empNo?: string;
  empNameEn?: string;
  empNameAr?: string;
  jobTypeId?: string;
  deptId?: string;
  date: string;
  siteId: string;
  status: AttendanceDayStatus;
  firstIn?: string;
  lastOut?: string;
  hours: number;
  lateMin: number;
  earlyMin: number;
  overtimeMin: number;
  dayUnits: number;
  periodId?: string;
  locked: boolean;
  multiPunch?: boolean;
  sessions?: Array<{
    in: string;
    out?: string;
    minutes: number;
    lat?: number;
    lng?: number;
    accuracy?: number;
    distanceMeters?: number;
  }>;
  lat?: number;
  lng?: number;
  accuracy?: number;
  distanceMeters?: number;
  notes?: string;
  updatedAt?: string;
}

export interface AttendanceSchedule {
  id: string;
  nameEn: string;
  nameAr: string;
  pattern: AttendanceSchedulePattern;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  fullDayHours: number;
  halfDayHours: number;
  weekendDays: number[];
  active: boolean;
}

export interface AttendanceAssignment {
  id: string;
  targetType: 'EMPLOYEE' | 'CREW' | 'SITE';
  targetId: string;
  scheduleId: string;
  siteId?: string;
  effectiveFrom: string;
  active: boolean;
}

export interface AttendanceOvertime {
  id: string;
  empId: string;
  empNameEn?: string;
  empNameAr?: string;
  siteId: string;
  date: string;
  hours: number;
  rateType: 'WEEKDAY' | 'REST_DAY' | 'HOLIDAY';
  multiplier: number;
  reason: string;
  status: AttendanceApprovalStatus;
  managerDecisionBy?: string;
  managerDecisionAt?: string;
  hrDecisionBy?: string;
  hrDecisionAt?: string;
  rejectReason?: string;
  createdAt: string;
}

export interface AttendanceReview {
  id: string;
  punchId: string;
  empId: string;
  empNameEn?: string;
  empNameAr?: string;
  siteId: string;
  date: string;
  flags: string[];
  faceScore?: number;
  distanceMeters?: number;
  selfieUrl?: string;
  refPhotoUrl?: string;
  lat?: number;
  lng?: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  decidedBy?: string;
  decidedAt?: string;
  reason?: string;
  createdAt: string;
}

export interface AttendanceCorrection {
  id: string;
  empId: string;
  empNameEn?: string;
  empNameAr?: string;
  siteId: string;
  date: string;
  type: AttendancePunchType | 'MISSING_PUNCH' | 'WEATHER_STOPPAGE' | 'SITE_CLOSURE' | 'MANUAL_ENTRY' | 'LEAVE' | 'MISSION';
  requestedTime?: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requestedBy: string;
  decidedBy?: string;
  decidedAt?: string;
  createdAt: string;
}

export interface AttendanceAllocation {
  id: string;
  empId: string;
  date: string;
  projectCode: string;
  costCode: string;
  hours: number;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface AttendancePeriod {
  id: string;
  name: string;
  frequency: AttendancePeriodFrequency;
  startDate: string;
  endDate: string;
  status: 'OPEN' | 'CLOSED';
  closedBy?: string;
  closedAt?: string;
  adjustments?: Array<{
    empId: string;
    date: string;
    field: string;
    oldValue: unknown;
    newValue: unknown;
    reason: string;
    by: string;
    at: string;
  }>;
  createdAt?: string;
}

export interface AttendanceSettings {
  graceMinutes: number;
  faceThreshold: number;
  faceReviewMargin: number;
  gpsAccuracyLimitMeters: number;
  clockDriftLimitSeconds: number;
  selfieRetentionDays: number;
  fullDayHoursThreshold: number;
  halfDayHoursThreshold: number;
  overtimeWeekdayMultiplier: number;
  overtimeRestDayMultiplier: number;
  overtimeHolidayMultiplier: number;
  overtimeDailyCapHours: number;
  overtimeMonthlyCapHours: number;
  weekStartDay: number; // 0=Sun .. 6=Sat (6=Saturday default in Egypt, 5=Friday weekend)
  weekendDays: number[]; // [5] = Friday
  timezone?: string; // IANA timezone e.g. Africa/Cairo
  multiPunchDeptIds?: string[]; // Departments allowed multi check-in/out
  multiPunchEmpIds?: string[]; // Employees allowed multi check-in/out
  holidays: Array<{ date: string; nameEn: string; nameAr: string }>;
  updatedAt?: string;
}

// --- Time Off (Leave) Module Types ---
export type LeaveRequestStatus =
  | 'DRAFT'
  | 'PENDING_MANAGER'
  | 'PENDING_HR'
  | 'APPROVED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'CANCELLED'
  | 'RECALLED';

export type LeaveLedgerKind =
  | 'ACCRUAL'
  | 'USAGE'
  | 'RESERVATION'
  | 'ADJUSTMENT'
  | 'CARRYOVER'
  | 'EXPIRY'
  | 'ENCASHMENT'
  | 'REVERSAL';

export type LeavePartOfDay = 'FULL' | 'AM' | 'PM' | 'HOURS';
export type LeaveAccrualMode = 'MONTHLY' | 'YEARLY' | 'NONE';

export interface LeavePayTier {
  fromDay: number;
  toDay: number;
  payPct: number; // e.g., 100, 75, 50, 0
}

export interface LeaveType {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  category: 'PAID' | 'UNPAID' | 'SPECIAL' | 'SICK' | 'COMP_OFF' | 'ROTATION' | 'PERMISSION';
  color: string;
  unit: 'DAYS' | 'HOURS';
  yearlyCap: number;
  monthlyCapHours?: number;
  accrualMode: LeaveAccrualMode;
  startAfterProbation: boolean;
  serviceThresholdYears?: number;
  higherEntitlement?: number;
  ageThresholdYears?: number;
  ageEntitlement?: number;
  carryOverCap: number;
  allowNegative: boolean;
  negativeLimit: number;
  deductHolidaysInside: boolean;
  requireAttachment: boolean;
  attachmentAfterDays?: number;
  onceInService?: boolean;
  minServiceMonths: number;
  eligibleGender?: 'ALL' | 'MALE' | 'FEMALE';
  eligibleJobTypeIds?: string[]; // empty = all except excluded
  excludeDailyWageProject?: boolean;
  showNameOnCalendar: boolean;
  hrCreatedOnly?: boolean;
  deductionMode?: 'BALANCE' | 'SALARY' | 'NONE';
  skipBalanceDeduction?: boolean;
  extraLayerOverDays?: number;
  payTiers?: LeavePayTier[];
  approvalChain: string[]; // e.g. ['MANAGER', 'HR'] or ['HR']
  allowAutoApprove?: boolean;
  isPlaceholder?: boolean;
  active: boolean;
  updatedAt?: string;
}

export interface LeavePolicy {
  id: string;
  typeId: string;
  nameEn: string;
  nameAr: string;
  descriptionEn?: string;
  descriptionAr?: string;
  jobTypeIds?: string[];
  levelIds?: string[];
  yearlyCap?: number;
  carryOverCap?: number;
  notes?: string;
  active: boolean;
  updatedAt?: string;
}

export interface LeaveBalance {
  id: string; // `${empId}_${typeId}_${year}`
  empId: string;
  empNo?: string;
  empNameEn?: string;
  empNameAr?: string;
  typeId: string;
  year: number;
  entitled: number;
  accrued: number;
  carried: number;
  used: number;
  reserved: number;
  expiring: number;
  adjusted: number;
  encashed: number;
  available: number;
  suspended?: boolean;
  status?: 'ACTIVE' | 'SUSPENDED';
  updatedAt: string;
}

export interface LeaveLedgerEntry {
  id: string;
  empId: string;
  typeId: string;
  year: number;
  kind: LeaveLedgerKind;
  days: number;
  requestId?: string;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface LeaveStep {
  level: number;
  role: 'MANAGER' | 'PROJECT_MANAGER' | 'DEPT_HEAD' | 'HR_OFFICER' | 'HR_MANAGER';
  approverId?: string;
  actedBy?: string;
  onBehalfOf?: string;
  decision: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SKIPPED';
  note?: string;
  at?: string;
}

export interface LeaveRequest {
  id: string;
  empId: string;
  empNo?: string;
  empNameEn?: string;
  empNameAr?: string;
  deptId?: string;
  siteId?: string;
  typeId: string;
  typeCode?: string;
  typeNameEn?: string;
  typeNameAr?: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  partOfDay: LeavePartOfDay;
  hours?: number;
  workingDays: number;
  holidayDaysInside?: number;
  restDaysInside?: number;
  reason: string;
  attachmentUrl?: string;
  attachmentName?: string;
  delegateEmpId?: string;
  handoverNote?: string;
  status: LeaveRequestStatus;
  steps: LeaveStep[];
  currentStepIndex: number;
  actualDays?: number;
  returnedAt?: string;
  overstayFlag?: boolean;
  noReturnFlag?: boolean;
  recalledAt?: string;
  cancelRequested?: boolean;
  cancelReason?: string;
  unpaidDays?: number;
  sickPaySummary?: string;
  escalatedAt?: string;
  remindedAt?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface LeaveDelegation {
  id: string;
  managerEmpId: string;
  managerNameEn?: string;
  managerNameAr?: string;
  delegateEmpId: string;
  delegateNameEn?: string;
  delegateNameAr?: string;
  startDate: string;
  endDate: string;
  note?: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
}

export interface LeaveBlackout {
  id: string;
  nameEn: string;
  nameAr: string;
  startDate: string;
  endDate: string;
  scopeType: 'ALL' | 'SITE' | 'DEPT' | 'ROLE';
  scopeId?: string;
  mode: 'BLOCK' | 'WARN';
  reason?: string;
  active: boolean;
  createdAt?: string;
}

export interface LeaveCoverageRule {
  id: string;
  nameEn: string;
  nameAr: string;
  scopeType: 'SITE' | 'DEPT' | 'ROLE';
  scopeId: string;
  minPct?: number;
  minHeadcount?: number;
  active: boolean;
  createdAt?: string;
}

export interface LeavePlan {
  id: string;
  empId: string;
  empNameEn?: string;
  empNameAr?: string;
  deptId?: string;
  siteId?: string;
  year: number;
  startDate: string;
  endDate: string;
  days: number;
  status: 'PLANNED' | 'APPROVED' | 'CONVERTED';
  notes?: string;
  createdAt?: string;
}

export interface LeaveCompOff {
  id: string;
  empId: string;
  empNameEn?: string;
  empNameAr?: string;
  workDate: string;
  reasonType: 'REST_DAY' | 'HOLIDAY';
  daysEarned: number;
  expiresAt: string;
  reason: string;
  source?: 'MANUAL' | 'ATTENDANCE';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
}

export interface LeaveEncashment {
  id: string;
  empId: string;
  empNo?: string;
  empNameEn?: string;
  empNameAr?: string;
  typeId: string;
  year: number;
  days: number;
  trigger: 'TERMINATION' | 'MANUAL' | 'YEAR_END';
  status: 'PENDING_PAYROLL' | 'EXPORTED' | 'PAID';
  terminationDate?: string;
  note?: string;
  createdBy: string;
  createdAt: string;
}

export interface HolidayEntry {
  id: string;
  date: string; // YYYY-MM-DD
  nameEn: string;
  nameAr: string;
  country?: string;
  isPaid: boolean;
  active: boolean;
}

export interface LeaveSettings {
  weekendDays: number[]; // [5] = Friday default
  defaultTimezone: string;
  escalationHours: number;
  reminderHours: number;
  yearEndWarnDays: number;
  hideLeaveTypeOnCalendar: boolean;
  allowSelfCancelPending: boolean;
  rotationDefaultOnDays: number;
  rotationDefaultOffDays: number;
  updatedAt?: string;
}

// =========================================================================
// SHIFTS & ROSTERS MODULE TYPES
// =========================================================================

export type ShiftTemplateCategory = 'DAY' | 'NIGHT' | 'SPLIT' | 'FLEXIBLE' | 'CONT_12H' | 'CONT_24H';
export type ShiftAssignmentSource = 'PATTERN' | 'MANUAL' | 'SWAP' | 'OPEN';
export type ShiftAssignmentStatus = 'SCHEDULED' | 'ACKNOWLEDGED' | 'SWAPPED' | 'WEATHER_STOP' | 'CANCELLED';
export type ShiftRosterStatus = 'DRAFT' | 'REVIEW' | 'PUBLISHED' | 'LOCKED';
export type ShiftSwapKind = 'SWAP' | 'GIVE_AWAY' | 'CHANGE';
export type ShiftSwapStatus =
  | 'REQUESTED'
  | 'PEER_ACCEPTED'
  | 'MANAGER_APPROVED'
  | 'HR_APPROVED'
  | 'APPLIED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'CANCELLED';

export interface ShiftBreak {
  name: string;
  startOffsetMin: number;
  durationMin: number;
  paid: boolean;
}

export interface ShiftTemplate {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  category: ShiftTemplateCategory;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  splitSecondStart?: string;
  splitSecondEnd?: string;
  crossesMidnight: boolean;
  breakMinutes: number;
  breaks?: ShiftBreak[];
  graceMinutes: number;
  paidHours: number;
  nightPremium: boolean;
  restDayPremium: boolean;
  premiumMultiplier: number; // e.g., 1.0, 1.35, 1.5, 2.0
  color: string;
  seasonId?: string; // optional seasonal variant
  baseTemplateId?: string;
  active: boolean;
  updatedAt?: string;
}

export interface ShiftPatternDay {
  dayIndex: number; // 0-based
  kind: 'SHIFT' | 'OFF' | 'TRAVEL';
  templateId?: string;
}

export interface ShiftPattern {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  cycleDays: number;
  anchorDate: string; // YYYY-MM-DD
  days: ShiftPatternDay[];
  active: boolean;
  notes?: string;
  updatedAt?: string;
}

export interface ShiftCrew {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  homeSiteId: string;
  foremanEmpId?: string;
  patternId?: string;
  patternOffset?: number;
  memberEmpIds: string[];
  tradeMix?: Array<{ trade: string; count: number }>;
  active: boolean;
  updatedAt?: string;
}

export interface ShiftRoster {
  id: string;
  siteId: string;
  crewId?: string;
  nameEn: string;
  nameAr: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  status: ShiftRosterStatus;
  version: number;
  changeReason?: string;
  publishedAt?: string;
  publishedBy?: string;
  lockedAt?: string;
  lockedBy?: string;
  handoverNote?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ShiftAssignment {
  id: string; // `${empId}_${date}`
  empId: string;
  empNo?: string;
  empNameEn?: string;
  empNameAr?: string;
  date: string; // YYYY-MM-DD
  siteId: string;
  crewId?: string;
  templateId: string; // '' when OFF / TRAVEL
  kind: 'SHIFT' | 'OFF' | 'TRAVEL';
  trade?: string;
  source: ShiftAssignmentSource;
  rosterId?: string;
  version: number;
  status: ShiftAssignmentStatus;
  acknowledgedAt?: string;
  hourlyRate?: number;
  notes?: string;
  weatherFlag?: 'STOPPED' | 'SHIFTED';
  updatedAt?: string;
}

export interface ShiftDemand {
  id: string;
  siteId: string;
  date: string; // YYYY-MM-DD
  templateId: string;
  trade: string;
  requiredCount: number;
  dailyWageNeeded?: number;
  projectPhase?: string;
  notes?: string;
  updatedAt?: string;
}

export interface ShiftEmpSkill {
  id: string;
  empId: string;
  empNameEn?: string;
  empNameAr?: string;
  trade: string;
  certificateName: string;
  licenceNo?: string;
  issuedAt?: string;
  expiryDate?: string; // YYYY-MM-DD
  restrictedDuty?: '' | 'MINOR' | 'PREGNANCY' | 'MEDICAL';
  verified: boolean;
  reminderSentAt?: string;
  updatedAt?: string;
}

export interface ShiftSwap {
  id: string;
  kind: ShiftSwapKind;
  requesterEmpId: string;
  requesterNameEn?: string;
  requesterNameAr?: string;
  requesterDate: string; // YYYY-MM-DD
  requesterTemplateId: string;
  targetEmpId?: string;
  targetNameEn?: string;
  targetNameAr?: string;
  targetDate?: string; // YYYY-MM-DD
  targetTemplateId?: string;
  siteId: string;
  reason: string;
  status: ShiftSwapStatus;
  needsHrApproval: boolean;
  validationWarnings: string[];
  peerNote?: string;
  managerNote?: string;
  hrNote?: string;
  rejectReason?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ShiftOpenShift {
  id: string;
  siteId: string;
  date: string; // YYYY-MM-DD
  templateId: string;
  trade: string;
  slots: number;
  filledEmpIds: string[];
  claims: Array<{
    empId: string;
    empNameEn?: string;
    empNameAr?: string;
    claimedAt: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
  }>;
  standbyEmpIds?: string[];
  isEmergencyCallout?: boolean;
  responseTracking?: Array<{ empId: string; response: 'ACCEPTED' | 'DECLINED' | 'NO_ANSWER'; at: string }>;
  notes?: string;
  status: 'OPEN' | 'FILLED' | 'CLOSED';
  createdAt: string;
  updatedAt?: string;
}

export interface ShiftRule {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  kind:
    | 'MAX_HOURS_DAY'
    | 'MAX_HOURS_WEEK'
    | 'MIN_REST_HOURS'
    | 'MAX_CONSECUTIVE_DAYS'
    | 'MAX_NIGHT_CONSECUTIVE'
    | 'REQUIRE_LICENCE'
    | 'RESTRICTED_NO_NIGHT';
  threshold: number;
  severity: 'WARN' | 'BLOCK';
  active: boolean;
  note?: string;
  updatedAt?: string;
}

export interface ShiftSeason {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  kind: 'RAMADAN' | 'SUMMER' | 'CUSTOM';
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  siteIds: string[]; // empty = all sites
  reducedHoursDelta?: number; // e.g. -2 hours during Ramadan
  overrideStartTime?: string;
  overrideEndTime?: string;
  active: boolean;
  updatedAt?: string;
}

export interface ShiftSettings {
  publishLeadDays: number;
  lockWindowHours: number;
  swapExpiryHours: number;
  licenceReminderDays: number;
  defaultHourlyRate: number;
  nightPremiumRate: number;   // multiplier e.g. 1.35
  restDayPremiumRate: number; // multiplier e.g. 2.0
  overtimePremiumRate: number;// multiplier e.g. 1.5
  weeklyHoursStandard: number;// e.g. 48
  timezone: string;
  weatherAlertNote?: string;
  updatedAt?: string;
}

export interface ResolvedShift {
  empId: string;
  date: string;
  source: 'LEAVE' | 'SWAP' | 'MANUAL' | 'ROSTER' | 'PATTERN' | 'DEFAULT' | 'OFF' | 'TRAVEL';
  hasShift: boolean;
  reason?: string;
  siteId?: string;
  crewId?: string;
  trade?: string;
  templateId?: string;
  templateCode?: string;
  templateNameEn?: string;
  templateNameAr?: string;
  startTime?: string;
  endTime?: string;
  crossesMidnight?: boolean;
  breakMinutes?: number;
  graceMinutes?: number;
  paidHours?: number;
  nightPremium?: boolean;
  restDayPremium?: boolean;
  premiumMultiplier?: number;
  seasonApplied?: string;
  color?: string;
}

// =========================================================================
// HR HELPDESK MODULE TYPES
// =========================================================================

export type HelpRequestKind = 'TICKET' | 'LETTER' | 'SERVICE' | 'DATA_CHANGE' | 'GRIEVANCE';
export type HelpRequestStatus =
  | 'NEW'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'WAITING_EMPLOYEE'
  | 'PENDING_APPROVAL'
  | 'RESOLVED'
  | 'CLOSED'
  | 'CANCELLED'
  | 'REOPENED';
export type HelpPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export interface HelpCategory {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  kind: HelpRequestKind;
  queueId: string;
  defaultPriority: HelpPriority;
  requiresApproval?: boolean;
  active: boolean;
}

export interface HelpQueue {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  kind: HelpRequestKind | 'GENERAL';
  leadEmpId?: string;
  memberEmpIds?: string[];
  active: boolean;
}

export interface HelpSlaPolicy {
  id: string;
  nameEn: string;
  nameAr: string;
  priority: HelpPriority;
  firstResponseHours: number;
  resolutionHours: number;
  active: boolean;
}

export interface HelpAttachment {
  name: string;
  url: string;
  mimeType: string;
  sizeBytes?: number;
  kind: 'IMAGE' | 'PDF' | 'AUDIO' | 'FILE';
}

export interface HelpRequest {
  id: string;
  refNo: string; // HD-YYYY-000123
  kind: HelpRequestKind;
  categoryId?: string;
  categoryNameEn?: string;
  categoryNameAr?: string;
  queueId?: string;
  subject: string;
  description: string;
  payload?: Record<string, unknown>;
  status: HelpRequestStatus;
  priority: HelpPriority;
  requesterEmpId?: string; // Omitted/empty for anonymous grievances
  requesterNameEn?: string;
  requesterNameAr?: string;
  deptId?: string;
  siteId?: string;
  onBehalfBy?: string;
  assignedTo?: string;
  assignedNameEn?: string;
  isAnonymous?: boolean;
  slaFirstDueAt?: string;
  slaDueAt?: string;
  slaPausedAt?: string;
  slaBreached?: boolean;
  slaEscalated?: boolean;
  firstRespondedAt?: string;
  resolvedAt?: string;
  autoCloseAt?: string; // resolvedAt + 10 days (admin extendable)
  closedAt?: string;
  duplicateOfId?: string;
  linkedIds?: string[];
  attachments?: HelpAttachment[];
  csatRating?: number;
  csatComment?: string;
  outcome?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface HelpMessage {
  id: string;
  requestId: string;
  visibility: 'PUBLIC' | 'INTERNAL';
  body: string;
  authorId?: string; // Omitted for anonymous submitter
  authorNameEn?: string;
  authorRole?: string;
  attachments?: HelpAttachment[];
  createdAt: string;
}

export interface HelpLetterType {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  requiresSalary: boolean;
  autoIssue: boolean; // routine letters auto-issue
  requiresHrManager: boolean;
  templateId: string;
  active: boolean;
}

export interface HelpLetterTemplate {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  lang: 'AR' | 'EN' | 'BILINGUAL';
  bodyAr: string;
  bodyEn: string;
  active: boolean;
  updatedAt?: string;
}

export interface HelpLetter {
  id: string;
  refNo: string; // LTR-YYYY-000045
  verifyCode: string;
  requestId?: string;
  typeId: string;
  typeNameEn: string;
  typeNameAr: string;
  empId: string;
  empNameEn: string;
  empNameAr: string;
  jobTitle?: string;
  addressee?: string;
  includeSalary?: boolean;
  salaryAmount?: number;
  currency?: string;
  lang: 'AR' | 'EN' | 'BILINGUAL';
  renderedBodyAr?: string;
  renderedBodyEn?: string;
  status: 'DRAFT' | 'PENDING_HR' | 'PENDING_MANAGER' | 'ISSUED' | 'REVOKED';
  issuedAt?: string;
  issuedBy?: string;
  revokedAt?: string;
  revokeReason?: string;
  createdAt: string;
}

export interface HelpServiceItem {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  queueId: string;
  requiresManagerApproval: boolean;
  fields: Array<{ key: string; labelEn: string; labelAr: string; required?: boolean }>;
  active: boolean;
}

export interface HelpArticle {
  id: string;
  categoryId?: string;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  keywords?: string[];
  status: 'DRAFT' | 'PUBLISHED';
  helpfulYes: number;
  helpfulNo: number;
  updatedAt?: string;
}

export interface HelpCannedReply {
  id: string;
  code: string;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
}

export interface HelpAnnouncement {
  id: string;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  category: 'ANNOUNCEMENT' | 'SAFETY' | 'SURVEY';
  readByEmpIds: string[];
  active: boolean;
  createdAt: string;
}

export interface HelpSettings {
  businessDays: number[]; // [6,0,1,2,3,4] = Sat-Thu
  businessStart: string;  // "09:00"
  businessEnd: string;    // "17:00"
  autoCloseDays: number;  // 10 default
  allowAdminAutoCloseExtend: boolean;
  timezone: string;
  companyNameEn: string;
  companyNameAr: string;
  signatureImageUrl?: string; // Data URL or Storage URL
  stampImageUrl?: string;     // Data URL or Storage URL
  signatoryNameEn?: string;
  signatoryNameAr?: string;
  signatoryTitleEn?: string;
  signatoryTitleAr?: string;
  retentionDaysGrievance?: number;
  confidentialHandlerEmpIds?: string[];
  updatedAt?: string;
}

