import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  CheckCircle2,
  HeartPulse,
  Layers,
  Loader2,
  Plus,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';

type AnyDoc = Record<string, any>;

const fmtEgp = (v: number | null | undefined, currency = 'EGP') =>
  v == null ? '••••' : `${Math.round(Number(v)).toLocaleString()} ${currency}`;

export function BenefitsDashboard({
  lang,
  onOpenTab,
}: {
  lang: Lang;
  onOpenTab: (tab: string) => void;
}) {
  const [data, setData] = useState<AnyDoc | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<AnyDoc>('/api/benefits/dashboard')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-6 h-6 animate-spin text-[#0F766E]" />
      </div>
    );
  }

  const k = data?.kpis || {};
  const cards = [
    { label: lang === 'ar' ? 'الالتزام الشهري الثابت' : 'Monthly Fixed Commitment', value: fmtEgp(k.totalMonthlyCommitment), icon: Banknote, color: 'text-[#0F766E]' },
    { label: lang === 'ar' ? 'الباقات الفعالة' : 'Active Packages', value: k.activePackages ?? 0, icon: Layers, color: 'text-sky-700' },
    { label: lang === 'ar' ? 'المشتركون بالتأمين الاجتماعي' : 'Social Insurance Enrolled', value: k.socialEnrolled ?? 0, icon: ShieldCheck, color: 'text-indigo-700' },
    { label: lang === 'ar' ? 'المشتركون بالتأمين الطبي' : 'Medical Insurance Enrolled', value: k.medicalEnrolled ?? 0, icon: HeartPulse, color: 'text-emerald-700' },
    { label: lang === 'ar' ? 'تجديدات خلال 90 يوماً' : 'Renewals Due (90d)', value: k.renewalsDue90Days ?? 0, icon: CalendarClock, color: 'text-amber-600' },
    { label: lang === 'ar' ? 'موافقات معلقة (CEO/مالية)' : 'Pending CEO/Finance Approvals', value: k.pendingApprovals ?? 0, icon: AlertTriangle, color: 'text-rose-600' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'لوحة التعويضات والمزايا' : 'Compensation & Benefits Dashboard'}
          </h2>
          <p className="text-xs text-[#64748B]">
            {lang === 'ar'
              ? 'العملة الافتراضية: EGP (التقريب لأقرب 1) · كل تعديل راتب يتطلب اعتماد المدير التنفيذي أو المالية'
              : 'Default currency: EGP (nearest 1) · Every salary revision requires CEO or Finance approval'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onOpenTab('statement')} className="min-h-[44px] px-4 py-2 bg-[#0F766E] text-white text-xs font-medium rounded-lg">
            {lang === 'ar' ? 'كشف المكافآت الشامل' : 'Total Rewards Statement'}
          </button>
          <button type="button" onClick={() => onOpenTab('approvals')} className="min-h-[44px] px-4 py-2 border border-[#E2E8F0] bg-white text-xs font-medium rounded-lg">
            {lang === 'ar' ? 'صندوق الموافقات' : 'Approvals Inbox'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#64748B]">
                <span>{c.label}</span>
                <Icon className={`w-4 h-4 ${c.color}`} />
              </div>
              <div className={`text-xl sm:text-2xl font-bold tabular-nums ${c.color}`}>{c.value}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
            <TrendingUp className="w-4 h-4 text-[#0F766E]" />
            <span>{lang === 'ar' ? 'متوسط الرواتب حسب الدرجة (مخفي أقل من 5 موظفين)' : 'Avg Pay by Grade (Groups < 5 hidden)'}</span>
          </div>
          {(data?.avgByGrade || []).length === 0 ? (
            <p className="text-xs text-[#64748B]">
              {lang === 'ar' ? 'لا توجد مجموعات تضم 5 موظفين أو أكثر بعد.' : 'No grade group currently has 5+ active packages (or masked).'}
            </p>
          ) : (
            <div className="space-y-2">
              {(data?.avgByGrade as AnyDoc[]).map((g) => (
                <div key={g.grade} className="flex items-center justify-between text-sm py-1.5 border-b border-slate-100 last:border-0">
                  <span>{g.grade} <span className="text-xs text-[#64748B]">({g.count})</span></span>
                  <span className="font-semibold tabular-nums">{fmtEgp(g.avgMonthly)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
            <CalendarClock className="w-4 h-4 text-amber-600" />
            <span>{lang === 'ar' ? 'تجديدات التأمين الطبي القادمة' : 'Upcoming Medical Renewals'}</span>
          </div>
          {(data?.renewalsSoon || []).length === 0 ? (
            <p className="text-xs text-[#64748B]">{lang === 'ar' ? 'لا توجد تجديدات خلال 90 يوماً.' : 'No renewals due within 90 days.'}</p>
          ) : (
            (data?.renewalsSoon as AnyDoc[]).map((r) => (
              <div key={r.id} className="flex items-center justify-between text-sm py-1.5 border-b border-slate-100 last:border-0">
                <span>{lang === 'ar' ? r.nameAr : r.nameEn}</span>
                <span className="font-mono text-xs text-amber-700">{r.renewalDate}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function BenefitsGradesPage({ lang, canEdit }: { lang: Lang; canEdit: boolean }) {
  const [rows, setRows] = useState<AnyDoc[]>([]);
  const load = () => {
    apiFetch<AnyDoc[]>('/api/benefits/grades').then(setRows).catch(() => {});
  };
  useEffect(load, []);

  const saveRow = async (row: AnyDoc) => {
    await apiFetch('/api/benefits/grades', { method: 'POST', body: JSON.stringify(row) });
    load();
  };

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
      <div className="p-4 border-b border-slate-100">
        <h3 className="text-sm font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'نطاقات الرواتب على الدرجات الوظيفية الحالية (G1–G5)' : 'Salary Bands on Existing Job Levels (G1–G5)'}
        </h3>
      </div>
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-xs text-[#64748B]">
          <tr>
            <th className="text-start px-4 py-3">Grade</th>
            <th className="text-start px-4 py-3">{lang === 'ar' ? 'الاسم' : 'Name'}</th>
            <th className="text-end px-4 py-3">Min (EGP)</th>
            <th className="text-end px-4 py-3">Mid (EGP)</th>
            <th className="text-end px-4 py-3">Max (EGP)</th>
            <th className="text-start px-4 py-3">{lang === 'ar' ? 'ساري من' : 'Effective'}</th>
            {canEdit && <th className="text-end px-4 py-3">{lang === 'ar' ? 'حفظ' : 'Action'}</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-3 font-mono font-semibold text-[#0F766E]">{r.gradeCode}</td>
              <td className="px-4 py-3">{lang === 'ar' ? r.nameAr : r.nameEn}</td>
              <td className="px-4 py-3 text-end tabular-nums">{fmtEgp(r.min, '')}</td>
              <td className="px-4 py-3 text-end tabular-nums font-semibold">{fmtEgp(r.mid, '')}</td>
              <td className="px-4 py-3 text-end tabular-nums">{fmtEgp(r.max, '')}</td>
              <td className="px-4 py-3 font-mono text-xs">{r.effectiveFrom}</td>
              {canEdit && (
                <td className="px-4 py-3 text-end">
                  <button type="button" onClick={() => saveRow({ ...r, mid: Math.round((Number(r.min) + Number(r.max)) / 2) })} className="px-2.5 py-1 text-xs border border-[#E2E8F0] rounded-lg hover:bg-slate-50">
                    {lang === 'ar' ? 'تحديث الوسط' : 'Sync Mid'}
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BenefitsComponentsPage({ lang }: { lang: Lang }) {
  const [rows, setRows] = useState<AnyDoc[]>([]);
  useEffect(() => {
    apiFetch<AnyDoc[]>('/api/benefits/components').then(setRows).catch(() => {});
  }, []);

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
      <div className="p-4 border-b border-slate-100">
        <h3 className="text-sm font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'دليل مكونات الراتب والبدلات' : 'Pay Components & Allowances Catalog'}
        </h3>
      </div>
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-xs text-[#64748B]">
          <tr>
            <th className="text-start px-4 py-3">Code</th>
            <th className="text-start px-4 py-3">{lang === 'ar' ? 'المكوّن' : 'Component'}</th>
            <th className="text-start px-4 py-3">Calc Type</th>
            <th className="text-start px-4 py-3">Taxable</th>
            <th className="text-start px-4 py-3">Insurable</th>
            <th className="text-start px-4 py-3">Proration</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0F766E]">{r.code}</td>
              <td className="px-4 py-3">{lang === 'ar' ? r.nameAr : r.nameEn}</td>
              <td className="px-4 py-3 text-xs">{r.calcType}</td>
              <td className="px-4 py-3 text-xs">{r.taxable ? 'Yes' : 'No'}</td>
              <td className="px-4 py-3 text-xs">{r.insurable ? 'Yes' : 'No'}</td>
              <td className="px-4 py-3 text-xs text-[#64748B]">{r.proration}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BenefitsRateCardsPage({ lang, canEdit }: { lang: Lang; canEdit: boolean }) {
  const [rows, setRows] = useState<AnyDoc[]>([]);
  const [trade, setTrade] = useState('');
  const [skillGrade, setSkillGrade] = useState('skilled');
  const [dailyRate, setDailyRate] = useState('');

  const load = () => {
    apiFetch<AnyDoc[]>('/api/benefits/rate-cards').then(setRows).catch(() => {});
  };
  useEffect(load, []);

  const addRateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trade.trim() || !dailyRate) return;
    await apiFetch('/api/benefits/rate-cards', {
      method: 'POST',
      body: JSON.stringify({ trade, tradeAr: trade, skillGrade, dailyRate: Number(dailyRate) }),
    });
    setTrade('');
    setDailyRate('');
    load();
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <form onSubmit={addRateCard} className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-wrap gap-2 items-end">
          <input type="text" required value={trade} onChange={(e) => setTrade(e.target.value)} placeholder={lang === 'ar' ? 'الحرفة (مثال: حداد)' : 'Trade (e.g. Steel Fixer)'} className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
          <select value={skillGrade} onChange={(e) => setSkillGrade(e.target.value)} className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
            <option value="helper">helper</option>
            <option value="semi-skilled">semi-skilled</option>
            <option value="skilled">skilled</option>
            <option value="master">master</option>
          </select>
          <input type="number" required value={dailyRate} onChange={(e) => setDailyRate(e.target.value)} placeholder="Daily Rate (EGP)" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg w-40" />
          <button type="submit" className="min-h-[44px] px-4 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg inline-flex items-center gap-1">
            <Plus className="w-4 h-4" />
            <span>{lang === 'ar' ? 'إضافة' : 'Save Rate'}</span>
          </button>
        </form>
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-[#64748B]">
            <tr>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'الحرفة' : 'Trade'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'درجة المهارة' : 'Skill Grade'}</th>
              <th className="text-end px-4 py-3">{lang === 'ar' ? 'اليومية (EGP)' : 'Daily Rate (EGP)'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'ساري من' : 'Effective'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-medium">{lang === 'ar' ? r.tradeAr || r.trade : r.trade}</td>
                <td className="px-4 py-3 text-xs capitalize">{r.skillGrade}</td>
                <td className="px-4 py-3 text-end font-semibold tabular-nums">{fmtEgp(r.dailyRate)}</td>
                <td className="px-4 py-3 font-mono text-xs">{r.effectiveFrom}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BenefitsPackagesPage({
  lang,
  canEdit,
  onError,
}: {
  lang: Lang;
  canEdit: boolean;
  onError: (msg: string) => void;
}) {
  const [rows, setRows] = useState<AnyDoc[]>([]);
  const [empId, setEmpId] = useState('');
  const [empName, setEmpName] = useState('');
  const [gradeCode, setGradeCode] = useState('G2');
  const [basic, setBasic] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [msg, setMsg] = useState('');

  const load = () => {
    apiFetch<AnyDoc[]>('/api/benefits/packages').then(setRows).catch(() => {});
  };
  useEffect(load, []);

  const createPkg = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      const res = await apiFetch<AnyDoc>('/api/benefits/packages', {
        method: 'POST',
        body: JSON.stringify({
          empId: empId.trim(),
          empName: empName.trim() || empId.trim(),
          gradeCode,
          effectiveFrom,
          items: [{ componentId: 'cmp_basic', code: 'BASIC', amount: Number(basic), currency: 'EGP', calcType: 'FIXED' }],
        }),
      });
      setMsg(res.minWageWarning ? 'Saved with minimum wage warning!' : 'Effective-dated package saved.');
      setEmpId('');
      setEmpName('');
      setBasic('');
      load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save package.');
    }
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <form onSubmit={createPkg} className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'إنشاء نسخة جديدة من باقة الراتب (مؤرخة)' : 'Create Effective-Dated Package Version'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input type="text" required value={empId} onChange={(e) => setEmpId(e.target.value)} placeholder="Employee ID" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
            <input type="text" value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder="Employee Name" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
            <select value={gradeCode} onChange={(e) => setGradeCode(e.target.value)} className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
              {['G1', 'G2', 'G3', 'G4', 'G5'].map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
            <input type="number" required value={basic} onChange={(e) => setBasic(e.target.value)} placeholder="Monthly Basic (EGP)" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
            <input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
          </div>
          {msg && (
            <div className="flex items-center gap-1.5 text-xs text-emerald-700">
              <CheckCircle2 className="w-4 h-4" />
              <span>{msg}</span>
            </div>
          )}
          <button type="submit" className="min-h-[44px] px-4 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg">
            {lang === 'ar' ? 'حفظ الباقة' : 'Save Package Version'}
          </button>
        </form>
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-[#64748B]">
            <tr>
              <th className="text-start px-4 py-3">Employee</th>
              <th className="text-start px-4 py-3">Grade</th>
              <th className="text-end px-4 py-3">Monthly Total</th>
              <th className="text-start px-4 py-3">Effective From</th>
              <th className="text-start px-4 py-3">Effective To</th>
              <th className="text-start px-4 py-3">Ver</th>
              <th className="text-start px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-xs text-[#64748B]">No packages recorded yet.</td></tr>
            ) : rows.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 font-medium">{p.empName || p.empId}</td>
                <td className="px-4 py-3 font-mono text-xs">{p.gradeCode || '-'}</td>
                <td className="px-4 py-3 text-end font-semibold tabular-nums">{p.masked ? '••••' : fmtEgp(p.monthlyTotal, p.currency)}</td>
                <td className="px-4 py-3 font-mono text-xs">{p.effectiveFrom}</td>
                <td className="px-4 py-3 font-mono text-xs text-[#64748B]">{p.effectiveTo || 'Present'}</td>
                <td className="px-4 py-3 text-xs">v{p.version}</td>
                <td className="px-4 py-3 text-xs font-medium">{p.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
