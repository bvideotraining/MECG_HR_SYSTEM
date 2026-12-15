import { useState, useEffect } from 'react';
import type { Lang } from '../../i18n.ts';
import type { UserClaims } from '../../types.ts';
import {
  LeaveDashboardPage,
  LeaveRequestPage,
  LeaveMyRequestsPage,
  LeaveApprovalsPage,
} from './LeaveCorePages.tsx';
import {
  LeaveBalancesPage,
  LeaveActualsPage,
  LeaveCalendarPage,
  LeavePlanningPage,
  LeaveCompOffPage,
} from './LeaveOpsPages.tsx';
import {
  LeavePoliciesPage,
  LeaveHolidaysPage,
  LeaveReportsPage,
  LeaveSettingsPage,
} from './LeaveAdminPages.tsx';

export type LeaveSubTab =
  | 'dashboard'
  | 'request'
  | 'my'
  | 'approvals'
  | 'balances'
  | 'actuals'
  | 'calendar'
  | 'planning'
  | 'comp-off'
  | 'policies'
  | 'holidays'
  | 'reports'
  | 'settings';

const TABS: Array<{ key: LeaveSubTab; en: string; ar: string; managerOnly?: boolean; hrOnly?: boolean }> = [
  { key: 'dashboard', en: 'Dashboard', ar: 'لوحة التحكم' },
  { key: 'request', en: 'New Request', ar: 'طلب إجازة' },
  { key: 'my', en: 'My Requests', ar: 'طلباتي' },
  { key: 'approvals', en: 'Approvals', ar: 'الموافقات', managerOnly: true },
  { key: 'balances', en: 'Balances', ar: 'الأرصدة' },
  { key: 'actuals', en: 'Actuals', ar: 'التسوية الفعلية', hrOnly: true },
  { key: 'calendar', en: 'Calendar', ar: 'التقويم' },
  { key: 'planning', en: 'Planning', ar: 'التخطيط' },
  { key: 'comp-off', en: 'Comp-Off', ar: 'بدل الراحة' },
  { key: 'policies', en: 'Policies & Types', ar: 'السياسات والأنواع', hrOnly: true },
  { key: 'holidays', en: 'Holidays', ar: 'العطلات الرسمية' },
  { key: 'reports', en: 'Reports', ar: 'التقارير', managerOnly: true },
  { key: 'settings', en: 'Settings', ar: 'الإعدادات', managerOnly: true },
];

interface LeaveModuleProps {
  lang: Lang;
  claims: UserClaims;
  initialSubTab?: string;
  onSubTabChange: (sub: LeaveSubTab) => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function LeaveModule({
  lang,
  claims,
  initialSubTab,
  onSubTabChange,
  onError,
  onNotice,
}: LeaveModuleProps) {
  const isSuperAdmin = claims.roleIds?.includes('super_admin');
  const isHr = Boolean(
    isSuperAdmin ||
    claims.roleIds?.includes('hr_manager') ||
    (claims.perms?.leave?.view && claims.perms?.leave?.scope === 'all')
  );
  const isManager = Boolean(isHr || claims.perms?.leave?.approve);
  const myEmpId = claims.empId || '';

  const validKeys = TABS.map((t) => t.key);
  const resolveTab = (raw?: string): LeaveSubTab => {
    if (raw && validKeys.includes(raw as LeaveSubTab)) return raw as LeaveSubTab;
    return 'dashboard';
  };

  const [tab, setTab] = useState<LeaveSubTab>(() => resolveTab(initialSubTab));

  useEffect(() => {
    if (initialSubTab) {
      setTab(resolveTab(initialSubTab));
    }
  }, [initialSubTab]);

  const switchTab = (next: LeaveSubTab) => {
    setTab(next);
    onSubTabChange(next);
  };

  const visibleTabs = TABS.filter((t) => {
    if (t.hrOnly && !isHr) return false;
    if (t.managerOnly && !isManager) return false;
    return true;
  });

  const common = { lang, isHr, isManager, myEmpId, onError, onNotice };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
          {lang === 'ar' ? 'الإجازات والغياب' : 'Time Off'}
        </h1>
        <p className="text-sm text-[#64748B] mt-0.5">
          {lang === 'ar'
            ? 'طلبات الإجازات، الأرصدة القائمة على السجل، الموافقات متعددة المستويات، وتقويم الفريق.'
            : 'Ledger-based leave balances, multi-layer approvals, team calendar, planning, and reconciliation.'}
        </p>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {visibleTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => switchTab(t.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors min-h-[38px] ${
                tab === t.key
                  ? 'bg-[#0F766E] text-white'
                  : 'text-[#64748B] hover:text-[#0F172A] hover:bg-slate-50'
              }`}
            >
              {lang === 'ar' ? t.ar : t.en}
            </button>
          ))}
        </div>
      </div>

      {tab === 'dashboard' && <LeaveDashboardPage {...common} onJump={(k) => switchTab(resolveTab(k))} />}
      {tab === 'request' && <LeaveRequestPage {...common} onSubmitted={() => switchTab('my')} />}
      {tab === 'my' && <LeaveMyRequestsPage {...common} />}
      {tab === 'approvals' && <LeaveApprovalsPage {...common} />}
      {tab === 'balances' && <LeaveBalancesPage {...common} />}
      {tab === 'actuals' && <LeaveActualsPage {...common} />}
      {tab === 'calendar' && <LeaveCalendarPage {...common} />}
      {tab === 'planning' && <LeavePlanningPage {...common} />}
      {tab === 'comp-off' && <LeaveCompOffPage {...common} />}
      {tab === 'policies' && <LeavePoliciesPage {...common} />}
      {tab === 'holidays' && <LeaveHolidaysPage {...common} />}
      {tab === 'reports' && <LeaveReportsPage {...common} />}
      {tab === 'settings' && <LeaveSettingsPage {...common} />}
    </div>
  );
}
