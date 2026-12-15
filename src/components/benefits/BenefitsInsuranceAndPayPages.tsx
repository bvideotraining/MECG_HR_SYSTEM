import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Clock, Gift, HeartPulse, ShieldCheck, XCircle } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';

type AnyDoc = Record<string, any>;

export function BenefitsApprovalsPage({
  lang,
  canPropose,
  canExecApprove,
  onError,
}: {
  lang: Lang;
  canPropose: boolean;
  canExecApprove: boolean;
  onError: (msg: string) => void;
}) {
  const [rows, setRows] = useState<AnyDoc[]>([]);
  const [empId, setEmpId] = useState('');
  const [empName, setEmpName] = useState('');
  const [type, setType] = useState('INCREASE');
  const [currentMonthly, setCurrentMonthly] = useState('');
  const [proposedMonthly, setProposedMonthly] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');

  const load = () => {
    apiFetch<AnyDoc[]>('/api/benefits/requests').then(setRows).catch(() => {});
  };
  useEffect(load, []);

  const propose = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/benefits/requests', {
        method: 'POST',
        body: JSON.stringify({
          empId,
          empName,
          type,
          currentMonthly: Number(currentMonthly || 0),
          proposedMonthly: Number(proposedMonthly || 0),
          effectiveFrom,
          reason,
        }),
      });
      setEmpId('');
      setEmpName('');
      setCurrentMonthly('');
      setProposedMonthly('');
      setReason('');
      load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Proposal failed.');
    }
  };

  const decide = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    try {
      await apiFetch(`/api/benefits/requests/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: decision === 'APPROVE' ? 'Approved by exec' : 'Rejected' }),
      });
      load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Decision failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
        {lang === 'ar'
          ? 'سياسة الاعتماد: كل تعديل راتب يتطلب اعتماد المدير التنفيذي (CEO) أو المالية (Finance) مع قاعدة الأربعة أعين (لا يمكن للمقترح أو الموظف اعتماد راتبه).'
          : 'Approval Policy: Every salary revision requires final sign-off from either CEO or Finance, with strict four-eyes enforcement (proposer cannot approve; HR cannot approve own pay).'}
      </div>

      {canPropose && (
        <form onSubmit={propose} className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'تقديم مقترح تعديل راتب' : 'Propose Salary Revision'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input type="text" required value={empId} onChange={(e) => setEmpId(e.target.value)} placeholder="Employee ID" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
            <input type="text" value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder="Employee Name" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
            <select value={type} onChange={(e) => setType(e.target.value)} className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
              <option value="INCREASE">Increase</option>
              <option value="PROMOTION">Promotion</option>
              <option value="TRANSFER">Transfer</option>
              <option value="SITE_UPLIFT">Site Uplift</option>
              <option value="AD_HOC">Ad-Hoc</option>
            </select>
            <input type="number" value={currentMonthly} onChange={(e) => setCurrentMonthly(e.target.value)} placeholder="Current Monthly (EGP)" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
            <input type="number" required value={proposedMonthly} onChange={(e) => setProposedMonthly(e.target.value)} placeholder="Proposed Monthly (EGP)" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
            <input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
          </div>
          <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={lang === 'ar' ? 'سبب التعديل' : 'Justification / Reason'} className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
          <button type="submit" className="min-h-[44px] px-4 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg">
            {lang === 'ar' ? 'إرسال لاعتماد CEO/المالية' : 'Submit to CEO / Finance'}
          </button>
        </form>
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-[#64748B]">
            <tr>
              <th className="text-start px-4 py-3">Employee</th>
              <th className="text-start px-4 py-3">Type</th>
              <th className="text-end px-4 py-3">Current</th>
              <th className="text-end px-4 py-3">Proposed</th>
              <th className="text-start px-4 py-3">Effective</th>
              <th className="text-start px-4 py-3">Status</th>
              <th className="text-end px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-xs text-[#64748B]">No revision requests yet.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-medium">{r.empName || r.empId}</td>
                <td className="px-4 py-3 text-xs">{r.type}</td>
                <td className="px-4 py-3 text-end tabular-nums">{r.masked ? '••••' : `${Number(r.currentMonthly || 0).toLocaleString()}`}</td>
                <td className="px-4 py-3 text-end tabular-nums font-semibold">{r.masked ? '••••' : `${Number(r.proposedMonthly || 0).toLocaleString()}`}</td>
                <td className="px-4 py-3 font-mono text-xs">{r.effectiveFrom}</td>
                <td className="px-4 py-3 text-xs font-medium">{r.status}</td>
                <td className="px-4 py-3 text-end space-x-2 rtl:space-x-reverse">
                  {canExecApprove && r.status === 'GM_OR_FINANCE' && (
                    <>
                      <button type="button" onClick={() => decide(r.id, 'APPROVE')} className="px-2.5 py-1 text-xs bg-[#0F766E] text-white rounded-lg inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button type="button" onClick={() => decide(r.id, 'REJECT')} className="px-2.5 py-1 text-xs bg-rose-50 text-rose-700 border border-rose-200 rounded-lg inline-flex items-center gap-1">
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BenefitsSocialInsurancePage({ lang, onError }: { lang: Lang; onError: (msg: string) => void }) {
  const [rates, setRates] = useState<AnyDoc[]>([]);
  const [enrollments, setEnrollments] = useState<AnyDoc[]>([]);
  const [empId, setEmpId] = useState('');
  const [insuranceNo, setInsuranceNo] = useState('');
  const [declaredWage, setDeclaredWage] = useState('');

  const load = () => {
    Promise.all([
      apiFetch<AnyDoc[]>('/api/benefits/insurance-rates').catch(() => []),
      apiFetch<AnyDoc[]>('/api/benefits/insurance/social').catch(() => []),
    ]).then(([r, e]) => {
      setRates(r);
      setEnrollments(e);
    });
  };
  useEffect(load, []);

  const enroll = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/benefits/insurance/enroll', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'SOCIAL',
          empId,
          insuranceNo,
          declaredWage: Number(declaredWage || 0),
          status: 'ENROLLED',
        }),
      });
      setEmpId('');
      setInsuranceNo('');
      setDeclaredWage('');
      load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Enrollment failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
          <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
          <span>{lang === 'ar' ? 'جداول نسب التأمينات الاجتماعية (قيم استرشادية للمراجعة)' : 'Social Insurance Rate Tables (Placeholders — Verify with Current Law)'}</span>
        </div>
        {rates.map((r) => (
          <div key={r.id} className="text-xs bg-slate-50 border border-[#E2E8F0] rounded-lg p-3 flex flex-wrap justify-between gap-2">
            <span className="font-medium">{lang === 'ar' ? r.nameAr : r.nameEn}</span>
            <span className="font-mono">Emp: {r.employeePct}% · Employer: {r.employerPct}% · Cap: {r.minInsurableWage}–{r.maxInsurableWage} EGP</span>
          </div>
        ))}
      </div>

      <form onSubmit={enroll} className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-wrap gap-2">
        <input type="text" required value={empId} onChange={(e) => setEmpId(e.target.value)} placeholder="Employee ID" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        <input type="text" value={insuranceNo} onChange={(e) => setInsuranceNo(e.target.value)} placeholder="Insurance No." className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        <input type="number" value={declaredWage} onChange={(e) => setDeclaredWage(e.target.value)} placeholder="Declared Wage (EGP)" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        <button type="submit" className="min-h-[44px] px-4 py-2 bg-[#0F766E] text-white text-sm rounded-lg">
          {lang === 'ar' ? 'تسجيل بالتأمين' : 'Enroll Employee'}
        </button>
      </form>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-[#64748B]">
            <tr>
              <th className="text-start px-4 py-3">Employee</th>
              <th className="text-start px-4 py-3">Insurance No.</th>
              <th className="text-end px-4 py-3">Declared Wage</th>
              <th className="text-start px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {enrollments.length === 0 ? (
              <tr><td colSpan={4} className="px-4 py-6 text-center text-xs text-[#64748B]">No enrollments yet.</td></tr>
            ) : enrollments.map((e) => (
              <tr key={e.id}>
                <td className="px-4 py-3 font-medium">{e.empId}</td>
                <td className="px-4 py-3 font-mono text-xs">{e.insuranceNo || '-'}</td>
                <td className="px-4 py-3 text-end tabular-nums">{Number(e.declaredWage || 0).toLocaleString()} EGP</td>
                <td className="px-4 py-3 text-xs">{e.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BenefitsMedicalPage({ lang, onError }: { lang: Lang; onError: (msg: string) => void }) {
  const [plans, setPlans] = useState<AnyDoc[]>([]);
  const [enrollments, setEnrollments] = useState<AnyDoc[]>([]);
  const [renewals, setRenewals] = useState<AnyDoc[]>([]);
  const [empId, setEmpId] = useState('');
  const [planId, setPlanId] = useState('med_silver');
  const [cardNo, setCardNo] = useState('');

  const load = () => {
    Promise.all([
      apiFetch<AnyDoc[]>('/api/benefits/medical-plans').catch(() => []),
      apiFetch<AnyDoc[]>('/api/benefits/insurance/medical').catch(() => []),
      apiFetch<AnyDoc[]>('/api/benefits/insurance/renewals').catch(() => []),
    ]).then(([p, e, r]) => {
      setPlans(p);
      setEnrollments(e);
      setRenewals(r);
    });
  };
  useEffect(load, []);

  const enroll = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/benefits/insurance/enroll', {
        method: 'POST',
        body: JSON.stringify({ kind: 'MEDICAL', empId, planId, cardNo, status: 'ENROLLED', dependents: [] }),
      });
      setEmpId('');
      setCardNo('');
      load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Enrollment failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {plans.map((p) => (
          <div key={p.id} className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-sm text-[#0F172A]">
                <HeartPulse className="w-4 h-4 text-[#0F766E]" />
                <span>{lang === 'ar' ? p.nameAr : p.nameEn}</span>
              </div>
              <span className="text-[11px] font-mono bg-slate-100 px-2 py-0.5 rounded">{p.tier}</span>
            </div>
            <div className="text-xs text-[#64748B]">
              {p.provider} · {Number(p.annualPremiumPerMember || 0).toLocaleString()} EGP/member/yr · Life cover: {Number(p.lifeCoverAmount || 0).toLocaleString()} EGP
            </div>
            <div className="text-xs text-amber-700 font-mono">Renewal: {p.renewalDate}</div>
          </div>
        ))}
      </div>

      <form onSubmit={enroll} className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-wrap gap-2">
        <input type="text" required value={empId} onChange={(e) => setEmpId(e.target.value)} placeholder="Employee ID" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        <select value={planId} onChange={(e) => setPlanId(e.target.value)} className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
          {plans.map((p) => <option key={p.id} value={p.id}>{p.nameEn}</option>)}
        </select>
        <input type="text" value={cardNo} onChange={(e) => setCardNo(e.target.value)} placeholder="Medical Card No." className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        <button type="submit" className="min-h-[44px] px-4 py-2 bg-[#0F766E] text-white text-sm rounded-lg">Enroll</button>
      </form>

      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-2">
        <h3 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? 'تقويم التجديدات' : 'Renewal Calendar'} ({renewals.length})</h3>
        {renewals.map((r) => (
          <div key={r.id} className="flex justify-between text-xs py-1 border-b border-slate-100 last:border-0">
            <span>{lang === 'ar' ? r.nameAr : r.nameEn}</span>
            <span className="font-mono">{r.renewalDate} ({r.daysLeft}d left)</span>
          </div>
        ))}
        <div className="text-xs text-[#64748B] pt-2">Active enrolled members: {enrollments.length}</div>
      </div>
    </div>
  );
}

export function BenefitsBonusesPage({ lang, canApprove }: { lang: Lang; canApprove: boolean }) {
  const [awards, setAwards] = useState<AnyDoc[]>([]);
  const [empId, setEmpId] = useState('');
  const [planName, setPlanName] = useState('Eid / Ramadan Festival Bonus');
  const [amount, setAmount] = useState('');

  const load = () => {
    apiFetch<AnyDoc[]>('/api/benefits/bonuses').then(setAwards).catch(() => {});
  };
  useEffect(load, []);

  const addAward = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/benefits/bonuses', {
      method: 'POST',
      body: JSON.stringify({ empId, empName: empId, planName, amount: Number(amount || 0) }),
    });
    setEmpId('');
    setAmount('');
    load();
  };

  const approve = async (id: string) => {
    await apiFetch(`/api/benefits/bonuses/${id}/approve`, { method: 'POST' });
    load();
  };

  return (
    <div className="space-y-4">
      <form onSubmit={addAward} className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-wrap gap-2">
        <input type="text" required value={empId} onChange={(e) => setEmpId(e.target.value)} placeholder="Employee ID" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
        <select value={planName} onChange={(e) => setPlanName(e.target.value)} className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
          <option>Project Milestone Pool</option>
          <option>Safety & Zero-Incident Bonus</option>
          <option>Eid / Ramadan Festival Bonus</option>
          <option>Productivity / Piece-Rate Bonus</option>
          <option>Spot Award</option>
        </select>
        <input type="number" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount (EGP)" className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg w-36" />
        <button type="submit" className="min-h-[44px] px-4 py-2 bg-[#0F766E] text-white text-sm rounded-lg inline-flex items-center gap-1">
          <Award className="w-4 h-4" /> Award
        </button>
      </form>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-[#64748B]">
            <tr>
              <th className="text-start px-4 py-3">Employee</th>
              <th className="text-start px-4 py-3">Bonus Plan</th>
              <th className="text-end px-4 py-3">Amount (EGP)</th>
              <th className="text-start px-4 py-3">Status</th>
              <th className="text-end px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {awards.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-xs text-[#64748B]">No bonuses yet.</td></tr>
            ) : awards.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3 font-medium">{a.empName || a.empId}</td>
                <td className="px-4 py-3 text-xs">{a.planName}</td>
                <td className="px-4 py-3 text-end tabular-nums font-semibold">{a.masked ? '••••' : Number(a.amount || 0).toLocaleString()}</td>
                <td className="px-4 py-3 text-xs font-medium">{a.status}</td>
                <td className="px-4 py-3 text-end">
                  {canApprove && a.status === 'PENDING_APPROVAL' && (
                    <button type="button" onClick={() => approve(a.id)} className="px-2.5 py-1 text-xs bg-[#0F766E] text-white rounded-lg">
                      Approve for Payroll
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BenefitsOvertimeAndPlansPage({ lang, mode }: { lang: Lang; mode: 'overtime' | 'plans' }) {
  const [rows, setRows] = useState<AnyDoc[]>([]);
  useEffect(() => {
    const url = mode === 'overtime' ? '/api/benefits/overtime-policies' : '/api/benefits/plans';
    apiFetch<AnyDoc[]>(url).then(setRows).catch(() => {});
  }, [mode]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {rows.map((r) => (
        <div key={r.id} className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
            {mode === 'overtime' ? <Clock className="w-4 h-4 text-[#0F766E]" /> : <Gift className="w-4 h-4 text-[#0F766E]" />}
            <span>{lang === 'ar' ? r.nameAr : r.nameEn}</span>
          </div>
          {mode === 'overtime' ? (
            <div className="text-xs text-[#475569] space-y-1 font-mono">
              <div>Weekday: {r.weekdayMultiplier}x · Rest Day: {r.restDayMultiplier}x</div>
              <div>Holiday: {r.holidayMultiplier}x · Night: {r.nightMultiplier}x</div>
              <div>Caps: {r.dailyCapHours}h/day · {r.monthlyCapHours}h/month</div>
            </div>
          ) : (
            <div className="text-xs text-[#475569] space-y-1">
              <div>{r.eligibility}</div>
              <div className="font-semibold text-[#0F766E]">{Number(r.monthlyCost || 0).toLocaleString()} EGP / month</div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
