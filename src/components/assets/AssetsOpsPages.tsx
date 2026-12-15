import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Play,
  Plus,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';
import { printBadgeCard } from './AssetsTools.tsx';

type AnyDoc = Record<string, any>;

export function AssetsBadgesPage({
  lang,
  bootstrap,
  onError,
}: {
  lang: Lang;
  bootstrap: AnyDoc | null;
  onError: (m: string) => void;
}) {
  const isAr = lang === 'ar';
  const [badges, setBadges] = useState<AnyDoc[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ type: 'EMPLOYEE', holderId: '', holderNameEn: '', holderNameAr: '', accessZones: 'HQ,NAC-LOT-B', validTo: '' });
  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ badges: AnyDoc[] }>('/api/assets/badges');
      setBadges(r.badges || []);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load badges');
    }
  }, [onError]);
  useEffect(() => { void load(); }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/assets/badges', { method: 'POST', body: JSON.stringify(form) });
      setShowNew(false);
      setForm({ type: 'EMPLOYEE', holderId: '', holderNameEn: '', holderNameAr: '', accessZones: 'HQ,NAC-LOT-B', validTo: '' });
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create badge');
    }
  };

  const setStatus = async (id: string, status: string, feeCharged?: number) => {
    try {
      await apiFetch(`/api/assets/badges/${id}`, { method: 'PATCH', body: JSON.stringify({ status, ...(feeCharged !== undefined ? { feeCharged } : {}) }) });
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update badge');
    }
  };

  const fee = Number(bootstrap?.settings?.lostBadgeFee || 150);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-[#0F172A]">{isAr ? 'البطاقات والشارات الأمنية' : 'ID Cards & Badges'}</h2>
        <button type="button" onClick={() => setShowNew(true)} className="min-h-[44px] px-4 rounded-xl bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5">
          <CreditCard className="w-4 h-4" /> {isAr ? 'إصدار شارة' : 'New Badge'}
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {badges.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 text-xs text-[#64748B]">{isAr ? 'لا توجد بطاقات.' : 'No badges issued yet.'}</div>
        ) : badges.map((b) => (
          <div key={b.id} className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-2.5 text-xs">
            <div className="flex justify-between items-start">
              <div>
                <div className="font-mono font-bold text-[#0F766E]">{b.badgeNo}</div>
                <div className="font-semibold text-sm text-[#0F172A]">{isAr ? b.holderNameAr || b.holderNameEn : b.holderNameEn}</div>
                <div className="text-[11px] text-[#64748B]">{b.type} · Zones: {(b.accessZones || []).join(', ')}</div>
              </div>
              <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${b.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : b.status === 'LOST' || b.status === 'SUSPENDED' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-slate-100 border-slate-200'}`}>{b.status}</span>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button type="button" onClick={() => printBadgeCard(b, bootstrap?.settings?.companyNameEn || 'HR Main')} className="px-2.5 py-1 rounded-lg border border-[#E2E8F0] inline-flex items-center gap-1"><Printer className="w-3 h-3" /> {isAr ? 'طباعة' : 'Print'}</button>
              {b.status === 'REQUESTED' && <button type="button" onClick={() => void setStatus(b.id, 'ACTIVE')} className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white">{isAr ? 'تفعيل' : 'Activate'}</button>}
              {b.status === 'ACTIVE' && <button type="button" onClick={() => void setStatus(b.id, 'SUSPENDED')} className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">{isAr ? 'إيقاف' : 'Suspend'}</button>}
              {b.status !== 'LOST' && b.status !== 'DEACTIVATED' && <button type="button" onClick={() => void setStatus(b.id, 'LOST', fee)} className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200">{isAr ? `مفقودة (${fee})` : `Lost (${fee} EGP)`}</button>}
            </div>
          </div>
        ))}
      </div>
      {showNew && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={create} className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-base font-semibold">{isAr ? 'إصدار بطاقة تعريف' : 'Issue Badge'}</h3>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg bg-white">
              {['EMPLOYEE', 'TEMPORARY', 'CONTRACTOR', 'VISITOR'].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <input required placeholder={isAr ? 'معرف الموظف / المقاول' : 'Holder ID'} value={form.holderId} onChange={(e) => setForm({ ...form, holderId: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
            <input required placeholder="Name (EN)" value={form.holderNameEn} onChange={(e) => setForm({ ...form, holderNameEn: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
            <input placeholder="الاسم (عربي)" value={form.holderNameAr} onChange={(e) => setForm({ ...form, holderNameAr: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
            <input placeholder={isAr ? 'مناطق الدخول' : 'Access zones (comma separated)'} value={form.accessZones} onChange={(e) => setForm({ ...form, accessZones: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
            <input type="date" value={form.validTo} onChange={(e) => setForm({ ...form, validTo: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowNew(false)} className="min-h-[40px] px-4 rounded-lg border border-[#E2E8F0]">{isAr ? 'إلغاء' : 'Cancel'}</button>
              <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-[#0F766E] text-white font-semibold">{isAr ? 'حفظ' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function AssetsStoresPage({ lang, onError }: { lang: Lang; onError: (m: string) => void }) {
  const isAr = lang === 'ar';
  const [stock, setStock] = useState<AnyDoc[]>([]);
  const [moves, setMoves] = useState<AnyDoc[]>([]);
  const [moveModal, setMoveModal] = useState<{ item: AnyDoc; moveType: 'RECEIVE' | 'ISSUE' } | null>(null);
  const [qty, setQty] = useState('1');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ stock: AnyDoc[]; moves: AnyDoc[] }>('/api/assets/stock');
      setStock(r.stock || []);
      setMoves(r.moves || []);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load stock');
    }
  }, [onError]);
  useEffect(() => { void load(); }, [load]);

  const submitMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveModal) return;
    try {
      await apiFetch('/api/assets/stock/move', { method: 'POST', body: JSON.stringify({ stockId: moveModal.item.id, moveType: moveModal.moveType, qty: Number(qty), notes }) });
      setMoveModal(null);
      setQty('1');
      setNotes('');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Stock move failed');
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-[#0F172A]">{isAr ? 'المخازن ومهمات السلامة (PPE)' : 'Stores & PPE Consumable Stock'}</h2>
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="p-3 text-start">SKU</th>
                <th className="p-3 text-start">{isAr ? 'الصنف' : 'Item'}</th>
                <th className="p-3 text-start">{isAr ? 'المقاس' : 'Size'}</th>
                <th className="p-3 text-start">{isAr ? 'الكمية' : 'Qty'}</th>
                <th className="p-3 text-start">{isAr ? 'الحد الأدنى' : 'Min'}</th>
                <th className="p-3 text-start">{isAr ? 'إجراء' : 'Move'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {stock.map((s) => {
                const low = Number(s.qty || 0) <= Number(s.minQty || 0);
                return (
                  <tr key={s.id} className={low ? 'bg-red-50/40' : ''}>
                    <td className="p-3 font-mono font-semibold">{s.sku}</td>
                    <td className="p-3 font-medium">{isAr ? s.nameAr : s.nameEn}</td>
                    <td className="p-3">{s.size}</td>
                    <td className={`p-3 font-bold tabular-nums ${low ? 'text-[#DC2626]' : 'text-[#0F766E]'}`}>{s.qty} {low && <AlertTriangle className="w-3.5 h-3.5 inline ms-1" />}</td>
                    <td className="p-3 tabular-nums">{s.minQty}</td>
                    <td className="p-3 flex gap-1.5">
                      <button type="button" onClick={() => setMoveModal({ item: s, moveType: 'RECEIVE' })} className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">{isAr ? 'استلام +' : 'Receive +'}</button>
                      <button type="button" onClick={() => setMoveModal({ item: s, moveType: 'ISSUE' })} className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">{isAr ? 'صرف -' : 'Issue -'}</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-2">
        <div className="text-xs font-semibold text-[#0F172A]">{isAr ? 'سجل حركات المخزون (إلحاق فقط)' : 'Append-Only Stock Moves Ledger'}</div>
        {moves.slice(0, 12).map((m) => (
          <div key={m.id} className="text-xs flex justify-between border-b border-slate-100 py-1.5">
            <span><b>{m.moveType}</b> · {m.sku} ({m.qty}) — {m.notes || '-'}</span>
            <span className="text-[#64748B]">{String(m.createdAt || '').slice(0, 16).replace('T', ' ')}</span>
          </div>
        ))}
      </div>

      {moveModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={submitMove} className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-sm p-5 space-y-3 text-xs">
            <h3 className="text-base font-semibold">{moveModal.moveType} — {isAr ? moveModal.item.nameAr : moveModal.item.nameEn}</h3>
            <input type="number" min="1" required value={qty} onChange={(e) => setQty(e.target.value)} className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg" />
            <input placeholder={isAr ? 'ملاحظة / مستلم' : 'Notes / recipient'} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setMoveModal(null)} className="min-h-[40px] px-4 rounded-lg border border-[#E2E8F0]">{isAr ? 'إلغاء' : 'Cancel'}</button>
              <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-[#0F766E] text-white font-semibold">{isAr ? 'تأكيد' : 'Confirm'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function AssetsClearancePage({ lang, onError }: { lang: Lang; onError: (m: string) => void }) {
  const isAr = lang === 'ar';
  const [list, setList] = useState<AnyDoc[]>([]);
  const [empId, setEmpId] = useState('');
  const [empName, setEmpName] = useState('');
  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ clearances: AnyDoc[] }>('/api/assets/clearances');
      setList(r.clearances || []);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load clearances');
    }
  }, [onError]);
  useEffect(() => { void load(); }, [load]);

  const openNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId.trim()) return;
    await apiFetch('/api/assets/clearances', { method: 'POST', body: JSON.stringify({ empId, empNameEn: empName, trigger: 'DEMOBILIZATION' }) });
    setEmpId(''); setEmpName('');
    await load();
  };

  const advance = async (id: string, step?: string) => {
    await apiFetch(`/api/assets/clearances/${id}/step`, { method: 'POST', body: JSON.stringify(step ? { step } : {}) });
    await load();
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-[#0F172A]">{isAr ? 'إخلاء الطرف وإنهاء العهد' : 'Asset Clearances'}</h2>
      <form onSubmit={openNew} className="bg-white border border-[#E2E8F0] rounded-2xl p-3 flex flex-wrap gap-2">
        <input required value={empId} onChange={(e) => setEmpId(e.target.value)} placeholder={isAr ? 'كود الموظف' : 'Employee ID'} className="min-h-[40px] px-3 text-xs border border-[#E2E8F0] rounded-lg" />
        <input value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder={isAr ? 'الاسم' : 'Employee Name'} className="min-h-[40px] px-3 text-xs border border-[#E2E8F0] rounded-lg flex-1 min-w-[160px]" />
        <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1"><Plus className="w-4 h-4" /> {isAr ? 'فتح إخلاء طرف' : 'Open Clearance'}</button>
      </form>
      <div className="space-y-2.5">
        {list.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 text-xs text-[#64748B]">{isAr ? 'لا توجد حالات إخلاء طرف مفتوحة.' : 'No clearance cases yet.'}</div>
        ) : list.map((c) => (
          <div key={c.id} className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-mono font-bold text-[#0F766E]">{c.refNo}</div>
              <div className="font-semibold text-sm">{c.empNameEn || c.empId} ({c.trigger})</div>
              <div className="text-[#64748B]">{isAr ? 'الحالة:' : 'Status:'} <b>{c.status}</b></div>
            </div>
            {c.status !== 'CLEARED' ? (
              <button type="button" onClick={() => void advance(c.id)} className="min-h-[40px] px-4 rounded-lg bg-[#0F766E] text-white font-semibold inline-flex items-center gap-1">
                <ShieldCheck className="w-4 h-4" /> {isAr ? 'الخطوة التالية' : 'Advance Step'}
              </button>
            ) : (
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> CLEARED</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AssetsIncidentsPage({ lang, onError }: { lang: Lang; onError: (m: string) => void }) {
  const isAr = lang === 'ar';
  const [incidents, setIncidents] = useState<AnyDoc[]>([]);
  const [charges, setCharges] = useState<AnyDoc[]>([]);
  const [form, setForm] = useState({ assetTag: '', empId: '', type: 'DAMAGED', description: '', estimatedAmount: '' });

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ incidents: AnyDoc[]; charges: AnyDoc[] }>('/api/assets/incidents');
      setIncidents(r.incidents || []);
      setCharges(r.charges || []);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load incidents');
    }
  }, [onError]);
  useEffect(() => { void load(); }, [load]);

  const report = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/assets/incidents', { method: 'POST', body: JSON.stringify(form) });
    setForm({ assetTag: '', empId: '', type: 'DAMAGED', description: '', estimatedAmount: '' });
    await load();
  };

  const decideInc = async (id: string, outcome: string) => {
    await apiFetch(`/api/assets/incidents/${id}/decide`, { method: 'POST', body: JSON.stringify({ outcome }) });
    await load();
  };

  const decideCharge = async (id: string, status: string) => {
    await apiFetch(`/api/assets/charges/${id}/decide`, { method: 'POST', body: JSON.stringify({ status }) });
    await load();
  };

  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold text-[#0F172A]">{isAr ? 'البلاغات والفقدان والتلفيات والخصومات' : 'Incidents & Employee Charges'}</h2>
      <form onSubmit={report} className="bg-white border border-[#E2E8F0] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
        <input required placeholder={isAr ? 'رقم الأصل' : 'Asset Tag'} value={form.assetTag} onChange={(e) => setForm({ ...form, assetTag: e.target.value })} className="min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg" />
        <input placeholder={isAr ? 'كود الموظف' : 'Emp ID'} value={form.empId} onChange={(e) => setForm({ ...form, empId: e.target.value })} className="min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg" />
        <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white">
          {['DAMAGED', 'LOST', 'STOLEN'].map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <input required placeholder={isAr ? 'الوصف' : 'Description'} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg" />
        <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-[#DC2626] text-white font-semibold">{isAr ? 'تسجيل بلاغ' : 'Report'}</button>
      </form>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-2">
        <div className="text-xs font-semibold">{isAr ? 'البلاغات' : 'Incidents'}</div>
        {incidents.length === 0 ? <div className="text-xs text-[#64748B]">{isAr ? 'لا توجد بلاغات.' : 'No incidents reported.'}</div> : incidents.map((inc) => (
          <div key={inc.id} className="text-xs border border-[#E2E8F0] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div><b>{inc.type}</b> · {inc.assetTag} — {inc.description} <span className="text-[#64748B]">({inc.outcome || inc.status})</span></div>
            {inc.status === 'OPEN' && (
              <div className="flex flex-wrap gap-1">
                {['REPAIR', 'WRITE_OFF', 'CHARGE_EMPLOYEE', 'INSURANCE_CLAIM'].map((o) => (
                  <button key={o} type="button" onClick={() => void decideInc(inc.id, o)} className="px-2 py-1 rounded border border-[#E2E8F0] hover:bg-slate-50 text-[10px] font-medium">{o}</button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-2">
        <div className="text-xs font-semibold">{isAr ? 'مطالبات الخصم (تتطلب موافقة وإرسال للرواتب)' : 'Employee Charges (Consent & Payroll Hook)'}</div>
        {charges.length === 0 ? <div className="text-xs text-[#64748B]">{isAr ? 'لا توجد خصومات.' : 'No charges.'}</div> : charges.map((ch) => (
          <div key={ch.id} className="text-xs border border-[#E2E8F0] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div><b>{ch.assetTag}</b> · {ch.empId} — {ch.amount} EGP <span className="text-[#64748B]">({ch.status})</span></div>
            <div className="flex flex-wrap gap-1">
              {ch.status === 'PROPOSED' && <button type="button" onClick={() => void decideCharge(ch.id, 'HR_REVIEW')} className="px-2 py-1 rounded bg-sky-50 text-sky-700 border border-sky-200">HR Review</button>}
              {ch.status === 'HR_REVIEW' && <button type="button" onClick={() => void decideCharge(ch.id, 'EMPLOYEE_ACK')} className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">Emp Ack</button>}
              {ch.status === 'EMPLOYEE_ACK' && <button type="button" onClick={() => void decideCharge(ch.id, 'FINANCE')} className="px-2 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200">Finance</button>}
              {ch.status === 'FINANCE' && <button type="button" onClick={() => void decideCharge(ch.id, 'SENT_TO_PAYROLL')} className="px-2 py-1 rounded bg-[#0F766E] text-white">Send to Payroll</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AssetsMaintenancePage({ lang, onError }: { lang: Lang; onError: (m: string) => void }) {
  const isAr = lang === 'ar';
  const [records, setRecords] = useState<AnyDoc[]>([]);
  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ records: AnyDoc[] }>('/api/assets/maintenance');
      setRecords(r.records || []);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load maintenance');
    }
  }, [onError]);
  useEffect(() => { void load(); }, [load]);

  const complete = async (id: string) => {
    const nextYear = new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);
    await apiFetch(`/api/assets/maintenance/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'COMPLETED', nextDueDate: nextYear }) });
    await load();
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-[#0F172A]">{isAr ? 'الصيانة والمعايرة والضمان' : 'Maintenance & Calibration'}</h2>
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
            <tr>
              <th className="p-3 text-start">{isAr ? 'الأصل' : 'Asset'}</th>
              <th className="p-3 text-start">{isAr ? 'النوع' : 'Type'}</th>
              <th className="p-3 text-start">{isAr ? 'الاستحقاق' : 'Due Date'}</th>
              <th className="p-3 text-start">{isAr ? 'الحالة' : 'Status'}</th>
              <th className="p-3 text-start">{isAr ? 'إجراء' : 'Action'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {records.length === 0 ? (
              <tr><td colSpan={5} className="p-6 text-center text-[#64748B]">{isAr ? 'لا توجد سجلات.' : 'No maintenance records.'}</td></tr>
            ) : records.map((m) => (
              <tr key={m.id}>
                <td className="p-3"><div className="font-mono font-semibold text-[#0F766E]">{m.assetTag}</div><div className="text-[11px] text-[#64748B]">{m.itemName}</div></td>
                <td className="p-3">{m.type}</td>
                <td className="p-3">{m.dueDate}</td>
                <td className="p-3">{m.status}</td>
                <td className="p-3">{m.status !== 'COMPLETED' && <button type="button" onClick={() => void complete(m.id)} className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white">{isAr ? 'إتمام (+1 سنة)' : 'Complete (+1y)'}</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AssetsAuditsPage({ lang, onError }: { lang: Lang; onError: (m: string) => void }) {
  const isAr = lang === 'ar';
  const [audits, setAudits] = useState<AnyDoc[]>([]);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('STOCKTAKE');
  const [lineTag, setLineTag] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ audits: AnyDoc[] }>('/api/assets/audits');
      setAudits(r.audits || []);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load audits');
    }
  }, [onError]);
  useEffect(() => { void load(); }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/assets/audits', { method: 'POST', body: JSON.stringify({ name, kind }) });
    setName('');
    await load();
  };

  const addLine = async (auditId: string, result: string) => {
    if (!lineTag.trim()) return;
    await apiFetch(`/api/assets/audits/${auditId}/line`, { method: 'POST', body: JSON.stringify({ assetTag: lineTag.trim(), result }) });
    setLineTag('');
    await load();
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-[#0F172A]">{isAr ? 'الجرد وحملات تأكيد العهد' : 'Audits & Custody Confirmation'}</h2>
      <form onSubmit={create} className="bg-white border border-[#E2E8F0] rounded-2xl p-3 flex flex-wrap gap-2 text-xs">
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder={isAr ? 'اسم حملة الجرد' : 'Audit / campaign name'} className="min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg flex-1 min-w-[180px]" />
        <select value={kind} onChange={(e) => setKind(e.target.value)} className="min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white">
          <option value="STOCKTAKE">{isAr ? 'جرد مخزن' : 'Stocktake'}</option>
          <option value="CUSTODY_CONFIRMATION">{isAr ? 'تأكيد عهد' : 'Custody Confirmation'}</option>
        </select>
        <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-[#0F766E] text-white font-semibold">{isAr ? 'إنشاء' : 'Create'}</button>
      </form>
      {audits.map((a) => (
        <div key={a.id} className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-2 text-xs">
          <div className="font-semibold text-sm">{a.name} <span className="text-xs text-[#64748B]">({a.kind} · {(a.lines || []).length} lines)</span></div>
          <div className="flex flex-wrap gap-2">
            <input value={lineTag} onChange={(e) => setLineTag(e.target.value)} placeholder="AST-TOL-0001" className="min-h-[36px] px-2.5 border border-[#E2E8F0] rounded-lg font-mono" />
            <button type="button" onClick={() => void addLine(a.id, 'FOUND')} className="px-3 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">FOUND</button>
            <button type="button" onClick={() => void addLine(a.id, 'MISSING')} className="px-3 rounded-lg bg-red-50 text-red-700 border border-red-200">MISSING</button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function AssetsReportsPage({ lang, onError }: { lang: Lang; onError: (m: string) => void }) {
  const isAr = lang === 'ar';
  const [rep, setRep] = useState<AnyDoc | null>(null);
  useEffect(() => {
    apiFetch<AnyDoc>('/api/assets/reports').then(setRep).catch((e) => onError(e instanceof Error ? e.message : 'Failed to load reports'));
  }, [onError]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-[#0F172A]">{isAr ? 'التقارير والإهلاك' : 'Reports & Depreciation'}</h2>
        <button type="button" onClick={() => window.print()} className="min-h-[40px] px-4 rounded-lg border border-[#E2E8F0] bg-white text-xs font-medium inline-flex items-center gap-1.5">
          <Printer className="w-4 h-4" /> {isAr ? 'طباعة / PDF' : 'Print / PDF'}
        </button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4"><div className="text-[#64748B]">{isAr ? 'الأصول' : 'Total Items'}</div><div className="text-xl font-bold mt-1">{rep?.totalItems ?? 0}</div></div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4"><div className="text-[#64748B]">{isAr ? 'متأخرات الإرجاع' : 'Overdue'}</div><div className="text-xl font-bold mt-1 text-[#DC2626]">{rep?.overdue?.length ?? 0}</div></div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4"><div className="text-[#64748B]">{isAr ? 'نقص مخزون' : 'Low Stock'}</div><div className="text-xl font-bold mt-1 text-[#B45309]">{rep?.lowStock?.length ?? 0}</div></div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4"><div className="text-[#64748B]">{isAr ? 'فروقات الجرد' : 'Audit Variances'}</div><div className="text-xl font-bold mt-1">{rep?.varianceLines?.length ?? 0}</div></div>
      </div>
      {rep?.canValue && (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
          <div className="p-3 border-b border-[#E2E8F0] text-xs font-semibold">{isAr ? 'جدول الإهلاك (القسط الثابت)' : 'Straight-Line Depreciation Schedule'}</div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] text-[#64748B]"><tr><th className="p-2.5 text-start">Tag</th><th className="p-2.5 text-start">Item</th><th className="p-2.5 text-start">Cost</th><th className="p-2.5 text-start">Monthly Dep</th><th className="p-2.5 text-start">Book Value</th></tr></thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {(rep.depreciation || []).map((d: AnyDoc) => (
                  <tr key={d.assetTag}><td className="p-2.5 font-mono">{d.assetTag}</td><td className="p-2.5">{d.name}</td><td className="p-2.5 tabular-nums">{Number(d.cost).toLocaleString()}</td><td className="p-2.5 tabular-nums">{Number(d.monthlyDep).toLocaleString()}</td><td className="p-2.5 tabular-nums font-semibold text-[#0F766E]">{Number(d.bookValue).toLocaleString()}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function AssetsSettingsPage({
  lang,
  bootstrap,
  onRefresh,
  onError,
}: {
  lang: Lang;
  bootstrap: AnyDoc | null;
  onRefresh: () => void;
  onError: (m: string) => void;
}) {
  const isAr = lang === 'ar';
  const s = bootstrap?.settings || {};
  const categories: AnyDoc[] = bootstrap?.categories || [];
  const locations: AnyDoc[] = bootstrap?.locations || [];
  const attendanceSites: AnyDoc[] = bootstrap?.attendanceSites || [];

  const [form, setForm] = useState({
    tagFormat: s.tagFormat || 'AST-{CAT}-{SEQ}',
    financeApprovalThreshold: String(s.financeApprovalThreshold ?? 15000),
    calibrationMode: s.calibrationMode || 'WARN',
    lostBadgeFee: String(s.lostBadgeFee ?? 150),
    maxDeductionPct: String(s.maxDeductionPct ?? 25),
  });
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!bootstrap?.settings) return;
    const ns = bootstrap.settings;
    setForm({
      tagFormat: ns.tagFormat || 'AST-{CAT}-{SEQ}',
      financeApprovalThreshold: String(ns.financeApprovalThreshold ?? 15000),
      calibrationMode: ns.calibrationMode || 'WARN',
      lostBadgeFee: String(ns.lostBadgeFee ?? 150),
      maxDeductionPct: String(ns.maxDeductionPct ?? 25),
    });
  }, [bootstrap?.settings]);

  // Category form state
  const emptyCat = { id: '', code: '', nameEn: '', nameAr: '', kind: 'GENERAL', usefulLifeMonths: '48', active: true };
  const [catForm, setCatForm] = useState(emptyCat);
  const [savingCat, setSavingCat] = useState(false);

  // Location form state
  const emptyLoc = { id: '', code: '', nameEn: '', nameAr: '', type: 'SITE_STORE', siteId: '', parentId: '', active: true };
  const [locForm, setLocForm] = useState(emptyLoc);
  const [savingLoc, setSavingLoc] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/assets/settings', {
        method: 'POST',
        body: JSON.stringify({
          tagFormat: form.tagFormat,
          financeApprovalThreshold: Number(form.financeApprovalThreshold),
          calibrationMode: form.calibrationMode,
          lostBadgeFee: Number(form.lostBadgeFee),
          maxDeductionPct: Number(form.maxDeductionPct),
        }),
      });
      setMsg(isAr ? 'تم حفظ الإعدادات بنجاح' : 'Settings saved');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save settings');
    }
  };

  const saveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catForm.code.trim() || !catForm.nameEn.trim()) return;
    setSavingCat(true);
    try {
      await apiFetch('/api/assets/categories', {
        method: 'POST',
        body: JSON.stringify({
          ...(catForm.id ? { id: catForm.id } : {}),
          code: catForm.code.trim().toUpperCase(),
          nameEn: catForm.nameEn.trim(),
          nameAr: catForm.nameAr.trim() || catForm.nameEn.trim(),
          kind: catForm.kind,
          usefulLifeMonths: Number(catForm.usefulLifeMonths) || 48,
          active: catForm.active,
        }),
      });
      setMsg(
        catForm.id
          ? isAr ? 'تم تحديث الفئة بنجاح' : 'Category updated'
          : isAr ? 'تمت إضافة الفئة بنجاح وستظهر في باقي الأقسام' : 'Category added and now available across all sections'
      );
      setCatForm(emptyCat);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save category');
    } finally {
      setSavingCat(false);
    }
  };

  const toggleCategoryActive = async (c: AnyDoc) => {
    try {
      await apiFetch('/api/assets/categories', {
        method: 'POST',
        body: JSON.stringify({
          id: c.id,
          code: c.code,
          nameEn: c.nameEn,
          nameAr: c.nameAr,
          kind: c.kind,
          usefulLifeMonths: c.usefulLifeMonths || 48,
          customFields: Array.isArray(c.customFields) ? c.customFields : [],
          active: c.active === false,
        }),
      });
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update category');
    }
  };

  const saveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locForm.code.trim() || !locForm.nameEn.trim()) return;
    setSavingLoc(true);
    try {
      await apiFetch('/api/assets/locations', {
        method: 'POST',
        body: JSON.stringify({
          ...(locForm.id ? { id: locForm.id } : {}),
          code: locForm.code.trim().toUpperCase(),
          nameEn: locForm.nameEn.trim(),
          nameAr: locForm.nameAr.trim() || locForm.nameEn.trim(),
          type: locForm.type,
          siteId: locForm.siteId.trim(),
          parentId: locForm.parentId,
          active: locForm.active,
        }),
      });
      setMsg(
        locForm.id
          ? isAr ? 'تم تحديث الموقع بنجاح' : 'Location updated'
          : isAr ? 'تمت إضافة الموقع بنجاح وسيظهر في باقي الأقسام' : 'Location added and now available across all sections'
      );
      setLocForm(emptyLoc);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save location');
    } finally {
      setSavingLoc(false);
    }
  };

  const toggleLocationActive = async (l: AnyDoc) => {
    try {
      await apiFetch('/api/assets/locations', {
        method: 'POST',
        body: JSON.stringify({
          id: l.id,
          code: l.code,
          nameEn: l.nameEn,
          nameAr: l.nameAr,
          type: l.type,
          siteId: l.siteId || '',
          parentId: l.parentId || '',
          active: l.active === false,
        }),
      });
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update location');
    }
  };

  const runSched = async () => {
    try {
      const r = await apiFetch<AnyDoc>('/api/assets/scheduled/run', { method: 'POST' });
      setMsg(`Reminders checked: overdue=${r.overdueReturns}, calibration=${r.calibrationReminders}, warranty=${r.warrantyReminders}, lowStock=${r.ppeLowStock}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Scheduled check failed');
    }
  };

  const CAT_KINDS = ['IT', 'PHONE', 'BADGE', 'TOOL', 'VEHICLE', 'PPE', 'KEY', 'GENERAL'];
  const LOC_TYPES = ['SITE', 'SITE_STORE', 'WAREHOUSE', 'OFFICE', 'TOOL_CRIB'];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-[#0F172A]">{isAr ? 'إعدادات الأصول والعهد' : 'Assets Settings'}</h2>
        <button type="button" onClick={() => void runSched()} className="min-h-[40px] px-4 rounded-lg bg-[#B45309] text-white text-xs font-semibold inline-flex items-center gap-1.5">
          <Play className="w-3.5 h-3.5" /> {isAr ? 'تشغيل التذكيرات الآن' : 'Run Scheduled Reminders'}
        </button>
      </div>
      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-3 text-xs flex justify-between"><span>{msg}</span><button type="button" onClick={() => setMsg('')}><X className="w-4 h-4" /></button></div>}

      <form onSubmit={save} className="bg-white border border-[#E2E8F0] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div>
          <label className="font-medium block mb-1">{isAr ? 'صيغة رقم الأصل' : 'Tag Format'}</label>
          <input value={form.tagFormat} onChange={(e) => setForm({ ...form, tagFormat: e.target.value })} className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg font-mono" />
        </div>
        <div>
          <label className="font-medium block mb-1">{isAr ? 'حد موافقة المالية (جنيه)' : 'Finance Approval Threshold (EGP)'}</label>
          <input type="number" value={form.financeApprovalThreshold} onChange={(e) => setForm({ ...form, financeApprovalThreshold: e.target.value })} className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg" />
        </div>
        <div>
          <label className="font-medium block mb-1">{isAr ? 'عند انتهاء صلاحية المعايرة' : 'Overdue Calibration Policy'}</label>
          <select value={form.calibrationMode} onChange={(e) => setForm({ ...form, calibrationMode: e.target.value })} className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white">
            <option value="WARN">{isAr ? 'تحذير فقط' : 'Warn Only'}</option>
            <option value="BLOCK">{isAr ? 'منع التسليم' : 'Block Issue'}</option>
          </select>
        </div>
        <div>
          <label className="font-medium block mb-1">{isAr ? 'رسوم بدل فاقد الشارة (جنيه)' : 'Lost Badge Fee (EGP)'}</label>
          <input type="number" value={form.lostBadgeFee} onChange={(e) => setForm({ ...form, lostBadgeFee: e.target.value })} className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg" />
        </div>
        <div>
          <label className="font-medium block mb-1">{isAr ? 'الحد الأقصى للخصم % (يُراجع قانونياً)' : 'Max Deduction % (verify local law)'}</label>
          <input type="number" value={form.maxDeductionPct} onChange={(e) => setForm({ ...form, maxDeductionPct: e.target.value })} className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg" />
        </div>
        <div className="sm:col-span-2 flex justify-end">
          <button type="submit" className="min-h-[40px] px-5 rounded-lg bg-[#0F766E] text-white font-semibold">{isAr ? 'حفظ الإعدادات' : 'Save Settings'}</button>
        </div>
      </form>

      {/* Categories Management */}
      <section className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A]">{isAr ? 'فئات الأصول' : 'Asset Categories'}</h3>
          <p className="text-[11px] text-[#64748B]">
            {isAr
              ? 'الفئات المضافة هنا تظهر تلقائياً في السجل والطلبات وباقي أقسام الوحدة.'
              : 'Categories added here automatically appear in the Register, Requests, and other sections.'}
          </p>
        </div>

        <form onSubmit={saveCategory} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3">
          <div>
            <label htmlFor="cat-code" className="font-medium text-[#0F172A] block mb-1">{isAr ? 'الكود *' : 'Code *'}</label>
            <input
              id="cat-code"
              required
              maxLength={8}
              placeholder={isAr ? 'مثال: LAP' : 'e.g. LAP'}
              value={catForm.code}
              onChange={(e) => setCatForm({ ...catForm, code: e.target.value.toUpperCase() })}
              className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white font-mono"
            />
          </div>
          <div>
            <label htmlFor="cat-name-en" className="font-medium text-[#0F172A] block mb-1">{isAr ? 'الاسم (إنجليزي) *' : 'Name (English) *'}</label>
            <input
              id="cat-name-en"
              required
              placeholder={isAr ? 'مثال: Laptops' : 'e.g. Laptops'}
              value={catForm.nameEn}
              onChange={(e) => setCatForm({ ...catForm, nameEn: e.target.value })}
              className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white"
            />
          </div>
          <div>
            <label htmlFor="cat-name-ar" className="font-medium text-[#0F172A] block mb-1">{isAr ? 'الاسم (عربي)' : 'Name (Arabic)'}</label>
            <input
              id="cat-name-ar"
              placeholder={isAr ? 'مثال: أجهزة لابتوب' : 'e.g. أجهزة لابتوب'}
              value={catForm.nameAr}
              onChange={(e) => setCatForm({ ...catForm, nameAr: e.target.value })}
              className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white"
            />
          </div>
          <div>
            <label htmlFor="cat-kind" className="font-medium text-[#0F172A] block mb-1">{isAr ? 'نوع الفئة' : 'Category Kind'}</label>
            <select
              id="cat-kind"
              value={catForm.kind}
              onChange={(e) => setCatForm({ ...catForm, kind: e.target.value })}
              className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white"
            >
              {CAT_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="cat-life" className="font-medium text-[#0F172A] block mb-1">{isAr ? 'العمر الافتراضي (شهر)' : 'Useful Life (Months)'}</label>
            <input
              id="cat-life"
              type="number"
              min={1}
              placeholder="48"
              value={catForm.usefulLifeMonths}
              onChange={(e) => setCatForm({ ...catForm, usefulLifeMonths: e.target.value })}
              className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white"
            />
          </div>
          <div className="flex gap-1.5">
            <button
              type="submit"
              disabled={savingCat}
              className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#0F766E] text-white font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {catForm.id ? (isAr ? 'تحديث' : 'Update') : (isAr ? 'إضافة' : 'Add')}
            </button>
            {catForm.id && (
              <button type="button" onClick={() => setCatForm(emptyCat)} className="min-h-[40px] px-2.5 rounded-lg border border-[#E2E8F0] bg-white">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>

        <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="p-2.5 text-start">{isAr ? 'الكود' : 'Code'}</th>
                <th className="p-2.5 text-start">{isAr ? 'الاسم' : 'Name'}</th>
                <th className="p-2.5 text-start">{isAr ? 'النوع' : 'Kind'}</th>
                <th className="p-2.5 text-start">{isAr ? 'العمر (شهر)' : 'Useful Life'}</th>
                <th className="p-2.5 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                <th className="p-2.5 text-start">{isAr ? 'إجراء' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {categories.length === 0 ? (
                <tr><td colSpan={6} className="p-4 text-center text-[#64748B]">{isAr ? 'لا توجد فئات بعد.' : 'No categories yet.'}</td></tr>
              ) : categories.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="p-2.5 font-mono font-semibold text-[#0F766E]">{c.code}</td>
                  <td className="p-2.5">
                    <div className="font-medium text-[#0F172A]">{c.nameEn}</div>
                    {c.nameAr && <div className="text-[11px] text-[#64748B]">{c.nameAr}</div>}
                  </td>
                  <td className="p-2.5">{c.kind}</td>
                  <td className="p-2.5 tabular-nums">{c.usefulLifeMonths ?? 48} {isAr ? 'شهر' : 'mo'}</td>
                  <td className="p-2.5">
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${c.active === false ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                      {c.active === false ? (isAr ? 'غير نشط' : 'Inactive') : (isAr ? 'نشط' : 'Active')}
                    </span>
                  </td>
                  <td className="p-2.5 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCatForm({
                        id: c.id,
                        code: c.code || '',
                        nameEn: c.nameEn || '',
                        nameAr: c.nameAr || '',
                        kind: c.kind || 'GENERAL',
                        usefulLifeMonths: String(c.usefulLifeMonths ?? 48),
                        active: c.active !== false,
                      })}
                      className="px-2.5 py-1 rounded-lg border border-[#E2E8F0] hover:bg-slate-100"
                    >
                      {isAr ? 'تعديل' : 'Edit'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleCategoryActive(c)}
                      className="px-2.5 py-1 rounded-lg border border-[#E2E8F0] hover:bg-slate-100"
                    >
                      {c.active === false ? (isAr ? 'تفعيل' : 'Enable') : (isAr ? 'تعطيل' : 'Disable')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Locations Management */}
      <section className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A]">{isAr ? 'المواقع والمخازن' : 'Locations & Sites'}</h3>
          <p className="text-[11px] text-[#64748B]">
            {isAr
              ? 'المواقع والمخازن المضافة هنا تظهر تلقائياً في فلتر لوحة التحكم وسجل الأصول.'
              : 'Locations and stores added here automatically appear in the Dashboard site filter and Register.'}
          </p>
        </div>

        <form onSubmit={saveLocation} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3">
          <div>
            <label htmlFor="loc-code" className="font-medium text-[#0F172A] block mb-1">{isAr ? 'الكود *' : 'Code *'}</label>
            <input
              id="loc-code"
              required
              maxLength={16}
              placeholder={isAr ? 'مثال: CAI-WH1' : 'e.g. CAI-WH1'}
              value={locForm.code}
              onChange={(e) => setLocForm({ ...locForm, code: e.target.value.toUpperCase() })}
              className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white font-mono"
            />
          </div>
          <div>
            <label htmlFor="loc-name-en" className="font-medium text-[#0F172A] block mb-1">{isAr ? 'الاسم (إنجليزي) *' : 'Name (English) *'}</label>
            <input
              id="loc-name-en"
              required
              placeholder={isAr ? 'مثال: Main Warehouse' : 'e.g. Main Warehouse'}
              value={locForm.nameEn}
              onChange={(e) => setLocForm({ ...locForm, nameEn: e.target.value })}
              className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white"
            />
          </div>
          <div>
            <label htmlFor="loc-name-ar" className="font-medium text-[#0F172A] block mb-1">{isAr ? 'الاسم (عربي)' : 'Name (Arabic)'}</label>
            <input
              id="loc-name-ar"
              placeholder={isAr ? 'مثال: المخزن الرئيسي' : 'e.g. المخزن الرئيسي'}
              value={locForm.nameAr}
              onChange={(e) => setLocForm({ ...locForm, nameAr: e.target.value })}
              className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white"
            />
          </div>
          <div>
            <label htmlFor="loc-type" className="font-medium text-[#0F172A] block mb-1">{isAr ? 'نوع الموقع' : 'Location Type'}</label>
            <select
              id="loc-type"
              value={locForm.type}
              onChange={(e) => setLocForm({ ...locForm, type: e.target.value })}
              className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white"
            >
              {LOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="loc-site" className="font-medium text-[#0F172A] block mb-1">{isAr ? 'معرف الموقع (Site ID)' : 'Site ID'}</label>
            <input
              id="loc-site"
              placeholder={isAr ? 'مثال: CAIRO-HQ' : 'e.g. CAIRO-HQ'}
              value={locForm.siteId}
              onChange={(e) => setLocForm({ ...locForm, siteId: e.target.value })}
              className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white"
            />
          </div>
          <div>
            <label htmlFor="loc-parent" className="font-medium text-[#0F172A] block mb-1">{isAr ? 'الموقع الأب' : 'Parent Location'}</label>
            <select
              id="loc-parent"
              value={locForm.parentId}
              onChange={(e) => {
                const nextParentId = e.target.value;
                const matchedSite = attendanceSites.find((st) => st.id === nextParentId);
                setLocForm({
                  ...locForm,
                  parentId: nextParentId,
                  siteId: !locForm.siteId && matchedSite?.code ? matchedSite.code : locForm.siteId,
                });
              }}
              className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white"
            >
              <option value="">{isAr ? 'بدون موقع أب' : 'No Parent'}</option>
              {attendanceSites.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.code ? `${st.code} — ` : ''}{isAr ? st.nameAr : st.nameEn}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-1.5">
            <button
              type="submit"
              disabled={savingLoc}
              className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#0F766E] text-white font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {locForm.id ? (isAr ? 'تحديث' : 'Update') : (isAr ? 'إضافة' : 'Add')}
            </button>
            {locForm.id && (
              <button type="button" onClick={() => setLocForm(emptyLoc)} className="min-h-[40px] px-2.5 rounded-lg border border-[#E2E8F0] bg-white">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>

        <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="p-2.5 text-start">{isAr ? 'الكود' : 'Code'}</th>
                <th className="p-2.5 text-start">{isAr ? 'الاسم' : 'Name'}</th>
                <th className="p-2.5 text-start">{isAr ? 'النوع' : 'Type'}</th>
                <th className="p-2.5 text-start">{isAr ? 'الموقع (Site)' : 'Site ID'}</th>
                <th className="p-2.5 text-start">{isAr ? 'الأب' : 'Parent'}</th>
                <th className="p-2.5 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                <th className="p-2.5 text-start">{isAr ? 'إجراء' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {locations.length === 0 ? (
                <tr><td colSpan={7} className="p-4 text-center text-[#64748B]">{isAr ? 'لا توجد مواقع بعد.' : 'No locations yet.'}</td></tr>
              ) : locations.map((l) => {
                const parentSite = attendanceSites.find((st) => st.id === l.parentId);
                const parentLoc = !parentSite ? locations.find((p) => p.id === l.parentId) : undefined;
                const parent = parentSite || parentLoc;
                return (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="p-2.5 font-mono font-semibold text-[#0F766E]">{l.code}</td>
                    <td className="p-2.5">
                      <div className="font-medium text-[#0F172A]">{l.nameEn}</div>
                      {l.nameAr && <div className="text-[11px] text-[#64748B]">{l.nameAr}</div>}
                    </td>
                    <td className="p-2.5">{l.type}</td>
                    <td className="p-2.5 font-mono text-[#64748B]">{l.siteId || '-'}</td>
                    <td className="p-2.5 text-[#64748B]">{parent ? (isAr ? parent.nameAr : parent.nameEn) : '-'}</td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${l.active === false ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                        {l.active === false ? (isAr ? 'غير نشط' : 'Inactive') : (isAr ? 'نشط' : 'Active')}
                      </span>
                    </td>
                    <td className="p-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLocForm({
                          id: l.id,
                          code: l.code || '',
                          nameEn: l.nameEn || '',
                          nameAr: l.nameAr || '',
                          type: l.type || 'SITE_STORE',
                          siteId: l.siteId || '',
                          parentId: l.parentId || '',
                          active: l.active !== false,
                        })}
                        className="px-2.5 py-1 rounded-lg border border-[#E2E8F0] hover:bg-slate-100"
                      >
                        {isAr ? 'تعديل' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleLocationActive(l)}
                        className="px-2.5 py-1 rounded-lg border border-[#E2E8F0] hover:bg-slate-100"
                      >
                        {l.active === false ? (isAr ? 'تفعيل' : 'Enable') : (isAr ? 'تعطيل' : 'Disable')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
