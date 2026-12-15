import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';
import type { AttendanceSite, Employee } from '../../types.ts';
import {
  ShiftsDashboardPage,
  ShiftTemplatesPage,
  ShiftPatternsPage,
  ShiftCrewsPage,
  MyRosterPage,
} from './ShiftsCorePages.tsx';
import {
  ShiftRosterPage,
  ShiftDemandPage,
  ShiftSkillsPage,
  ShiftSwapsPage,
  ShiftOpenPage,
} from './ShiftsOpsPages.tsx';
import {
  ShiftRulesPage,
  ShiftForecastPage,
  ShiftReportsPage,
  ShiftSettingsPage,
} from './ShiftsAdminPages.tsx';

export type ShiftsSubTab =
  | 'dashboard'
  | 'templates'
  | 'patterns'
  | 'crews'
  | 'roster'
  | 'demand'
  | 'skills'
  | 'swaps'
  | 'open'
  | 'rules'
  | 'forecast'
  | 'my'
  | 'reports'
  | 'settings';

export const SHIFTS_SUB_TABS: ShiftsSubTab[] = [
  'dashboard',
  'roster',
  'templates',
  'patterns',
  'crews',
  'demand',
  'skills',
  'swaps',
  'open',
  'rules',
  'forecast',
  'my',
  'reports',
  'settings',
];

interface ShiftsModuleProps {
  lang: Lang;
  isHr: boolean;
  isManager: boolean;
  myEmpId: string;
  activeTab: ShiftsSubTab;
  onSelectTab: (tab: ShiftsSubTab) => void;
  onBackToLauncher: () => void;
}

const TAB_LABELS: Record<ShiftsSubTab, { en: string; ar: string }> = {
  dashboard: { en: 'Dashboard', ar: 'لوحة التحكم' },
  roster: { en: 'Roster Builder', ar: 'جدول الورديات' },
  templates: { en: 'Templates', ar: 'القوالب' },
  patterns: { en: 'Patterns', ar: 'الأنماط' },
  crews: { en: 'Crews', ar: 'الفرق' },
  demand: { en: 'Demand', ar: 'الاحتياج والتغطية' },
  skills: { en: 'Skills & Licences', ar: 'المهارات والرخص' },
  swaps: { en: 'Swaps', ar: 'التبديل' },
  open: { en: 'Open Shifts', ar: 'ورديات مفتوحة' },
  rules: { en: 'Rules', ar: 'القواعد' },
  forecast: { en: 'Forecast', ar: 'التوقعات' },
  my: { en: 'My Roster', ar: 'جدولي' },
  reports: { en: 'Reports', ar: 'التقارير' },
  settings: { en: 'Settings', ar: 'الإعدادات' },
};

export function ShiftsModule({
  lang,
  isHr,
  isManager,
  myEmpId,
  activeTab,
  onSelectTab,
  onBackToLauncher,
}: ShiftsModuleProps) {
  const ar = lang === 'ar';
  const [sites, setSites] = useState<AttendanceSite[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    apiFetch<{ sites: AttendanceSite[] }>('/api/attendance/sites')
      .then((r) => setSites(r.sites || []))
      .catch(() => {});
    apiFetch<{ employees: Employee[] }>('/api/employees?limit=200')
      .then((r) => setEmployees(r.employees || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  const common = {
    lang,
    isHr,
    isManager,
    myEmpId,
    sites,
    employees,
    onError: (msg: string) => { setError(msg); setNotice(''); },
    onNotice: (msg: string) => { setNotice(msg); setError(''); },
    onNavigate: (tab: string) => onSelectTab(tab as ShiftsSubTab),
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">
            {ar ? 'الورديات والجدولة' : 'Shifts & Rosters'}
          </h1>
          <p className="text-xs text-[#64748B]">
            {ar
              ? 'قوالب الورديات، أنماط المناوبات، الفرق، التغطية، التبديل، والتكلفة التقديرية.'
              : 'Shift templates, rotating patterns, crews, roster builder, swaps, compliance, and forecasting.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToLauncher}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#475569] hover:bg-slate-50"
        >
          {ar ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
          <span>{ar ? 'العودة للرئيسية' : 'Launcher'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="underline ms-2">×</button>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {notice}
        </div>
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {SHIFTS_SUB_TABS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onSelectTab(t)}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-medium whitespace-nowrap transition ${
                activeTab === t ? 'bg-[#0F766E] text-white' : 'text-[#475569] hover:bg-slate-100'
              }`}
            >
              {ar ? TAB_LABELS[t].ar : TAB_LABELS[t].en}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'dashboard' && <ShiftsDashboardPage {...common} />}
      {activeTab === 'roster' && <ShiftRosterPage {...common} />}
      {activeTab === 'templates' && <ShiftTemplatesPage {...common} />}
      {activeTab === 'patterns' && <ShiftPatternsPage {...common} />}
      {activeTab === 'crews' && <ShiftCrewsPage {...common} />}
      {activeTab === 'demand' && <ShiftDemandPage {...common} />}
      {activeTab === 'skills' && <ShiftSkillsPage {...common} />}
      {activeTab === 'swaps' && <ShiftSwapsPage {...common} />}
      {activeTab === 'open' && <ShiftOpenPage {...common} />}
      {activeTab === 'rules' && <ShiftRulesPage {...common} />}
      {activeTab === 'forecast' && <ShiftForecastPage {...common} />}
      {activeTab === 'my' && <MyRosterPage {...common} />}
      {activeTab === 'reports' && <ShiftReportsPage {...common} />}
      {activeTab === 'settings' && <ShiftSettingsPage {...common} />}
    </div>
  );
}
