import { useEffect, useState, useCallback, useMemo } from 'react';
import { Download, Plus, History, X, RotateCcw, CheckCircle2, Pencil, PauseCircle, PlayCircle, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';
import type {
  Employee,
  HolidayEntry,
  LeaveBalance,
  LeaveBlackout,
  LeaveCompOff,
  LeaveCoverageRule,
  LeaveLedgerEntry,
  LeavePlan,
  LeaveRequest,
  LeaveType,
} from '../../types.ts';
import { LeaveStatusBadge } from './LeaveCorePages.tsx';

interface CommonProps {
  lang: Lang;
  isHr: boolean;
  isManager: boolean;
  myEmpId: string;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function LeaveBalancesPage({ lang, isHr, onError, onNotice }: CommonProps) {
  const [balances, setBalances] = useState<Array<LeaveBalance & { typeNameEn?: string; typeNameAr?: string; unit?: string; color?: string }>>([]);
  const [year, setYear] = useState(() => new Date().getUTCFullYear());
  const [loading, setLoading] = useState(true);
  const [ledgerTarget, setLedgerTarget] = useState<{ empId: string; typeId: string; name: string } | null>(null);
  const [ledgerEntries, setLedgerEntries] = useState<LeaveLedgerEntry[]>([]);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [adjForm, setAdjForm] = useState({ empId: '', typeId: '', days: 1, note: '' });
  const [editTarget, setEditTarget] = useState<(LeaveBalance & { typeNameEn?: string; typeNameAr?: string }) | null>(null);
  const [editForm, setEditForm] = useState({ available: 0, note: '' });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkEmpIds, setBulkEmpIds] = useState<string[]>([]);
  const [bulkTypeIds, setBulkTypeIds] = useState<string[]>([]);
  const [bulkUseDefault, setBulkUseDefault] = useState(true);
  const [bulkDays, setBulkDays] = useState(1);
  const [bulkNote, setBulkNote] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ balances: typeof balances }>(`/api/leave/balances?year=${year}`);
      setBalances(res.balances || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load balances');
    } finally {
      setLoading(false);
    }
  }, [year, onError]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!isHr) return;
    apiFetch<{ types: LeaveType[] }>('/api/leave/types')
      .then((r) => {
        const list = r.types || [];
        setTypes(list);
        if (list.length > 0) {
          setAdjForm((prev) => ({
            ...prev,
            typeId: prev.typeId && list.some((x) => x.id === prev.typeId) ? prev.typeId : list[0].id,
          }));
        }
      })
      .catch(() => {});
    apiFetch<{ employees: Employee[] }>('/api/employees?limit=200').then((r) => setEmployees(r.employees || [])).catch(() => {});
  }, [isHr]);

  const openLedger = async (empId: string, typeId: string, name: string) => {
    setLedgerTarget({ empId, typeId, name });
    try {
      const res = await apiFetch<{ entries: LeaveLedgerEntry[] }>(`/api/leave/ledger?empId=${empId}&typeId=${typeId}&year=${year}`);
      setLedgerEntries(res.entries || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load ledger');
    }
  };

  const submitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const effectiveTypeId = adjForm.typeId && types.some((x) => x.id === adjForm.typeId)
        ? adjForm.typeId
        : (types[0]?.id || '');
      if (!effectiveTypeId) {
        onError(lang === 'ar' ? 'يرجى اختيار نوع الإجازة.' : 'Please select a leave type.');
        return;
      }
      await apiFetch('/api/leave/balances/adjust', {
        method: 'POST',
        body: JSON.stringify({
          ...adjForm,
          typeId: effectiveTypeId,
          year,
          days: Number(adjForm.days),
          note: adjForm.note.trim(),
        }),
      });
      onNotice(lang === 'ar' ? 'تم تسجيل التسوية في السجل وتحديث الرصيد.' : 'Adjustment appended to ledger and balance updated.');
      setAdjustOpen(false);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Adjustment failed');
    }
  };

  const openEdit = (b: LeaveBalance & { typeNameEn?: string; typeNameAr?: string }) => {
    setEditTarget(b);
    setEditForm({ available: Number(b.available || 0), note: '' });
  };

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      await apiFetch(`/api/leave/balances/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ available: Number(editForm.available), note: editForm.note.trim() }),
      });
      onNotice(lang === 'ar' ? 'تم تحديث الرصيد بنجاح.' : 'Balance updated.');
      setEditTarget(null);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const toggleSuspend = async (b: LeaveBalance) => {
    const isSusp = Boolean(b.suspended || b.status === 'SUSPENDED');
    try {
      await apiFetch(`/api/leave/balances/${b.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ suspended: !isSusp }),
      });
      onNotice(
        !isSusp
          ? (lang === 'ar' ? 'تم إيقاف الرصيد مؤقتاً.' : 'Balance suspended.')
          : (lang === 'ar' ? 'تم إعادة تفعيل الرصيد.' : 'Balance reactivated.')
      );
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const deleteBalance = async (id: string) => {
    try {
      await apiFetch(`/api/leave/balances/${id}`, { method: 'DELETE' });
      onNotice(lang === 'ar' ? 'تم حذف الرصيد.' : 'Balance deleted.');
      setConfirmDeleteId(null);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const toggleInList = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const submitBulk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bulkEmpIds.length === 0 || bulkTypeIds.length === 0) {
      onError(lang === 'ar' ? 'اختر موظفاً واحداً ونوع إجازة واحداً على الأقل.' : 'Select at least one employee and one leave type.');
      return;
    }
    setBulkBusy(true);
    try {
      const res = await apiFetch<{ count: number; skipped: number }>('/api/leave/balances/bulk-add', {
        method: 'POST',
        body: JSON.stringify({
          empIds: bulkEmpIds,
          typeIds: bulkTypeIds,
          year,
          useTypeDefault: bulkUseDefault,
          days: bulkUseDefault ? undefined : Number(bulkDays),
          note: bulkNote.trim(),
        }),
      });
      onNotice(
        lang === 'ar'
          ? `تمت إضافة ${res.count} رصيد بنجاح${res.skipped ? ` (تم تخطي ${res.skipped})` : ''}.`
          : `Added ${res.count} balance record(s)${res.skipped ? ` (${res.skipped} skipped)` : ''}.`
      );
      setBulkOpen(false);
      setBulkEmpIds([]);
      setBulkTypeIds([]);
      setBulkNote('');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Bulk add failed');
    } finally {
      setBulkBusy(false);
    }
  };

  const sortedBalances = useMemo(() => {
    const locale = lang === 'ar' ? 'ar' : 'en';
    const empName = (b: typeof balances[number]) =>
      lang === 'ar' ? (b.empNameAr || b.empNameEn || b.empId) : (b.empNameEn || b.empId);
    const typeName = (b: typeof balances[number]) =>
      lang === 'ar' ? (b.typeNameAr || b.typeNameEn || b.typeId) : (b.typeNameEn || b.typeId);
    return [...balances].sort((a, b) => {
      const byEmp = empName(a).localeCompare(empName(b), locale, { sensitivity: 'base' });
      if (byEmp !== 0) return byEmp;
      return typeName(a).localeCompare(typeName(b), locale, { sensitivity: 'base' });
    });
  }, [balances, lang]);

  const sortedEmployees = useMemo(() => {
    const locale = lang === 'ar' ? 'ar' : 'en';
    const empName = (e: Employee) =>
      lang === 'ar' ? (e.nameAr || e.nameEn || e.empNo) : (e.nameEn || e.empNo);
    return [...employees].sort((a, b) => empName(a).localeCompare(empName(b), locale, { sensitivity: 'base' }));
  }, [employees, lang]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? 'أرصدة الإجازات' : 'Leave Balances'}</h2>
          <input
            type="number"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-24 px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-lg"
          />
        </div>
        {isHr && (
          <div className="flex items-center gap-2">
            <a
              href={`/api/leave/export?kind=balances&year=${year}`}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'تصدير CSV' : 'Export CSV'}</span>
            </a>
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#0F766E] text-[#0F766E] bg-teal-50/40 rounded-lg hover:bg-teal-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'إضافة متعددة' : 'Bulk Add'}</span>
            </button>
            <button
              type="button"
              onClick={() => setAdjustOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'تسوية رصيد' : 'Adjust Balance'}</span>
            </button>
          </div>
        )}
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#64748B]">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>
        ) : balances.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#64748B]">{lang === 'ar' ? 'لا توجد أرصدة لهذه السنة.' : 'No balance records for this year.'}</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] text-[#64748B] uppercase">
              <tr>
                <th className="px-4 py-3 text-start">{lang === 'ar' ? 'الموظف' : 'Employee'}</th>
                <th className="px-4 py-3 text-start">{lang === 'ar' ? 'النوع' : 'Type'}</th>
                <th className="px-4 py-3 text-end">{lang === 'ar' ? 'مستحق' : 'Entitled'}</th>
                <th className="px-4 py-3 text-end">{lang === 'ar' ? 'مرحل' : 'Carried'}</th>
                <th className="px-4 py-3 text-end">{lang === 'ar' ? 'مستخدم' : 'Used'}</th>
                <th className="px-4 py-3 text-end">{lang === 'ar' ? 'محجوز' : 'Reserved'}</th>
                <th className="px-4 py-3 text-end">{lang === 'ar' ? 'متاح' : 'Available'}</th>
                <th className="px-4 py-3 text-start">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                <th className="px-4 py-3 text-end">{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {sortedBalances.map((b) => {
                const isSusp = Boolean(b.suspended || b.status === 'SUSPENDED');
                return (
                <tr key={b.id} className={isSusp ? 'opacity-70 bg-slate-50/50' : ''}>
                  <td className="px-4 py-3 font-medium text-[#0F172A]">{lang === 'ar' ? (b.empNameAr || b.empNameEn || b.empId) : (b.empNameEn || b.empId)}</td>
                  <td className="px-4 py-3">{lang === 'ar' ? b.typeNameAr : b.typeNameEn}</td>
                  <td className="px-4 py-3 text-end tabular-nums">{b.entitled}</td>
                  <td className="px-4 py-3 text-end tabular-nums">{b.carried}</td>
                  <td className="px-4 py-3 text-end tabular-nums">{b.used}</td>
                  <td className="px-4 py-3 text-end tabular-nums">{b.reserved}</td>
                  <td className="px-4 py-3 text-end tabular-nums font-semibold text-[#0F766E]">{b.available}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium ${isSusp ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-teal-50 text-[#0F766E]'}`}>
                      {isSusp ? (lang === 'ar' ? 'موقوف' : 'Suspended') : (lang === 'ar' ? 'نشط' : 'Active')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-end">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        title={lang === 'ar' ? 'السجل' : 'Ledger'}
                        onClick={() => openLedger(b.empId, b.typeId, `${b.empNameEn || b.empId} — ${b.typeNameEn || b.typeId}`)}
                        className="p-1.5 text-[#0F766E] hover:bg-teal-50 rounded-md"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                      {isHr && (
                        <>
                          <button
                            type="button"
                            title={lang === 'ar' ? 'تعديل' : 'Edit'}
                            onClick={() => openEdit(b)}
                            className="p-1.5 text-[#64748B] hover:text-[#0F766E] hover:bg-teal-50 rounded-md"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title={isSusp ? (lang === 'ar' ? 'تفعيل' : 'Activate') : (lang === 'ar' ? 'إيقاف مؤقت' : 'Suspend')}
                            onClick={() => toggleSuspend(b)}
                            className={`p-1.5 rounded-md ${isSusp ? 'text-emerald-600 hover:bg-emerald-50' : 'text-amber-600 hover:bg-amber-50'}`}
                          >
                            {isSusp ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                          </button>
                          {confirmDeleteId === b.id ? (
                            <span className="inline-flex items-center gap-1 ms-1">
                              <button
                                type="button"
                                onClick={() => deleteBalance(b.id)}
                                className="px-1.5 py-0.5 text-[10px] font-medium bg-[#DC2626] text-white rounded"
                              >
                                {lang === 'ar' ? 'تأكيد' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-0.5 text-[10px] border border-[#E2E8F0] rounded"
                              >
                                {lang === 'ar' ? 'لا' : 'No'}
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              title={lang === 'ar' ? 'حذف' : 'Delete'}
                              onClick={() => setConfirmDeleteId(b.id)}
                              className="p-1.5 text-[#64748B] hover:text-[#DC2626] hover:bg-red-50 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {ledgerTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
          <div className="bg-white w-full max-w-md h-full p-5 overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div className="text-sm font-semibold text-[#0F172A] truncate">{ledgerTarget.name}</div>
              <button type="button" onClick={() => setLedgerTarget(null)}><X className="w-5 h-5 text-[#64748B]" /></button>
            </div>
            <div className="space-y-2">
              {ledgerEntries.length === 0 ? (
                <p className="text-xs text-[#64748B]">{lang === 'ar' ? 'لا توجد حركات في السجل.' : 'No ledger entries.'}</p>
              ) : ledgerEntries.map((e) => (
                <div key={e.id} className="border border-[#E2E8F0] rounded-xl p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#0F172A]">{e.kind}</span>
                    <span className={`font-mono font-semibold ${e.days >= 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'}`}>
                      {e.days >= 0 ? `+${e.days}` : e.days}
                    </span>
                  </div>
                  <div className="text-[#64748B]">{e.note}</div>
                  <div className="text-[10px] text-slate-400">{e.createdAt.slice(0, 16).replace('T', ' ')}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {adjustOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={submitAdjustment} className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{lang === 'ar' ? 'تسوية رصيد إجازة' : 'Manual Ledger Adjustment'}</h3>
              <button type="button" onClick={() => setAdjustOpen(false)}><X className="w-5 h-5 text-[#64748B]" /></button>
            </div>
            <select required value={adjForm.empId} onChange={(e) => setAdjForm({ ...adjForm, empId: e.target.value })} className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
              <option value="">{lang === 'ar' ? 'اختر موظف...' : 'Select employee...'}</option>
              {sortedEmployees.map((e) => <option key={e.id} value={e.id}>{lang === 'ar' ? (e.nameAr || e.nameEn) : e.nameEn} — {e.empNo}</option>)}
            </select>
            <select required value={adjForm.typeId} onChange={(e) => setAdjForm({ ...adjForm, typeId: e.target.value })} className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
              <option value="">{lang === 'ar' ? 'اختر نوع الإجازة...' : 'Select leave type...'}</option>
              {types.map((t) => <option key={t.id} value={t.id}>{lang === 'ar' ? t.nameAr : t.nameEn} ({t.code})</option>)}
            </select>
            <input type="number" step="0.5" required value={adjForm.days} onChange={(e) => setAdjForm({ ...adjForm, days: Number(e.target.value) })} placeholder="Days (+/-)" className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
            <textarea rows={2} value={adjForm.note} onChange={(e) => setAdjForm({ ...adjForm, note: e.target.value })} placeholder={lang === 'ar' ? 'ملاحظة / سبب (اختياري)' : 'Reason / note (optional)'} className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdjustOpen(false)} className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg">{lang === 'ar' ? 'إلغاء' : 'Cancel'}</button>
              <button type="submit" className="px-4 py-2 text-xs bg-[#0F766E] text-white rounded-lg">{lang === 'ar' ? 'حفظ' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}

      {editTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={submitEdit} className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {lang === 'ar' ? 'تعديل الرصيد المتاح' : 'Edit Leave Balance'}
              </h3>
              <button type="button" onClick={() => setEditTarget(null)}><X className="w-5 h-5 text-[#64748B]" /></button>
            </div>
            <div className="text-xs text-[#64748B]">
              {lang === 'ar' ? (editTarget.empNameAr || editTarget.empNameEn || editTarget.empId) : (editTarget.empNameEn || editTarget.empId)} — {lang === 'ar' ? editTarget.typeNameAr : editTarget.typeNameEn}
            </div>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#475569]">{lang === 'ar' ? 'الرصيد المتاح الجديد' : 'New Available Balance'}</span>
              <input
                type="number"
                step="0.5"
                required
                value={editForm.available}
                onChange={(e) => setEditForm({ ...editForm, available: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg"
              />
            </label>
            <textarea
              rows={2}
              value={editForm.note}
              onChange={(e) => setEditForm({ ...editForm, note: e.target.value })}
              placeholder={lang === 'ar' ? 'ملاحظة (اختياري)' : 'Note (optional)'}
              className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg">{lang === 'ar' ? 'إلغاء' : 'Cancel'}</button>
              <button type="submit" className="px-4 py-2 text-xs bg-[#0F766E] text-white rounded-lg">{lang === 'ar' ? 'حفظ التعديل' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      )}

      {bulkOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={submitBulk} className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0F172A]">
                {lang === 'ar' ? `إضافة أرصدة متعددة (${year})` : `Bulk Add Leave Balances (${year})`}
              </h3>
              <button type="button" onClick={() => setBulkOpen(false)}><X className="w-5 h-5 text-[#64748B]" /></button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Employees multi-select */}
              <div className="border border-[#E2E8F0] rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0F172A]">
                    {lang === 'ar' ? `الموظفون (${bulkEmpIds.length})` : `Employees (${bulkEmpIds.length})`}
                  </span>
                  <span className="space-x-2">
                    <button type="button" onClick={() => setBulkEmpIds(employees.map((e) => e.id))} className="text-[#0F766E] hover:underline">
                      {lang === 'ar' ? 'تحديد الكل' : 'All'}
                    </button>
                    <button type="button" onClick={() => setBulkEmpIds([])} className="text-[#64748B] hover:underline ms-2">
                      {lang === 'ar' ? 'مسح' : 'Clear'}
                    </button>
                  </span>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1">
                  {sortedEmployees.map((emp) => (
                    <label key={emp.id} className="flex items-center gap-2 text-xs py-1 px-1.5 rounded hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bulkEmpIds.includes(emp.id)}
                        onChange={() => setBulkEmpIds((prev) => toggleInList(prev, emp.id))}
                        className="rounded border-slate-300"
                      />
                      <span className="truncate">{lang === 'ar' ? (emp.nameAr || emp.nameEn) : emp.nameEn} — {emp.empNo}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Leave Types multi-select */}
              <div className="border border-[#E2E8F0] rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0F172A]">
                    {lang === 'ar' ? `أنواع الإجازات (${bulkTypeIds.length})` : `Leave Types (${bulkTypeIds.length})`}
                  </span>
                  <span className="space-x-2">
                    <button type="button" onClick={() => setBulkTypeIds(types.map((t) => t.id))} className="text-[#0F766E] hover:underline">
                      {lang === 'ar' ? 'تحديد الكل' : 'All'}
                    </button>
                    <button type="button" onClick={() => setBulkTypeIds([])} className="text-[#64748B] hover:underline ms-2">
                      {lang === 'ar' ? 'مسح' : 'Clear'}
                    </button>
                  </span>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1">
                  {types.map((t) => (
                    <label key={t.id} className="flex items-center justify-between gap-2 text-xs py-1 px-1.5 rounded hover:bg-slate-50 cursor-pointer">
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={bulkTypeIds.includes(t.id)}
                          onChange={() => setBulkTypeIds((prev) => toggleInList(prev, t.id))}
                          className="rounded border-slate-300"
                        />
                        <span className="truncate">{lang === 'ar' ? t.nameAr : t.nameEn} ({t.code})</span>
                      </span>
                      <span className="text-[10px] text-[#64748B] shrink-0">
                        {Number(t.yearlyCap) === 0 ? (lang === 'ar' ? 'غير محدود' : 'Unl.') : `${t.yearlyCap}`}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="bulkMode" checked={bulkUseDefault} onChange={() => setBulkUseDefault(true)} />
                <span>
                  {lang === 'ar'
                    ? 'استخدام الرصيد الافتراضي لكل نوع (مع تطبيق قاعدة سن 50+ تلقائياً)'
                    : 'Use each leave type default cap (auto-applies 50+ age rule)'}
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="bulkMode" checked={!bulkUseDefault} onChange={() => setBulkUseDefault(false)} />
                <span>{lang === 'ar' ? 'تحديد عدد أيام / ساعات موحد:' : 'Set custom days / hours for all selected:'}</span>
              </label>
              {!bulkUseDefault && (
                <input
                  type="number"
                  step="0.5"
                  required
                  value={bulkDays}
                  onChange={(e) => setBulkDays(Number(e.target.value))}
                  className="w-40 px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg"
                />
              )}
            </div>

            <textarea
              rows={2}
              value={bulkNote}
              onChange={(e) => setBulkNote(e.target.value)}
              placeholder={lang === 'ar' ? 'ملاحظة (اختياري)' : 'Note (optional)'}
              className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
              <span className="text-xs text-[#64748B]">
                {lang === 'ar'
                  ? `سيتم إضافة ${bulkEmpIds.length * bulkTypeIds.length} سجل رصيد (${bulkEmpIds.length} × ${bulkTypeIds.length})`
                  : `Will process ${bulkEmpIds.length * bulkTypeIds.length} balance record(s) (${bulkEmpIds.length} × ${bulkTypeIds.length})`}
              </span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setBulkOpen(false)} className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg">{lang === 'ar' ? 'إلغاء' : 'Cancel'}</button>
                <button type="submit" disabled={bulkBusy} className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg disabled:opacity-50">
                  {bulkBusy ? (lang === 'ar' ? 'جاري الإضافة...' : 'Adding...') : (lang === 'ar' ? 'إضافة الأرصدة' : 'Add Balances')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function LeaveActualsPage({ lang, isHr, onError, onNotice }: CommonProps) {
  const [items, setItems] = useState<LeaveRequest[]>([]);
  const [actualInput, setActualInput] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ requests: LeaveRequest[] }>('/api/leave/requests');
      const relevant = (res.requests || []).filter((r) => ['APPROVED', 'IN_PROGRESS', 'COMPLETED', 'RECALLED'].includes(r.status));
      setItems(relevant);
      const map: Record<string, number> = {};
      relevant.forEach((r) => { map[r.id] = r.actualDays ?? r.workingDays; });
      setActualInput(map);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load actuals');
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const confirm = async (id: string) => {
    try {
      await apiFetch(`/api/leave/actuals/${id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ actualDays: Number(actualInput[id] ?? 0), note: 'HR return-to-work confirmation' }),
      });
      onNotice(lang === 'ar' ? 'تم تأكيد العودة وتسوية الأيام الفعلية.' : 'Return-to-work confirmed and balance reconciled.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Confirm failed');
    }
  };

  const recall = async (id: string) => {
    try {
      await apiFetch(`/api/leave/requests/${id}/recall`, {
        method: 'POST',
        body: JSON.stringify({ actualDays: Number(actualInput[id] ?? 0), note: 'Recalled to site' }),
      });
      onNotice(lang === 'ar' ? 'تم تسجيل الاستدعاء وإرجاع الأيام غير المستخدمة.' : 'Recalled to site; unused days restored.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Recall failed');
    }
  };

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-x-auto">
      <div className="p-5 border-b border-[#E2E8F0]">
        <h2 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? 'التسوية الفعلية والعودة للعمل' : 'Actuals & Return-to-Work Reconciliation'}</h2>
      </div>
      {items.length === 0 ? (
        <div className="p-8 text-center text-xs text-[#64748B]">{lang === 'ar' ? 'لا توجد إجازات معتمدة للتسوية.' : 'No approved leaves to reconcile.'}</div>
      ) : (
        <table className="w-full text-xs">
          <thead className="bg-[#F8FAFC] text-[#64748B] uppercase">
            <tr>
              <th className="px-4 py-3 text-start">{lang === 'ar' ? 'الموظف' : 'Employee'}</th>
              <th className="px-4 py-3 text-start">{lang === 'ar' ? 'الفترة' : 'Dates'}</th>
              <th className="px-4 py-3 text-end">{lang === 'ar' ? 'المعتمد' : 'Approved'}</th>
              <th className="px-4 py-3 text-end">{lang === 'ar' ? 'الفعلي' : 'Actual'}</th>
              <th className="px-4 py-3 text-start">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
              {isHr && <th className="px-4 py-3 text-end">{lang === 'ar' ? 'إجراء' : 'Actions'}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {items.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-medium text-[#0F172A]">{lang === 'ar' ? (r.empNameAr || r.empNameEn) : r.empNameEn}</td>
                <td className="px-4 py-3 font-mono text-[#64748B]">{r.startDate} → {r.endDate}</td>
                <td className="px-4 py-3 text-end tabular-nums">{r.workingDays}</td>
                <td className="px-4 py-3 text-end">
                  {isHr && r.status !== 'COMPLETED' ? (
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={actualInput[r.id] ?? r.workingDays}
                      onChange={(e) => setActualInput((p) => ({ ...p, [r.id]: Number(e.target.value) }))}
                      className="w-16 px-2 py-1 border border-[#E2E8F0] rounded text-end"
                    />
                  ) : (
                    <span className="tabular-nums font-semibold">{r.actualDays ?? r.workingDays}</span>
                  )}
                </td>
                <td className="px-4 py-3"><LeaveStatusBadge status={r.status} lang={lang} /></td>
                {isHr && (
                  <td className="px-4 py-3 text-end space-x-2">
                    {['APPROVED', 'IN_PROGRESS'].includes(r.status) && (
                      <>
                        <button type="button" onClick={() => confirm(r.id)} className="inline-flex items-center gap-1 text-[#0F766E] font-medium hover:underline">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'تأكيد العودة' : 'Confirm'}</span>
                        </button>
                        <button type="button" onClick={() => recall(r.id)} className="inline-flex items-center gap-1 text-orange-600 font-medium hover:underline ms-2">
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'استدعاء' : 'Recall'}</span>
                        </button>
                      </>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function LeaveCalendarPage({ lang, isHr, onError }: CommonProps) {
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [holidays, setHolidays] = useState<HolidayEntry[]>([]);
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));

  useEffect(() => {
    Promise.all([
      apiFetch<{ requests: LeaveRequest[] }>('/api/leave/requests'),
      apiFetch<{ holidays: HolidayEntry[] }>('/api/leave/holidays'),
    ])
      .then(([r, h]) => {
        setRequests((r.requests || []).filter((x) => ['APPROVED', 'IN_PROGRESS', 'COMPLETED'].includes(x.status)));
        setHolidays(h.holidays || []);
      })
      .catch((err) => onError(err instanceof Error ? err.message : 'Failed to load calendar'));
  }, [onError]);

  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = Array.from({ length: daysInMonth }, (_, i) => {
    const d = String(i + 1).padStart(2, '0');
    const dateStr = `${month}-${d}`;
    const dow = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
    return { dateStr, dayNum: i + 1, isRest: dow === 5, holiday: holidays.find((h) => h.date === dateStr) };
  });

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? 'تقويم الفريق' : 'Team Calendar'}</h2>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
        {days.map((d) => {
          const out = requests.filter((r) => r.startDate <= d.dateStr && r.endDate >= d.dateStr);
          return (
            <div
              key={d.dateStr}
              className={`border rounded-xl p-2 min-h-[84px] text-xs space-y-1 ${
                d.holiday ? 'bg-amber-50/70 border-amber-200' : d.isRest ? 'bg-slate-50 border-[#E2E8F0]' : 'bg-white border-[#E2E8F0]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#0F172A] tabular-nums">{d.dayNum}</span>
                {d.isRest && <span className="text-[9px] text-slate-500">{lang === 'ar' ? 'عطلة' : 'Fri'}</span>}
              </div>
              {d.holiday && <div className="text-[10px] font-medium text-amber-800 truncate">{lang === 'ar' ? d.holiday.nameAr : d.holiday.nameEn}</div>}
              {out.slice(0, 3).map((r) => (
                <div key={r.id} className="px-1.5 py-0.5 rounded bg-teal-50 text-[#0F766E] text-[10px] truncate">
                  {lang === 'ar' ? (r.empNameAr || r.empNameEn) : r.empNameEn}{isHr ? ` (${r.typeCode})` : ''}
                </div>
              ))}
              {out.length > 3 && <div className="text-[10px] text-[#64748B]">+{out.length - 3}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LeavePlanningPage({ lang, isHr, onError, onNotice }: CommonProps) {
  const [blackouts, setBlackouts] = useState<LeaveBlackout[]>([]);
  const [rules, setRules] = useState<LeaveCoverageRule[]>([]);
  const [plans, setPlans] = useState<LeavePlan[]>([]);
  const [bForm, setBForm] = useState({ nameEn: '', nameAr: '', startDate: '', endDate: '', scopeType: 'ALL', mode: 'WARN' });
  const [pForm, setPForm] = useState({ startDate: '', endDate: '', days: 5, notes: '' });

  const load = useCallback(async () => {
    const [b, c, p] = await Promise.all([
      apiFetch<{ blackouts: LeaveBlackout[] }>('/api/leave/blackouts'),
      apiFetch<{ rules: LeaveCoverageRule[] }>('/api/leave/coverage-rules'),
      apiFetch<{ plans: LeavePlan[] }>('/api/leave/plans'),
    ]);
    setBlackouts(b.blackouts || []);
    setRules(c.rules || []);
    setPlans(p.plans || []);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const addBlackout = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/leave/blackouts', { method: 'POST', body: JSON.stringify(bForm) });
      onNotice(lang === 'ar' ? 'تمت إضافة فترة الحظر.' : 'Blackout period added.');
      setBForm({ nameEn: '', nameAr: '', startDate: '', endDate: '', scopeType: 'ALL', mode: 'WARN' });
      await load();
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed'); }
  };

  const addPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/leave/plans', { method: 'POST', body: JSON.stringify({ ...pForm, days: Number(pForm.days) }) });
      onNotice(lang === 'ar' ? 'تمت إضافة خطة الإجازة.' : 'Annual leave plan added.');
      setPForm({ startDate: '', endDate: '', days: 5, notes: '' });
      await load();
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed'); }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? 'فترات الحظر (Blackouts)' : 'Blackout Periods'}</h3>
        {isHr && (
          <form onSubmit={addBlackout} className="grid grid-cols-2 gap-2">
            <input required placeholder="Name (EN)" value={bForm.nameEn} onChange={(e) => setBForm({ ...bForm, nameEn: e.target.value })} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
            <input required placeholder="الاسم (عربي)" value={bForm.nameAr} onChange={(e) => setBForm({ ...bForm, nameAr: e.target.value })} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
            <input required type="date" value={bForm.startDate} onChange={(e) => setBForm({ ...bForm, startDate: e.target.value })} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
            <input required type="date" value={bForm.endDate} onChange={(e) => setBForm({ ...bForm, endDate: e.target.value })} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
            <select value={bForm.mode} onChange={(e) => setBForm({ ...bForm, mode: e.target.value })} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
              <option value="WARN">WARN</option>
              <option value="BLOCK">BLOCK</option>
            </select>
            <button type="submit" className="px-3 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg">{lang === 'ar' ? 'إضافة' : 'Add'}</button>
          </form>
        )}
        <div className="divide-y divide-[#E2E8F0]">
          {blackouts.length === 0 ? <p className="text-xs text-[#64748B] py-2">{lang === 'ar' ? 'لا توجد فترات حظر.' : 'No blackout periods.'}</p> : blackouts.map((b) => (
            <div key={b.id} className="py-2 flex items-center justify-between text-xs">
              <div>
                <div className="font-medium text-[#0F172A]">{lang === 'ar' ? b.nameAr : b.nameEn}</div>
                <div className="text-[#64748B] font-mono">{b.startDate} → {b.endDate}</div>
              </div>
              <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${b.mode === 'BLOCK' ? 'bg-red-50 text-[#DC2626]' : 'bg-amber-50 text-amber-700'}`}>{b.mode}</span>
            </div>
          ))}
        </div>
        {rules.length > 0 && (
          <div className="pt-2 border-t border-[#E2E8F0] space-y-1">
            <div className="text-xs font-semibold text-[#0F172A]">{lang === 'ar' ? 'قواعد الحد الأدنى للتغطية' : 'Minimum Coverage Rules'}</div>
            {rules.map((r) => <div key={r.id} className="text-xs text-[#64748B]">{lang === 'ar' ? r.nameAr : r.nameEn} — {r.minPct ?? r.minHeadcount}</div>)}
          </div>
        )}
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? 'خطة الإجازات السنوية' : 'Annual Leave Plan'}</h3>
        <form onSubmit={addPlan} className="grid grid-cols-2 gap-2">
          <input required type="date" value={pForm.startDate} onChange={(e) => setPForm({ ...pForm, startDate: e.target.value })} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
          <input required type="date" value={pForm.endDate} onChange={(e) => setPForm({ ...pForm, endDate: e.target.value })} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
          <input required type="number" min="1" value={pForm.days} onChange={(e) => setPForm({ ...pForm, days: Number(e.target.value) })} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
          <button type="submit" className="px-3 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg">{lang === 'ar' ? 'إضافة للخطة' : 'Plan Leave'}</button>
        </form>
        <div className="divide-y divide-[#E2E8F0]">
          {plans.length === 0 ? <p className="text-xs text-[#64748B] py-2">{lang === 'ar' ? 'لا توجد خطط مسجلة.' : 'No planned leaves yet.'}</p> : plans.map((p) => (
            <div key={p.id} className="py-2 flex items-center justify-between text-xs">
              <span className="font-medium text-[#0F172A]">{lang === 'ar' ? (p.empNameAr || p.empNameEn || p.empId) : (p.empNameEn || p.empId)}</span>
              <span className="font-mono text-[#64748B]">{p.startDate} → {p.endDate} ({p.days}d)</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LeaveCompOffPage({ lang, onError, onNotice }: CommonProps) {
  const [items, setItems] = useState<LeaveCompOff[]>([]);
  const [form, setForm] = useState({ workDate: '', reasonType: 'REST_DAY', daysEarned: 1, reason: '' });

  const load = useCallback(async () => {
    const res = await apiFetch<{ compOff: LeaveCompOff[] }>('/api/leave/comp-off');
    setItems(res.compOff || []);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/leave/comp-off', { method: 'POST', body: JSON.stringify({ ...form, daysEarned: Number(form.daysEarned) }) });
      onNotice(lang === 'ar' ? 'تم تسجيل بدل الراحة بنجاح.' : 'Compensatory time off recorded.');
      setForm({ workDate: '', reasonType: 'REST_DAY', daysEarned: 1, reason: '' });
      await load();
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed'); }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="bg-white border border-[#E2E8F0] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-5 gap-3">
        <input required type="date" value={form.workDate} onChange={(e) => setForm({ ...form, workDate: e.target.value })} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
        <select value={form.reasonType} onChange={(e) => setForm({ ...form, reasonType: e.target.value })} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
          <option value="REST_DAY">{lang === 'ar' ? 'عمل يوم راحة' : 'Rest Day Work'}</option>
          <option value="HOLIDAY">{lang === 'ar' ? 'عمل عطلة رسمية' : 'Holiday Work'}</option>
        </select>
        <input required type="number" step="0.5" min="0.5" max="5" value={form.daysEarned} onChange={(e) => setForm({ ...form, daysEarned: Number(e.target.value) })} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
        <input required placeholder={lang === 'ar' ? 'السبب / المشروع' : 'Reason / Project'} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
        <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg">{lang === 'ar' ? 'تسجيل' : 'Record'}</button>
      </form>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-[#F8FAFC] text-[#64748B] uppercase">
            <tr>
              <th className="px-4 py-3 text-start">{lang === 'ar' ? 'الموظف' : 'Employee'}</th>
              <th className="px-4 py-3 text-start">{lang === 'ar' ? 'التاريخ' : 'Work Date'}</th>
              <th className="px-4 py-3 text-start">{lang === 'ar' ? 'النوع' : 'Type'}</th>
              <th className="px-4 py-3 text-end">{lang === 'ar' ? 'الأيام' : 'Days'}</th>
              <th className="px-4 py-3 text-start">{lang === 'ar' ? 'الانتهاء' : 'Expires'}</th>
              <th className="px-4 py-3 text-start">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {items.length === 0 ? <tr><td colSpan={6} className="p-8 text-center text-[#64748B]">{lang === 'ar' ? 'لا توجد سجلات.' : 'No comp-off entries yet.'}</td></tr> : items.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-medium">{lang === 'ar' ? (c.empNameAr || c.empNameEn) : c.empNameEn}</td>
                <td className="px-4 py-3 font-mono">{c.workDate}</td>
                <td className="px-4 py-3">{c.reasonType}</td>
                <td className="px-4 py-3 text-end tabular-nums font-semibold">{c.daysEarned}</td>
                <td className="px-4 py-3 font-mono text-[#64748B]">{c.expiresAt}</td>
                <td className="px-4 py-3"><LeaveStatusBadge status={c.status} lang={lang} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
