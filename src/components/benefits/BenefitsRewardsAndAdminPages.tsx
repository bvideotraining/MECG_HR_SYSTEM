import { useEffect, useState } from 'react';
import {
  Download,
  Loader2,
  Printer,
  Settings as SettingsIcon,
  Calculator,
  Eye,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';

type AnyDoc = Record<string, any>;

export function BenefitsStatementPage({
  lang,
  defaultEmpId,
  canSalary,
  onError,
}: {
  lang: Lang;
  defaultEmpId: string;
  canSalary: boolean;
  onError: (msg: string) => void;
}) {
  const [empId, setEmpId] = useState(defaultEmpId);
  const [data, setData] = useState<AnyDoc | null>(null);
  const [loading, setLoading] = useState(false);

  const loadStatement = async (id: string) => {
    if (!id.trim()) return;
    setLoading(true);
    try {
      const res = await apiFetch<AnyDoc>(`/api/benefits/statement/${encodeURIComponent(id.trim())}`);
      setData(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load statement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (defaultEmpId) void loadStatement(defaultEmpId);
  }, [defaultEmpId]);

  const fmt = (n: number) => `${Math.round(Number(n || 0)).toLocaleString()} ${data?.currency || 'EGP'}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 print:hidden">
        {canSalary && (
          <input
            type="text"
            value={empId}
            onChange={(e) => setEmpId(e.target.value)}
            placeholder="Employee ID"
            className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
          />
        )}
        <button type="button" onClick={() => loadStatement(empId)} className="min-h-[44px] px-4 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg">
          {lang === 'ar' ? 'عرض الكشف' : 'Load Statement'}
        </button>
        {data && (
          <button type="button" onClick={() => window.print()} className="min-h-[44px] px-4 py-2 border border-[#E2E8F0] bg-white text-sm font-medium rounded-lg inline-flex items-center gap-1.5">
            <Printer className="w-4 h-4" />
            <span>{lang === 'ar' ? 'طباعة / PDF' : 'Print / Save PDF'}</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#0F766E]" /></div>
      ) : !data ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center text-xs text-[#64748B]">
          {lang === 'ar' ? 'أدخل رقم الموظف لعرض كشف المكافآت الشامل السنوي.' : 'Enter an Employee ID to generate the annual Total Rewards Statement.'}
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 space-y-6 print:border-0 print:p-0" style={{ fontFamily: "'IBM Plex Sans Arabic', Inter, sans-serif" }}>
          <div className="border-b-2 border-[#0F766E] pb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#0F172A]">
                {lang === 'ar' ? 'كشف إجمالي المكافآت والمزايا السنوي' : 'Total Rewards Statement'}
              </h2>
              <p className="text-xs text-[#64748B]">
                {data.employee?.nameEn} · {data.employee?.nameAr} ({data.employee?.empNo})
              </p>
            </div>
            <div className="text-end">
              <div className="text-xs text-[#64748B]">{lang === 'ar' ? 'إجمالي القيمة السنوية' : 'Total Annual Value'}</div>
              <div className="text-2xl font-bold text-[#0F766E] tabular-nums">{fmt(data.totalRewardsAnnual)}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: lang === 'ar' ? 'الراتب النقدي الأساسي' : 'Cash Salary', val: data.annualCash },
              { label: lang === 'ar' ? 'البدلات' : 'Allowances', val: data.annualAllowances },
              { label: lang === 'ar' ? 'المكافآت المعتمدة' : 'Bonuses', val: data.annualBonuses },
              { label: lang === 'ar' ? 'حصة الشركة للتأمين الاجتماعي' : 'Employer Social Ins.', val: data.employerInsuranceAnnual },
              { label: lang === 'ar' ? 'التأمين الطبي' : 'Medical Insurance', val: data.medicalInsuranceAnnual },
            ].map((item) => (
              <div key={item.label} className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 space-y-1">
                <div className="text-[11px] text-[#64748B]">{item.label}</div>
                <div className="text-base font-bold text-[#0F172A] tabular-nums">{fmt(item.val)}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="border border-[#E2E8F0] rounded-xl p-4 space-y-2">
              <div className="font-semibold text-[#0F172A]">{lang === 'ar' ? 'تفاصيل التأمينات' : 'Insurance Summary'}</div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">{lang === 'ar' ? 'التأمين الاجتماعي' : 'Social Insurance'}</span>
                <span className="font-medium">{data.socialStatus}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">{lang === 'ar' ? 'الخطة الطبية' : 'Medical Plan'}</span>
                <span className="font-medium">{data.medicalPlanName ? (lang === 'ar' ? data.medicalPlanName.ar : data.medicalPlanName.en) : '—'}</span>
              </div>
            </div>
            <div className="border border-[#E2E8F0] rounded-xl p-4 space-y-2">
              <div className="font-semibold text-[#0F172A]">{lang === 'ar' ? 'سجل المكافآت' : 'Approved Bonuses'}</div>
              {(data.bonuses || []).length === 0 ? (
                <div className="text-[#64748B]">—</div>
              ) : (data.bonuses as AnyDoc[]).map((b) => (
                <div key={b.id} className="flex justify-between">
                  <span>{b.planName}</span>
                  <span className="font-semibold tabular-nums">{fmt(b.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function BenefitsBudgetsPage({ lang }: { lang: Lang }) {
  const [baseCost, setBaseCost] = useState(1000000);
  const [raisePct, setRaisePct] = useState(10);
  const [newCrewCount, setNewCrewCount] = useState(5);
  const [avgCrewCost, setAvgCrewCost] = useState(9500);

  const simulated = Math.round(baseCost * (1 + raisePct / 100) + newCrewCount * avgCrewCost);
  const delta = simulated - baseCost;

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 max-w-2xl space-y-4">
      <div className="flex items-center gap-2 text-base font-semibold text-[#0F172A]">
        <Calculator className="w-5 h-5 text-[#0F766E]" />
        <span>{lang === 'ar' ? 'محاكي الميزانية (What-If — لا يتم حفظه)' : 'Budget & What-If Simulator (Non-Persisted)'}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <label className="space-y-1">
          <span className="font-medium">Current Monthly Payroll (EGP)</span>
          <input type="number" value={baseCost} onChange={(e) => setBaseCost(Number(e.target.value))} className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        </label>
        <label className="space-y-1">
          <span className="font-medium">General Raise (%)</span>
          <input type="number" value={raisePct} onChange={(e) => setRaisePct(Number(e.target.value))} className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        </label>
        <label className="space-y-1">
          <span className="font-medium">New Crew Headcount</span>
          <input type="number" value={newCrewCount} onChange={(e) => setNewCrewCount(Number(e.target.value))} className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        </label>
        <label className="space-y-1">
          <span className="font-medium">Avg Cost / New Hire (EGP)</span>
          <input type="number" value={avgCrewCost} onChange={(e) => setAvgCrewCost(Number(e.target.value))} className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        </label>
      </div>
      <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-4 flex flex-wrap justify-between gap-4">
        <div>
          <div className="text-xs text-[#0F766E]">Simulated Monthly Cost</div>
          <div className="text-2xl font-bold text-[#0F172A] tabular-nums">{simulated.toLocaleString()} EGP</div>
        </div>
        <div className="text-end">
          <div className="text-xs text-[#64748B]">Monthly Delta</div>
          <div className="text-xl font-bold text-amber-700 tabular-nums">+{delta.toLocaleString()} EGP</div>
        </div>
      </div>
    </div>
  );
}

export function BenefitsReportsPage({ lang, canSalary }: { lang: Lang; canSalary: boolean }) {
  const [logs, setLogs] = useState<AnyDoc[]>([]);
  useEffect(() => {
    if (canSalary) {
      apiFetch<AnyDoc[]>('/api/benefits/access-log').then(setLogs).catch(() => {});
    }
  }, [canSalary]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'التقارير وسجل الوصول للرواتب' : 'Compensation Reports & Export'}
          </h3>
          <p className="text-xs text-[#64748B]">
            {canSalary ? 'Export includes salary values (authorized).' : 'Export omits salary values (benefits.salary required).'}
          </p>
        </div>
        <div className="flex gap-2">
          <a href="/api/benefits/export" className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg">
            <Download className="w-4 h-4" /> CSV
          </a>
          <button type="button" onClick={() => window.print()} className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 border border-[#E2E8F0] text-sm font-medium rounded-lg">
            <Printer className="w-4 h-4" /> Print / PDF
          </button>
        </div>
      </div>

      {canSalary && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
            <Eye className="w-4 h-4 text-[#0F766E]" />
            <span>{lang === 'ar' ? 'سجل الوصول لقراءة الرواتب (benAccessLog)' : 'Salary Read Access Log (benAccessLog)'}</span>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[#64748B]">
              <tr>
                <th className="text-start px-4 py-2">Actor</th>
                <th className="text-start px-4 py-2">Action</th>
                <th className="text-start px-4 py-2">Employee</th>
                <th className="text-start px-4 py-2">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-[#64748B]">No salary reads logged yet.</td></tr>
              ) : logs.slice(0, 50).map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2">{l.actorEmail}</td>
                  <td className="px-4 py-2 font-mono">{l.action}</td>
                  <td className="px-4 py-2 font-mono">{l.empId}</td>
                  <td className="px-4 py-2 font-mono text-[#64748B]">{String(l.timestamp || '').slice(0, 19).replace('T', ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function BenefitsSettingsPage({ lang, onError }: { lang: Lang; onError: (msg: string) => void }) {
  const [settings, setSettings] = useState<AnyDoc>({});
  const [msg, setMsg] = useState('');

  useEffect(() => {
    apiFetch<AnyDoc>('/api/benefits/settings').then(setSettings).catch(() => {});
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await apiFetch<AnyDoc>('/api/benefits/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      setSettings(updated);
      setMsg(lang === 'ar' ? 'تم حفظ الإعدادات.' : 'Settings saved.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  return (
    <form onSubmit={save} className="bg-white border border-[#E2E8F0] rounded-xl p-5 max-w-xl space-y-4">
      <div className="flex items-center gap-2 text-base font-semibold text-[#0F172A]">
        <SettingsIcon className="w-5 h-5 text-[#0F766E]" />
        <span>{lang === 'ar' ? 'إعدادات التعويضات والمزايا' : 'Compensation & Benefits Settings'}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1 text-xs">
          <span className="font-medium">Default Currency</span>
          <input type="text" value={settings.currency || 'EGP'} onChange={(e) => setSettings({ ...settings, currency: e.target.value })} className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-medium">Rounding Step</span>
          <input type="number" value={settings.roundingStep ?? 1} onChange={(e) => setSettings({ ...settings, roundingStep: Number(e.target.value) })} className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-medium">National Minimum Wage (EGP)</span>
          <input type="number" value={settings.nationalMinimumWage ?? 6000} onChange={(e) => setSettings({ ...settings, nationalMinimumWage: Number(e.target.value) })} className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-medium">Approval Threshold (0 = Always CEO/Finance)</span>
          <input type="number" value={settings.approvalThresholdAmount ?? 0} onChange={(e) => setSettings({ ...settings, approvalThresholdAmount: Number(e.target.value) })} className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        </label>
      </div>
      {msg && <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">{msg}</div>}
      <button type="submit" className="min-h-[44px] px-5 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg">
        {lang === 'ar' ? 'حفظ الإعدادات' : 'Save Settings'}
      </button>
    </form>
  );
}
