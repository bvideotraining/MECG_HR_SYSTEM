import { useEffect, useState, useCallback } from 'react';
import { Clock, FileWarning, UserCheck, Users, Filter, ArrowRight } from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type { Employee, OnboardingCase, OnboardingCaseStatus } from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';
import { STAGE_LABELS, labelOf } from './helpers.ts';

interface DashboardData {
  totalCases: number;
  byStage: Record<string, number>;
  overdueTasks: number;
  startersThisWeek: number;
  docsWaitingVerification: number;
  upcomingStarters: OnboardingCase[];
}

interface OnboardingDashboardProps {
  lang: Lang;
  employees: Employee[];
  onOpenCase: (caseId: string) => void;
  onError: (msg: string) => void;
}

export function OnboardingDashboard({ lang, employees, onOpenCase, onError }: OnboardingDashboardProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [projectFilter, setProjectFilter] = useState('');
  const [managerFilter, setManagerFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (projectFilter.trim()) q.set('projectOrSite', projectFilter.trim());
      if (managerFilter) q.set('managerId', managerFilter);
      const res = await apiFetch<DashboardData>(`/api/onboarding/dashboard?${q.toString()}`);
      setData(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load onboarding dashboard.');
    } finally {
      setLoading(false);
    }
  }, [projectFilter, managerFilter, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const managers = employees.filter((e) => e.status !== 'TERMINATED');

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />
          ))}
        </div>
        <div className="h-56 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />
      </div>
    );
  }

  const stageOrder: OnboardingCaseStatus[] = ['PRE_BOARDING', 'DOCS_PENDING', 'ORIENTATION', 'PROBATION', 'COMPLETED'];

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
          <Filter className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'تصفية:' : 'Filter:'}</span>
        </div>
        <input
          type="text"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          placeholder={lang === 'ar' ? 'المشروع أو الموقع...' : 'Project or site...'}
          className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-w-[180px] flex-1 sm:flex-none min-h-[40px]"
        />
        <select
          value={managerFilter}
          onChange={(e) => setManagerFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white min-w-[180px] min-h-[40px]"
        >
          <option value="">{lang === 'ar' ? 'كل المديرين' : 'All managers'}</option>
          {managers.map((m) => (
            <option key={m.id} value={m.id}>
              {lang === 'ar' ? m.nameAr : m.nameEn}
            </option>
          ))}
        </select>
        {(projectFilter || managerFilter) && (
          <button
            type="button"
            onClick={() => {
              setProjectFilter('');
              setManagerFilter('');
            }}
            className="text-xs text-[#0F766E] hover:underline px-2 py-1"
          >
            {lang === 'ar' ? 'مسح' : 'Clear'}
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5">
          <div className="flex items-center justify-between text-[#64748B] text-xs font-medium">
            <span>{lang === 'ar' ? 'إجمالي الحالات' : 'Total Cases'}</span>
            <Users className="w-4 h-4 text-[#0F766E]" />
          </div>
          <div className="text-3xl font-semibold text-[#0F172A] mt-2 tabular-nums">
            {data?.totalCases ?? 0}
          </div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5">
          <div className="flex items-center justify-between text-[#64748B] text-xs font-medium">
            <span>{lang === 'ar' ? 'مهام متأخرة' : 'Overdue Tasks'}</span>
            <Clock className="w-4 h-4 text-[#DC2626]" />
          </div>
          <div className="text-3xl font-semibold text-[#DC2626] mt-2 tabular-nums">
            {data?.overdueTasks ?? 0}
          </div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5">
          <div className="flex items-center justify-between text-[#64748B] text-xs font-medium">
            <span>{lang === 'ar' ? 'المباشرون هذا الأسبوع' : 'Starters This Week'}</span>
            <UserCheck className="w-4 h-4 text-[#0F766E]" />
          </div>
          <div className="text-3xl font-semibold text-[#0F172A] mt-2 tabular-nums">
            {data?.startersThisWeek ?? 0}
          </div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5">
          <div className="flex items-center justify-between text-[#64748B] text-xs font-medium">
            <span>{lang === 'ar' ? 'مستندات بانتظار المراجعة' : 'Docs Waiting Review'}</span>
            <FileWarning className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-3xl font-semibold text-amber-700 mt-2 tabular-nums">
            {data?.docsWaitingVerification ?? 0}
          </div>
        </div>
      </div>

      {/* Cases by Stage */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'الحالات حسب المرحلة' : 'Cases by Stage'}
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {stageOrder.map((st) => {
            const meta = STAGE_LABELS[st];
            const count = data?.byStage?.[st] ?? 0;
            return (
              <div key={st} className="border border-[#E2E8F0] rounded-xl p-3.5 space-y-1">
                <div className="text-xs text-[#64748B]">{labelOf(lang, meta)}</div>
                <div className="text-2xl font-semibold text-[#0F172A] tabular-nums">{count}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Upcoming Starters */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'الموظفون القادمون للمباشرة' : 'Upcoming Starters'}
          </h3>
        </div>
        {!data?.upcomingStarters?.length ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            {lang === 'ar' ? 'لا توجد حالات تهيئة نشطة حالياً.' : 'No active onboarding cases yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F8FAFC] text-[#64748B] text-xs">
                <tr>
                  <th className="text-start font-medium px-5 py-3">{lang === 'ar' ? 'الموظف' : 'Employee'}</th>
                  <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'المشروع / الموقع' : 'Project / Site'}</th>
                  <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'تاريخ المباشرة' : 'Start Date'}</th>
                  <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'المرحلة' : 'Stage'}</th>
                  <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'التقدم' : 'Progress'}</th>
                  <th className="text-end font-medium px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.upcomingStarters.map((c) => {
                  const meta = STAGE_LABELS[c.status] || STAGE_LABELS.PRE_BOARDING;
                  return (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-[#0F172A]">
                          {lang === 'ar' ? c.empNameAr || c.empNameEn : c.empNameEn}
                        </div>
                        <div className="text-xs text-[#64748B]">{c.empNo || c.empEmail}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#0F172A]">{c.projectOrSite}</td>
                      <td className="px-4 py-3.5 text-xs tabular-nums text-[#0F172A]">{c.startDate}</td>
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded-md border ${meta.cls}`}>
                          {labelOf(lang, meta)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2 min-w-[100px]">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full bg-[#0F766E] rounded-full" style={{ width: `${c.progressPct || 0}%` }} />
                          </div>
                          <span className="text-xs tabular-nums text-[#64748B]">{c.progressPct || 0}%</span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-end">
                        <button
                          type="button"
                          onClick={() => onOpenCase(c.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline min-h-[36px]"
                        >
                          <span>{lang === 'ar' ? 'فتح' : 'Open'}</span>
                          <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
