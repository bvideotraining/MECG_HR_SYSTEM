import { useEffect, useState, useCallback } from 'react';
import { Trash2, Download, Printer, Play, Database, ShieldAlert, Pencil, X } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';
import type {
  Employee,
  HolidayEntry,
  LeaveDelegation,
  LeaveRequest,
  LeaveSettings,
  LeaveType,
} from '../../types.ts';

interface CommonProps {
  lang: Lang;
  isHr: boolean;
  isManager: boolean;
  myEmpId: string;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function LeavePoliciesPage({ lang, isHr, onError, onNotice }: CommonProps) {
  const emptyForm = {
    id: '' as string | undefined,
    code: '',
    nameEn: '',
    nameAr: '',
    yearlyCap: 15,
    unit: 'DAYS' as 'DAYS' | 'HOURS',
    category: 'PAID' as LeaveType['category'],
    carryOverCap: 0,
    accrualMode: 'NONE' as LeaveType['accrualMode'],
    requireAttachment: false,
    ageThresholdYears: '' as string | number,
    ageEntitlement: '' as string | number,
    deductionMode: 'BALANCE' as 'BALANCE' | 'SALARY' | 'NONE',
    approvalChain: ['MANAGER', 'HR_OFFICER'] as string[],
    excludeDailyWageProject: false,
  };

  const [types, setTypes] = useState<LeaveType[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch<{ types: LeaveType[] }>('/api/leave/types');
    setTypes(res.types || []);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
  };

  const startEdit = (t: LeaveType) => {
    setEditingId(t.id);
    setConfirmDeleteId(null);
    setForm({
      id: t.id,
      code: t.code || '',
      nameEn: t.nameEn || '',
      nameAr: t.nameAr || '',
      yearlyCap: Number(t.yearlyCap ?? 0),
      unit: t.unit === 'HOURS' ? 'HOURS' : 'DAYS',
      category: t.category || 'PAID',
      carryOverCap: Number(t.carryOverCap ?? 0),
      accrualMode: t.accrualMode || 'NONE',
      requireAttachment: Boolean(t.requireAttachment),
      ageThresholdYears: t.ageThresholdYears ?? '',
      ageEntitlement: t.ageEntitlement ?? '',
      deductionMode: t.deductionMode || (t.category === 'UNPAID' ? 'SALARY' : t.skipBalanceDeduction ? 'NONE' : 'BALANCE'),
      approvalChain: Array.isArray(t.approvalChain) && t.approvalChain.length > 0 ? t.approvalChain : ['MANAGER', 'HR_OFFICER'],
      excludeDailyWageProject: Boolean(t.excludeDailyWageProject),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const saveType = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/leave/types', {
        method: 'POST',
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          code: form.code.trim().toUpperCase(),
          nameEn: form.nameEn.trim(),
          nameAr: form.nameAr.trim(),
          yearlyCap: Number(form.yearlyCap),
          unit: form.unit,
          category: form.category,
          carryOverCap: Number(form.carryOverCap),
          accrualMode: form.accrualMode,
          requireAttachment: Boolean(form.requireAttachment),
          ...(form.ageThresholdYears !== '' ? { ageThresholdYears: Number(form.ageThresholdYears) } : {}),
          ...(form.ageEntitlement !== '' ? { ageEntitlement: Number(form.ageEntitlement) } : {}),
          deductionMode: form.deductionMode,
          skipBalanceDeduction: form.deductionMode !== 'BALANCE',
          approvalChain: form.approvalChain,
          excludeDailyWageProject: form.excludeDailyWageProject,
          isPlaceholder: false,
        }),
      });
      onNotice(
        editingId
          ? (lang === 'ar' ? 'تم تحديث نوع الإجازة.' : 'Leave type updated.')
          : (lang === 'ar' ? 'تم حفظ نوع الإجازة.' : 'Leave type saved.')
      );
      resetForm();
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save type');
    }
  };

  const deleteType = async (id: string) => {
    try {
      await apiFetch(`/api/leave/types/${id}`, { method: 'DELETE' });
      onNotice(lang === 'ar' ? 'تم حذف نوع الإجازة.' : 'Leave type deleted.');
      setConfirmDeleteId(null);
      if (editingId === id) resetForm();
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete type');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          {lang === 'ar'
            ? 'قيم أنواع الإجازات الأولية هي قيم إرشادية فقط ويجب على الموارد البشرية مراجعتها واعتمادها وفقاً لقانون العمل ولائحة الشركة.'
            : 'Seeded leave types and entitlements are placeholders only — HR must verify them against applicable labor law and company policy.'}
        </span>
      </div>

      {isHr && (
        <form onSubmit={saveType} className="bg-white border border-[#E2E8F0] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#0F172A]">
              {editingId
                ? (lang === 'ar' ? `تعديل نوع الإجازة (${form.code})` : `Edit Leave Type (${form.code})`)
                : (lang === 'ar' ? 'إضافة نوع إجازة جديد' : 'Add Leave Type')}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 text-xs text-[#64748B] hover:text-[#0F172A]"
              >
                <X className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'إلغاء التعديل' : 'Cancel'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">{lang === 'ar' ? 'الرمز' : 'Code'}</span>
              <input
                required
                placeholder="CODE"
                disabled={Boolean(editingId)}
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg uppercase disabled:bg-slate-50"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">{lang === 'ar' ? 'الاسم (إنجليزي)' : 'Name (EN)'}</span>
              <input
                required
                placeholder="Name (EN)"
                value={form.nameEn}
                onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">{lang === 'ar' ? 'الاسم (عربي)' : 'Name (AR)'}</span>
              <input
                required
                placeholder="الاسم (عربي)"
                value={form.nameAr}
                onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">{lang === 'ar' ? 'السقف السنوي (0 = غير محدود)' : 'Yearly Cap (0 = Unlimited)'}</span>
              <input
                required
                type="number"
                min="0"
                value={form.yearlyCap}
                onChange={(e) => setForm({ ...form, yearlyCap: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[#475569]">{lang === 'ar' ? 'الوحدة' : 'Unit'}</span>
              <select
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value as 'DAYS' | 'HOURS' })}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white"
              >
                <option value="DAYS">{lang === 'ar' ? 'أيام (DAYS)' : 'DAYS'}</option>
                <option value="HOURS">{lang === 'ar' ? 'ساعات (HOURS)' : 'HOURS'}</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">{lang === 'ar' ? 'الترحيل (Carryover)' : 'Carryover'}</span>
              <input
                required
                type="number"
                min="0"
                value={form.carryOverCap}
                onChange={(e) => setForm({ ...form, carryOverCap: Number(e.target.value) })}
                placeholder="0"
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">{lang === 'ar' ? 'الاستحقاق (Accrual)' : 'Accrual'}</span>
              <select
                value={form.accrualMode}
                onChange={(e) => setForm({ ...form, accrualMode: e.target.value as LeaveType['accrualMode'] })}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white"
              >
                <option value="NONE">{lang === 'ar' ? 'بدون استحقاق دوري (NONE)' : 'NONE'}</option>
                <option value="MONTHLY">{lang === 'ar' ? 'شهري (MONTHLY)' : 'MONTHLY'}</option>
                <option value="YEARLY">{lang === 'ar' ? 'سنوي (YEARLY)' : 'YEARLY'}</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">{lang === 'ar' ? 'مرفق مطلوب (Attachment)' : 'Attachment'}</span>
              <select
                value={form.requireAttachment ? 'YES' : 'NO'}
                onChange={(e) => setForm({ ...form, requireAttachment: e.target.value === 'YES' })}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white"
              >
                <option value="NO">{lang === 'ar' ? 'لا (No)' : 'No'}</option>
                <option value="YES">{lang === 'ar' ? 'نعم (Yes)' : 'Yes'}</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">{lang === 'ar' ? 'سن الاستحقاق الأعلى (مثال: 50)' : 'Age Threshold (yrs)'}</span>
              <input
                type="number"
                min="0"
                max="120"
                value={form.ageThresholdYears}
                onChange={(e) => setForm({ ...form, ageThresholdYears: e.target.value })}
                placeholder="50"
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">{lang === 'ar' ? 'الرصيد لهذا السن (مثال: 23 / 7)' : 'Age Entitlement Cap'}</span>
              <input
                type="number"
                min="0"
                max="366"
                value={form.ageEntitlement}
                onChange={(e) => setForm({ ...form, ageEntitlement: e.target.value })}
                placeholder="23"
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="font-medium text-[#475569]">{lang === 'ar' ? 'طريقة الخصم' : 'Deduction'}</span>
              <select
                value={form.deductionMode}
                onChange={(e) => setForm({ ...form, deductionMode: e.target.value as 'BALANCE' | 'SALARY' | 'NONE' })}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white"
              >
                <option value="BALANCE">{lang === 'ar' ? 'خصم من رصيد الإجازات' : 'Deduct from leave balance'}</option>
                <option value="SALARY">{lang === 'ar' ? 'خصم من الراتب' : 'Deduct from salary'}</option>
                <option value="NONE">{lang === 'ar' ? 'بدون خصم' : 'No deduction'}</option>
              </select>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg text-[#0F172A] hover:bg-slate-50"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
            )}
            <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D9488]">
              {editingId
                ? (lang === 'ar' ? 'حفظ التعديلات' : 'Update Type')
                : (lang === 'ar' ? 'إضافة النوع' : 'Add Leave Type')}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {types.map((t) => (
          <div key={t.id} className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: t.color || '#0F766E' }} />
                <span className="font-semibold text-[#0F172A] truncate">{lang === 'ar' ? t.nameAr : t.nameEn}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{t.code}</span>
                {isHr && (
                  <>
                    <button
                      type="button"
                      title={lang === 'ar' ? 'تعديل' : 'Edit'}
                      onClick={() => startEdit(t)}
                      className="p-1 text-[#64748B] hover:text-[#0F766E] hover:bg-teal-50 rounded-md"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteId === t.id ? (
                      <div className="inline-flex items-center gap-1 ms-1">
                        <button
                          type="button"
                          onClick={() => deleteType(t.id)}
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
                      </div>
                    ) : (
                      <button
                        type="button"
                        title={lang === 'ar' ? 'حذف' : 'Delete'}
                        onClick={() => setConfirmDeleteId(t.id)}
                        className="p-1 text-[#64748B] hover:text-[#DC2626] hover:bg-red-50 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1 text-[#64748B]">
              <span>
                {lang === 'ar' ? 'السقف السنوي' : 'Yearly Cap'}:{' '}
                <strong className="text-[#0F172A]">
                  {Number(t.yearlyCap) === 0
                    ? (lang === 'ar' ? 'غير محدود' : 'Unlimited')
                    : `${t.yearlyCap} ${t.unit}`}
                </strong>
              </span>
              <span>{lang === 'ar' ? 'الترحيل' : 'Carryover'}: <strong className="text-[#0F172A]">{t.carryOverCap}</strong></span>
              <span>{lang === 'ar' ? 'الاستحقاق' : 'Accrual'}: <strong className="text-[#0F172A]">{t.accrualMode}</strong></span>
              <span>{lang === 'ar' ? 'مرفق مطلوب' : 'Attachment'}: <strong className="text-[#0F172A]">{t.requireAttachment ? (lang === 'ar' ? 'نعم' : 'Yes') : (lang === 'ar' ? 'لا' : 'No')}</strong></span>
            </div>
              <div className="text-[11px] text-[#64748B] pt-1 border-t border-[#E2E8F0] flex flex-wrap gap-1">
              {(() => {
                const mode = t.deductionMode || (t.category === 'UNPAID' ? 'SALARY' : t.skipBalanceDeduction ? 'NONE' : 'BALANCE');
                if (mode === 'SALARY') {
                  return (
                    <span className="px-1.5 py-0.5 rounded bg-red-50 text-[#DC2626] font-medium">
                      {lang === 'ar' ? 'خصم من الراتب' : 'Deduct from salary'}
                    </span>
                  );
                }
                if (mode === 'NONE') {
                  return (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                      {lang === 'ar' ? 'بدون خصم' : 'No deduction'}
                    </span>
                  );
                }
                return (
                  <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
                    {lang === 'ar' ? 'خصم من رصيد الإجازات' : 'Deduct from balance'}
                  </span>
                );
              })()}
              {(t.approvalChain || []).map((r, i) => (
                <span key={i} className="px-1.5 py-0.5 rounded bg-teal-50 text-[#0F766E]">{r}</span>
              ))}
              {t.excludeDailyWageProject && <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">No daily-wage</span>}
              {Number(t.ageThresholdYears) > 0 && Number(t.ageEntitlement) > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium">
                  {t.ageThresholdYears}+ yrs → {t.ageEntitlement} {t.unit}
                </span>
              )}
              {t.isPlaceholder && <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">Placeholder</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LeaveHolidaysPage({ lang, isHr, onError, onNotice }: CommonProps) {
  const [holidays, setHolidays] = useState<HolidayEntry[]>([]);
  const [form, setForm] = useState({ date: '', nameEn: '', nameAr: '', isPaid: true });

  const load = useCallback(async () => {
    const res = await apiFetch<{ holidays: HolidayEntry[] }>('/api/leave/holidays');
    setHolidays(res.holidays || []);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/leave/holidays', { method: 'POST', body: JSON.stringify(form) });
      onNotice(lang === 'ar' ? 'تمت إضافة العطلة الرسمية.' : 'Holiday added to shared calendar.');
      setForm({ date: '', nameEn: '', nameAr: '', isPaid: true });
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save holiday');
    }
  };

  const remove = async (id: string) => {
    try {
      await apiFetch(`/api/leave/holidays/${id}`, { method: 'DELETE' });
      onNotice(lang === 'ar' ? 'تم حذف العطلة.' : 'Holiday removed.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="space-y-4">
      {isHr && (
        <form onSubmit={save} className="bg-white border border-[#E2E8F0] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input required type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
          <input required placeholder="Holiday (EN)" value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
          <input required placeholder="اسم العطلة (عربي)" value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
          <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg">{lang === 'ar' ? 'إضافة عطلة' : 'Add Holiday'}</button>
        </form>
      )}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-[#F8FAFC] text-[#64748B] uppercase">
            <tr>
              <th className="px-4 py-3 text-start">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
              <th className="px-4 py-3 text-start">{lang === 'ar' ? 'الاسم' : 'Holiday'}</th>
              <th className="px-4 py-3 text-start">{lang === 'ar' ? 'مدفوعة' : 'Paid'}</th>
              {isHr && <th className="px-4 py-3 text-end">{lang === 'ar' ? 'حذف' : 'Delete'}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {holidays.map((h) => (
              <tr key={h.id}>
                <td className="px-4 py-3 font-mono font-medium">{h.date}</td>
                <td className="px-4 py-3">{lang === 'ar' ? `${h.nameAr} (${h.nameEn})` : `${h.nameEn} (${h.nameAr})`}</td>
                <td className="px-4 py-3">{h.isPaid ? (lang === 'ar' ? 'نعم' : 'Yes') : (lang === 'ar' ? 'لا' : 'No')}</td>
                {isHr && (
                  <td className="px-4 py-3 text-end">
                    <button type="button" onClick={() => remove(h.id)} className="text-[#DC2626] hover:bg-red-50 p-1.5 rounded-lg">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function LeaveReportsPage({ lang, isHr }: CommonProps) {
  const [requests, setRequests] = useState<LeaveRequest[]>([]);

  useEffect(() => {
    apiFetch<{ requests: LeaveRequest[] }>('/api/leave/requests')
      .then((res) => setRequests(res.requests || []))
      .catch(() => {});
  }, []);

  const approved = requests.filter((r) => ['APPROVED', 'IN_PROGRESS', 'COMPLETED'].includes(r.status));
  const totalDays = approved.reduce((s, r) => s + Number(r.actualDays ?? r.workingDays ?? 0), 0);
  const sickDays = approved.filter((r) => r.typeCode === 'SICK').reduce((s, r) => s + Number(r.workingDays || 0), 0);
  const unpaidDays = approved.filter((r) => r.typeCode === 'UNPAID').reduce((s, r) => s + Number(r.workingDays || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? 'تقارير الإجازات' : 'Time Off Reports & Exports'}</h2>
        <div className="flex items-center gap-2">
          {isHr && (
            <>
              <a href="/api/leave/export?kind=requests" className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
                <Download className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'الطلبات CSV' : 'Requests CSV'}</span>
              </a>
              <a href="/api/leave/export?kind=balances" className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
                <Download className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'الأرصدة CSV' : 'Balances CSV'}</span>
              </a>
            </>
          )}
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#0F766E] text-white rounded-lg">
            <Printer className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'طباعة PDF' : 'Print PDF'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4">
          <div className="text-xs text-[#64748B]">{lang === 'ar' ? 'إجمالي الطلبات' : 'Total Requests'}</div>
          <div className="text-2xl font-semibold text-[#0F172A] tabular-nums mt-1">{requests.length}</div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4">
          <div className="text-xs text-[#64748B]">{lang === 'ar' ? 'الأيام المعتمدة' : 'Approved Days'}</div>
          <div className="text-2xl font-semibold text-[#0F766E] tabular-nums mt-1">{totalDays}</div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4">
          <div className="text-xs text-[#64748B]">{lang === 'ar' ? 'أيام مرضية' : 'Sick Leave Days'}</div>
          <div className="text-2xl font-semibold text-amber-600 tabular-nums mt-1">{sickDays}</div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4">
          <div className="text-xs text-[#64748B]">{lang === 'ar' ? 'إجازات بدون راتب' : 'Unpaid Days'}</div>
          <div className="text-2xl font-semibold text-[#DC2626] tabular-nums mt-1">{unpaidDays}</div>
        </div>
      </div>
    </div>
  );
}

export function LeaveSettingsPage({ lang, isHr, onError, onNotice }: CommonProps) {
  const [settings, setSettings] = useState<LeaveSettings | null>(null);
  const [delegations, setDelegations] = useState<LeaveDelegation[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [delForm, setDelForm] = useState({ delegateEmpId: '', startDate: '', endDate: '', note: '' });
  const [busyJob, setBusyJob] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [s, d] = await Promise.all([
      apiFetch<{ settings: LeaveSettings }>('/api/leave/settings'),
      apiFetch<{ delegations: LeaveDelegation[] }>('/api/leave/delegations'),
    ]);
    setSettings(s.settings);
    setDelegations(d.delegations || []);
    apiFetch<{ employees: Employee[] }>('/api/employees?limit=200').then((e) => setEmployees(e.employees || [])).catch(() => {});
  }, []);

  useEffect(() => { void load(); }, [load]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      await apiFetch('/api/leave/settings', {
        method: 'PUT',
        body: JSON.stringify({
          escalationHours: Number(settings.escalationHours),
          reminderHours: Number(settings.reminderHours),
          yearEndWarnDays: Number(settings.yearEndWarnDays),
          hideLeaveTypeOnCalendar: Boolean(settings.hideLeaveTypeOnCalendar),
          allowSelfCancelPending: Boolean(settings.allowSelfCancelPending),
          rotationDefaultOnDays: Number(settings.rotationDefaultOnDays),
          rotationDefaultOffDays: Number(settings.rotationDefaultOffDays),
        }),
      });
      onNotice(lang === 'ar' ? 'تم حفظ الإعدادات.' : 'Time Off settings saved.');
    } catch (err) { onError(err instanceof Error ? err.message : 'Save failed'); }
  };

  const addDelegation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/leave/delegations', { method: 'POST', body: JSON.stringify(delForm) });
      onNotice(lang === 'ar' ? 'تم تسجيل التفويض بنجاح.' : 'Approval delegation saved.');
      setDelForm({ delegateEmpId: '', startDate: '', endDate: '', note: '' });
      await load();
    } catch (err) { onError(err instanceof Error ? err.message : 'Failed'); }
  };

  const runJob = async (endpoint: string, label: string) => {
    setBusyJob(label);
    try {
      const res = await apiFetch<Record<string, unknown>>(endpoint, { method: 'POST' });
      onNotice(`${label}: ${JSON.stringify(res)}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : `${label} failed`);
    } finally {
      setBusyJob(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {settings && isHr && (
        <form onSubmit={saveSettings} className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? 'إعدادات التصعيد والخصوصية' : 'Escalation, Reminders & Privacy'}</h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span>{lang === 'ar' ? 'ساعات التذكير' : 'Reminder Hours'}</span>
              <input type="number" value={settings.reminderHours} onChange={(e) => setSettings({ ...settings, reminderHours: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg" />
            </label>
            <label className="space-y-1">
              <span>{lang === 'ar' ? 'ساعات التصعيد' : 'Escalation Hours'}</span>
              <input type="number" value={settings.escalationHours} onChange={(e) => setSettings({ ...settings, escalationHours: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg" />
            </label>
            <label className="space-y-1">
              <span>{lang === 'ar' ? 'تنبيه نهاية السنة (أيام)' : 'Year-End Warning (days)'}</span>
              <input type="number" value={settings.yearEndWarnDays} onChange={(e) => setSettings({ ...settings, yearEndWarnDays: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg" />
            </label>
            <label className="space-y-1">
              <span>{lang === 'ar' ? 'تناوب المواقع (عمل/راحة)' : 'Rotation On/Off Days'}</span>
              <div className="flex gap-1.5">
                <input type="number" value={settings.rotationDefaultOnDays} onChange={(e) => setSettings({ ...settings, rotationDefaultOnDays: Number(e.target.value) })} className="w-1/2 px-2 py-2 border border-[#E2E8F0] rounded-lg" />
                <input type="number" value={settings.rotationDefaultOffDays} onChange={(e) => setSettings({ ...settings, rotationDefaultOffDays: Number(e.target.value) })} className="w-1/2 px-2 py-2 border border-[#E2E8F0] rounded-lg" />
              </div>
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={Boolean(settings.hideLeaveTypeOnCalendar)} onChange={(e) => setSettings({ ...settings, hideLeaveTypeOnCalendar: e.target.checked })} />
            <span>{lang === 'ar' ? 'إخفاء نوع الإجازة في تقويم الفريق (إظهار في إجازة فقط)' : 'Mask leave type name on team calendar by default'}</span>
          </label>
          <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg">{lang === 'ar' ? 'حفظ الإعدادات' : 'Save Settings'}</button>

          <div className="border-t border-[#E2E8F0] pt-4 space-y-2">
            <div className="text-xs font-semibold text-[#0F172A]">{lang === 'ar' ? 'المهام المجدولة (تشغيل يدوي)' : 'Scheduled Jobs'}</div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!!busyJob} onClick={() => runJob('/api/leave/seed', 'Seed Defaults')} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg">
                <Database className="w-3.5 h-3.5" /> Seed Defaults
              </button>
              <button type="button" disabled={!!busyJob} onClick={() => runJob('/api/leave/jobs/accrual', 'Monthly Accrual')} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg">
                <Play className="w-3.5 h-3.5" /> Run Accrual
              </button>
              <button type="button" disabled={!!busyJob} onClick={() => runJob('/api/leave/jobs/year-end', 'Year-End Rollover')} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg">
                <Play className="w-3.5 h-3.5" /> Run Year-End
              </button>
              <button type="button" disabled={!!busyJob} onClick={() => runJob('/api/leave/jobs/escalation', 'Escalation Check')} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg">
                <Play className="w-3.5 h-3.5" /> Run Escalation
              </button>
              <button type="button" disabled={!!busyJob} onClick={() => runJob('/api/leave/jobs/age-entitlement', 'Sync Age 50+ Entitlements')} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-indigo-200 text-indigo-700 bg-indigo-50/60 rounded-lg">
                <Play className="w-3.5 h-3.5" /> Sync Age 50+ Entitlements
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? 'تفويض صلاحية الموافقة' : 'Approval Delegations'}</h3>
        <form onSubmit={addDelegation} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <select required value={delForm.delegateEmpId} onChange={(e) => setDelForm({ ...delForm, delegateEmpId: e.target.value })} className="sm:col-span-2 px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
            <option value="">{lang === 'ar' ? 'اختر الموظف البديل...' : 'Select substitute employee...'}</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.nameEn} ({e.empNo})</option>)}
          </select>
          <input required type="date" value={delForm.startDate} onChange={(e) => setDelForm({ ...delForm, startDate: e.target.value })} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
          <input required type="date" value={delForm.endDate} onChange={(e) => setDelForm({ ...delForm, endDate: e.target.value })} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg" />
          <button type="submit" className="sm:col-span-2 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg">{lang === 'ar' ? 'إضافة تفويض' : 'Add Delegation'}</button>
        </form>
        <div className="divide-y divide-[#E2E8F0]">
          {delegations.length === 0 ? <p className="text-xs text-[#64748B] py-2">{lang === 'ar' ? 'لا توجد تفويضات نشطة.' : 'No active delegations.'}</p> : delegations.map((d) => (
            <div key={d.id} className="py-2 text-xs flex items-center justify-between gap-2">
              <div>
                <div className="font-medium text-[#0F172A]">{d.managerNameEn} → {d.delegateNameEn}</div>
                <div className="text-[#64748B] font-mono">{d.startDate} → {d.endDate}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
