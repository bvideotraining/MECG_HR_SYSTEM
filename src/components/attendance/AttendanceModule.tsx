import { useState, useEffect, useCallback } from 'react';
import type { Lang } from '../../i18n.ts';
import type {
  AttendanceSchedule,
  AttendanceSettings,
  AttendanceSite,
  Department,
  Employee,
  UserClaims,
} from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';
import {
  FaceEnrollmentPage,
  KioskPage,
  StaffPunchPage,
} from './AttendanceFacePages.tsx';
import {
  AttendanceDashboard,
  AttendanceRegisterPage,
  AttendanceSchedulesPage,
  AttendanceSitesPage,
} from './AttendanceOpsPages.tsx';
import {
  AttendanceOvertimePage,
  AttendancePeriodsPage,
  AttendanceReportsPage,
  AttendanceReviewPage,
  AttendanceSettingsPage,
  DailyWorkersPage,
} from './AttendanceWorkflowPages.tsx';

export type AttendanceSubTab =
  | 'dashboard'
  | 'punch'
  | 'kiosk'
  | 'register'
  | 'enrollment'
  | 'review'
  | 'sites'
  | 'schedules'
  | 'overtime'
  | 'daily-workers'
  | 'periods'
  | 'reports'
  | 'settings';

const VALID_TABS: AttendanceSubTab[] = [
  'dashboard',
  'punch',
  'kiosk',
  'register',
  'enrollment',
  'review',
  'sites',
  'schedules',
  'overtime',
  'daily-workers',
  'periods',
  'reports',
  'settings',
];

const DEFAULT_SETTINGS: AttendanceSettings = {
  graceMinutes: 15,
  faceThreshold: 0.52,
  faceReviewMargin: 0.08,
  gpsAccuracyLimitMeters: 150,
  clockDriftLimitSeconds: 300,
  selfieRetentionDays: 90,
  fullDayHoursThreshold: 7.5,
  halfDayHoursThreshold: 4,
  overtimeWeekdayMultiplier: 1.35,
  overtimeRestDayMultiplier: 2,
  overtimeHolidayMultiplier: 2,
  overtimeDailyCapHours: 4,
  overtimeMonthlyCapHours: 60,
  weekStartDay: 6,
  weekendDays: [5],
  timezone: 'Africa/Cairo',
  multiPunchDeptIds: [],
  multiPunchEmpIds: [],
  holidays: [],
};

interface AttendanceModuleProps {
  lang: Lang;
  claims: UserClaims;
  initialSubTab?: string;
  onSubTabChange?: (sub: AttendanceSubTab) => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function AttendanceModule({
  lang,
  claims,
  initialSubTab,
  onSubTabChange,
  onError,
  onNotice,
}: AttendanceModuleProps) {
  const ar = lang === 'ar';
  const isSuperAdmin = Boolean(claims.roleIds?.includes('super_admin'));
  const attPerm = claims.perms?.attendance;
  const scope = isSuperAdmin ? 'all' : attPerm?.scope || 'own';
  const isStaff = isSuperAdmin || scope === 'all' || scope === 'dept' || scope === 'team';
  const canEdit = isSuperAdmin || Boolean(attPerm?.edit || attPerm?.create);
  const canApprove = isSuperAdmin || Boolean(attPerm?.approve);
  const canExport = isSuperAdmin || Boolean(attPerm?.export);
  const canFace = isSuperAdmin || Boolean(attPerm?.face);
  const isKioskRole = Boolean(claims.roleIds?.includes('kiosk_device') && !isSuperAdmin);

  const resolvedInitial: AttendanceSubTab = isKioskRole
    ? 'kiosk'
    : initialSubTab && VALID_TABS.includes(initialSubTab as AttendanceSubTab)
      ? (initialSubTab as AttendanceSubTab)
      : isStaff
        ? 'dashboard'
        : 'punch';

  const [activeTab, setActiveTab] = useState<AttendanceSubTab>(resolvedInitial);
  const [sites, setSites] = useState<AttendanceSite[]>([]);
  const [schedules, setSchedules] = useState<AttendanceSchedule[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [settings, setSettings] = useState<AttendanceSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    if (initialSubTab && VALID_TABS.includes(initialSubTab as AttendanceSubTab)) {
      setActiveTab(initialSubTab as AttendanceSubTab);
    }
  }, [initialSubTab]);

  const changeTab = (tab: AttendanceSubTab) => {
    setActiveTab(tab);
    onSubTabChange?.(tab);
  };

  const loadMetadata = useCallback(async () => {
    try {
      const [sitesRes, schedRes, settingsRes, empRes, orgRes] = await Promise.all([
        apiFetch<{ sites: AttendanceSite[] }>('/api/attendance/sites').catch(() => ({ sites: [] })),
        apiFetch<{ schedules: AttendanceSchedule[] }>('/api/attendance/schedules').catch(() => ({ schedules: [] })),
        apiFetch<{ settings: AttendanceSettings }>('/api/attendance/settings').catch(() => ({ settings: DEFAULT_SETTINGS })),
        apiFetch<{ employees: Employee[] }>('/api/employees').catch(() => ({ employees: [] })),
        apiFetch<{ departments: Department[] }>('/api/org').catch(() => ({ departments: [] })),
      ]);
      setSites(sitesRes.sites || []);
      setSchedules(schedRes.schedules || []);
      if (settingsRes.settings) setSettings(settingsRes.settings);
      setEmployees(empRes.employees || []);
      setDepartments(orgRes.departments || []);
    } catch {
      // individual pages handle errors
    }
  }, []);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  if (isKioskRole) {
    return (
      <KioskPage
        lang={lang}
        sites={sites}
        employees={employees}
        settings={settings}
        onError={onError}
        onNotice={onNotice}
      />
    );
  }

  const allTabs: Array<{ key: AttendanceSubTab; en: string; ar: string; staffOnly?: boolean }> = [
    { key: 'dashboard', en: 'Dashboard', ar: 'لوحة التحكم', staffOnly: true },
    { key: 'punch', en: 'Staff Punch', ar: 'بصمة الهاتف' },
    { key: 'kiosk', en: 'Kiosk', ar: 'الكشك' },
    { key: 'register', en: 'Register', ar: 'السجل', staffOnly: true },
    { key: 'enrollment', en: 'Face Enrollment', ar: 'تسجيل الوجه' },
    { key: 'review', en: 'Review', ar: 'المراجعة', staffOnly: true },
    { key: 'sites', en: 'Sites', ar: 'المواقع', staffOnly: true },
    { key: 'schedules', en: 'Schedules', ar: 'الورديات', staffOnly: true },
    { key: 'overtime', en: 'Overtime', ar: 'الإضافي' },
    { key: 'daily-workers', en: 'Daily Workers', ar: 'عمالة اليومية', staffOnly: true },
    { key: 'periods', en: 'Periods', ar: 'الفترات', staffOnly: true },
    { key: 'reports', en: 'Reports', ar: 'التقارير', staffOnly: true },
    { key: 'settings', en: 'Settings', ar: 'الإعدادات', staffOnly: true },
  ];
  const tabs = allTabs.filter((t) => !t.staffOnly || isStaff);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {ar ? 'وحدة الحضور والانصراف' : 'Attendance'}
          </h1>
          <p className="text-xs text-slate-500">
            {ar
              ? 'إدارة بصمة الوجه والمواقع الجغرافية وكشك العمالة اليومية والساعات الإضافية.'
              : 'Face verification, geofenced sites, offline daily-worker kiosk, overtime, and periods.'}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => changeTab(t.key)}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                activeTab === t.key
                  ? 'bg-[#0F766E] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {ar ? t.ar : t.en}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'dashboard' && (
        <AttendanceDashboard lang={lang} sites={sites} onNavigate={(t) => changeTab(t as AttendanceSubTab)} />
      )}
      {activeTab === 'punch' && (
        <StaffPunchPage
          lang={lang}
          sites={sites}
          myEmpId={claims.empId}
          onOpenSettings={isStaff ? () => changeTab('settings') : undefined}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'kiosk' && (
        <KioskPage lang={lang} sites={sites} employees={employees} settings={settings} onError={onError} onNotice={onNotice} />
      )}
      {activeTab === 'register' && (
        <AttendanceRegisterPage
          lang={lang}
          sites={sites}
          employees={employees}
          timezone={settings.timezone || 'Africa/Cairo'}
        />
      )}
      {activeTab === 'enrollment' && (
        <FaceEnrollmentPage
          lang={lang}
          employees={employees}
          sites={sites}
          myEmpId={claims.empId}
          canFace={canFace}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'review' && (
        <AttendanceReviewPage
          lang={lang}
          sites={sites}
          employees={employees}
          canApprove={canApprove}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'sites' && (
        <AttendanceSitesPage
          lang={lang}
          sites={sites}
          canEdit={canEdit}
          onRefresh={loadMetadata}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'schedules' && (
        <AttendanceSchedulesPage
          lang={lang}
          schedules={schedules}
          canEdit={canEdit}
          onRefresh={loadMetadata}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'overtime' && (
        <AttendanceOvertimePage
          lang={lang}
          sites={sites}
          employees={employees}
          canApprove={canApprove}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'daily-workers' && (
        <DailyWorkersPage lang={lang} employees={employees} />
      )}
      {activeTab === 'periods' && (
        <AttendancePeriodsPage
          lang={lang}
          canApprove={canApprove}
          canExport={canExport}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'reports' && <AttendanceReportsPage lang={lang} />}
      {activeTab === 'settings' && (
        <AttendanceSettingsPage
          lang={lang}
          settings={settings}
          employees={employees}
          departments={departments}
          canEdit={canEdit}
          onRefresh={loadMetadata}
          onError={onError}
          onNotice={onNotice}
        />
      )}
    </div>
  );
}
