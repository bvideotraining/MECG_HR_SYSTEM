import { useEffect, useState, useCallback } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Send,
  Save,
  Database,
  Loader2,
  UserCheck,
  FileText,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';
import type { LeaveRequest, LeaveType, Employee } from '../../types.ts';

interface CommonProps {
  lang: Lang;
  isHr: boolean;
  isManager: boolean;
  myEmpId: string;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  PENDING_MANAGER: 'bg-amber-50 text-amber-700 border border-amber-200',
  PENDING_HR: 'bg-blue-50 text-blue-700 border border-blue-200',
  APPROVED: 'bg-teal-50 text-[#0F766E] border border-teal-200',
  IN_PROGRESS: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  COMPLETED: 'bg-slate-100 text-slate-700',
  REJECTED: 'bg-red-50 text-[#DC2626] border border-red-200',
  WITHDRAWN: 'bg-slate-100 text-slate-500',
  CANCELLED: 'bg-red-50 text-red-600',
  RECALLED: 'bg-orange-50 text-orange-700 border border-orange-200',
};

export function LeaveStatusBadge({ status, lang }: { status: string; lang: Lang }) {
  const labels: Record<string, [string, string]> = {
    DRAFT: ['Draft', 'مسودة'],
    PENDING_MANAGER: ['Pending Manager', 'بانتظار المدير'],
    PENDING_HR: ['Pending HR', 'بانتظار الموارد البشرية'],
    APPROVED: ['Approved', 'معتمد'],
    IN_PROGRESS: ['In Progress', 'جارية'],
    COMPLETED: ['Completed', 'مكتملة'],
    REJECTED: ['Rejected', 'مرفوض'],
    WITHDRAWN: ['Withdrawn', 'مسحوب'],
    CANCELLED: ['Cancelled', 'ملغى'],
    RECALLED: ['Recalled', 'استدعاء للموقع'],
  };
  const label = labels[status]?.[lang === 'ar' ? 1 : 0] || status;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap ${STATUS_STYLES[status] || 'bg-slate-100 text-slate-700'}`}>
      {label}
    </span>
  );
}

interface DashboardData {
  roleView: 'EMPLOYEE' | 'MANAGER' | 'HR';
  myBalances: Array<{ id: string; typeId: string; typeNameEn: string; typeNameAr: string; available: number; used: number; reserved: number; entitled: number; unit: string; color: string }>;
  nextLeave: LeaveRequest | null;
  pendingApprovalsCount: number;
  pendingManagerCount: number;
  pendingHrCount: number;
  outToday: LeaveRequest[];
  outThisWeek: LeaveRequest[];
  overstayCount: number;
  expiringBalances: number;
  typesCount: number;
}

export function LeaveDashboardPage({ lang, isHr, onError, onNotice, onJump }: CommonProps & { onJump: (tab: string) => void }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<DashboardData>('/api/leave/dashboard');
      setData(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await apiFetch('/api/leave/seed', { method: 'POST' });
      onNotice(lang === 'ar' ? 'تمت تهيئة بيانات الإجازات الافتراضية.' : 'Time Off placeholder defaults seeded.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Seed failed');
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => <div key={i} className="h-28 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />)}
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {data.typesCount === 0 && isHr && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-amber-900">
              {lang === 'ar' ? 'لم تتم تهيئة أنواع الإجازات بعد' : 'Time Off types are not seeded yet'}
            </h3>
            <p className="text-xs text-amber-800">
              {lang === 'ar'
                ? 'اضغط لتهيئة 14 نوع إجازة افتراضي وإعدادات العطلات الرسمية (قيم إرشادية يجب مراجعتها من HR).'
                : 'Seed 14 placeholder leave types, holiday calendar, and opening balances for HR review.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0F766E] text-white text-xs font-medium rounded-lg hover:bg-[#0D9488] disabled:opacity-60 min-h-[44px]"
          >
            {seeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
            <span>{lang === 'ar' ? 'تهيئة بيانات الإجازات' : 'Seed Time Off Defaults'}</span>
          </button>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onJump('approvals')}
          className="text-start bg-white border border-[#E2E8F0] rounded-2xl p-4 hover:border-[#0F766E]/50 transition-colors"
        >
          <div className="flex items-center justify-between text-[#64748B] text-xs font-medium">
            <span>{lang === 'ar' ? 'موافقات معلقة' : 'Pending Approvals'}</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-semibold text-[#0F172A] mt-2 tabular-nums">{data.pendingApprovalsCount}</div>
          <div className="text-[11px] text-[#64748B] mt-1">
            {lang === 'ar' ? `مدير: ${data.pendingManagerCount} • HR: ${data.pendingHrCount}` : `Mgr: ${data.pendingManagerCount} • HR: ${data.pendingHrCount}`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onJump('calendar')}
          className="text-start bg-white border border-[#E2E8F0] rounded-2xl p-4 hover:border-[#0F766E]/50 transition-colors"
        >
          <div className="flex items-center justify-between text-[#64748B] text-xs font-medium">
            <span>{lang === 'ar' ? 'خارج اليوم' : 'Out Today'}</span>
            <UserCheck className="w-4 h-4 text-[#0F766E]" />
          </div>
          <div className="text-2xl font-semibold text-[#0F172A] mt-2 tabular-nums">{data.outToday.length}</div>
          <div className="text-[11px] text-[#64748B] mt-1">
            {lang === 'ar' ? `هذا الأسبوع: ${data.outThisWeek.length}` : `This week: ${data.outThisWeek.length}`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onJump('actuals')}
          className="text-start bg-white border border-[#E2E8F0] rounded-2xl p-4 hover:border-[#0F766E]/50 transition-colors"
        >
          <div className="flex items-center justify-between text-[#64748B] text-xs font-medium">
            <span>{lang === 'ar' ? 'تجاوز / عدم عودة' : 'Overstay / Flags'}</span>
            <AlertTriangle className="w-4 h-4 text-[#DC2626]" />
          </div>
          <div className="text-2xl font-semibold text-[#0F172A] mt-2 tabular-nums">{data.overstayCount}</div>
          <div className="text-[11px] text-[#64748B] mt-1">
            {lang === 'ar' ? 'تحتاج تسوية فعلية' : 'Needs reconciliation'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onJump('balances')}
          className="text-start bg-white border border-[#E2E8F0] rounded-2xl p-4 hover:border-[#0F766E]/50 transition-colors"
        >
          <div className="flex items-center justify-between text-[#64748B] text-xs font-medium">
            <span>{lang === 'ar' ? 'أرصدة قريبة الانتهاء' : 'Expiring Balances'}</span>
            <CalendarDays className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-semibold text-[#0F172A] mt-2 tabular-nums">{data.expiringBalances}</div>
          <div className="text-[11px] text-[#64748B] mt-1">
            {lang === 'ar' ? 'مراجعة نهاية السنة' : 'Year-end review'}
          </div>
        </button>
      </div>

      {/* My Balances */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'أرصدتي الحالية' : 'My Leave Balances'}
          </h2>
          <button
            type="button"
            onClick={() => onJump('request')}
            className="px-3.5 py-2 bg-[#0F766E] text-white text-xs font-medium rounded-lg hover:bg-[#0D9488] min-h-[38px]"
          >
            {lang === 'ar' ? '+ طلب إجازة جديد' : '+ New Request'}
          </button>
        </div>

        {data.myBalances.length === 0 ? (
          <p className="text-xs text-[#64748B]">{lang === 'ar' ? 'لا توجد أرصدة مسجلة بعد.' : 'No balances recorded yet for this year.'}</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.myBalances.map((b) => (
              <div key={b.id} className="border border-[#E2E8F0] rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F172A] truncate">
                    {lang === 'ar' ? b.typeNameAr : b.typeNameEn}
                  </span>
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: b.color }} />
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-semibold text-[#0F766E] tabular-nums">{b.available}</span>
                  <span className="text-xs text-[#64748B]">
                    {b.unit === 'HOURS' ? (lang === 'ar' ? 'ساعة متاحة' : 'hrs available') : (lang === 'ar' ? 'يوم متاح' : 'days available')}
                  </span>
                </div>
                <div className="text-[11px] text-[#64748B] flex items-center justify-between">
                  <span>{lang === 'ar' ? `مستخدم: ${b.used}` : `Used: ${b.used}`}</span>
                  <span>{lang === 'ar' ? `محجوز: ${b.reserved}` : `Reserved: ${b.reserved}`}</span>
                  <span>{lang === 'ar' ? `مستحق: ${b.entitled}` : `Entitled: ${b.entitled}`}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Next leave & Out today */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'إجازتي القادمة' : 'Next Upcoming Leave'}
          </h3>
          {data.nextLeave ? (
            <div className="border border-[#E2E8F0] rounded-xl p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0F172A]">
                  {lang === 'ar' ? data.nextLeave.typeNameAr : data.nextLeave.typeNameEn}
                </span>
                <LeaveStatusBadge status={data.nextLeave.status} lang={lang} />
              </div>
              <div className="text-xs text-[#64748B] font-mono">
                {data.nextLeave.startDate} → {data.nextLeave.endDate} ({data.nextLeave.workingDays})
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#64748B]">{lang === 'ar' ? 'لا توجد إجازات قادمة مجدولة.' : 'No upcoming leave scheduled.'}</p>
          )}
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'الموظفون في إجازة اليوم' : 'Who Is Out Today'}
          </h3>
          {data.outToday.length === 0 ? (
            <p className="text-xs text-[#64748B]">{lang === 'ar' ? 'جميع أعضاء الفريق متواجدون اليوم.' : 'Everyone is in today.'}</p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {data.outToday.map((r) => (
                <div key={r.id} className="py-2 flex items-center justify-between text-xs gap-2">
                  <span className="font-medium text-[#0F172A] truncate">
                    {lang === 'ar' ? (r.empNameAr || r.empNameEn) : r.empNameEn}
                  </span>
                  <span className="text-[#64748B] shrink-0 font-mono">
                    {r.startDate} → {r.endDate}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function LeaveRequestPage({ lang, isHr, onError, onNotice, onSubmitted }: CommonProps & { onSubmitted: () => void }) {
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [empId, setEmpId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [partOfDay, setPartOfDay] = useState<'FULL' | 'AM' | 'PM' | 'HOURS'>('FULL');
  const [hours, setHours] = useState(2);
  const [reason, setReason] = useState('');
  const [handoverNote, setHandoverNote] = useState('');
  const [delegateEmpId, setDelegateEmpId] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [preview, setPreview] = useState<{
    workingDays: number;
    holidayDaysInside: number;
    restDaysInside: number;
    currentAvailable: number;
    balanceAfter: number;
    isUnlimited?: boolean;
    unit: string;
    warnings: string[];
    blockers: string[];
    approvalChain: Array<{ level: number; role: string }>;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiFetch<{ types: LeaveType[] }>('/api/leave/types')
      .then((res) => {
        const list = (res.types || []).filter((t) => t.active && (isHr || !t.hrCreatedOnly));
        setTypes(list);
        if (list.length > 0 && !typeId) setTypeId(list[0].id);
      })
      .catch(() => {});
    apiFetch<{ employees: Employee[] }>('/api/employees?limit=200')
      .then((res) => setEmployees(res.employees || []))
      .catch(() => {});
  }, [isHr, typeId]);

  const selectedType = types.find((t) => t.id === typeId);

  useEffect(() => {
    if (!typeId || !startDate || !endDate) return;
    if (selectedType?.unit === 'HOURS' && partOfDay !== 'HOURS') {
      setPartOfDay('HOURS');
      setEndDate(startDate);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<typeof preview>('/api/leave/preview', {
        method: 'POST',
        body: JSON.stringify({ empId: isHr && empId ? empId : undefined, typeId, startDate, endDate, partOfDay, hours }),
      })
        .then((res) => setPreview(res))
        .catch(() => setPreview(null));
    }, 250);
    return () => clearTimeout(timer);
  }, [typeId, startDate, endDate, partOfDay, hours, empId, isHr, selectedType?.unit]);

  const handleSubmit = async (asDraft: boolean) => {
    if (!typeId) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/leave/requests', {
        method: 'POST',
        body: JSON.stringify({
          empId: isHr && empId ? empId : undefined,
          typeId,
          startDate,
          endDate,
          partOfDay,
          hours: partOfDay === 'HOURS' ? Number(hours) : undefined,
          reason,
          handoverNote,
          delegateEmpId,
          attachmentUrl,
          asDraft,
        }),
      });
      onNotice(asDraft
        ? (lang === 'ar' ? 'تم حفظ المسودة بنجاح.' : 'Leave request saved as draft.')
        : (lang === 'ar' ? 'تم إرسال طلب الإجازة للموافقة.' : 'Leave request submitted for approval.'));
      onSubmitted();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to submit leave request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'طلب إجازة جديد' : 'Submit Leave Request'}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {isHr && (
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'الموظف (اختياري للموارد البشرية)' : 'Employee (HR on behalf)'}</label>
              <select value={empId} onChange={(e) => setEmpId(e.target.value)} className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]">
                <option value="">{lang === 'ar' ? 'حسابي الشخصي' : 'Myself'}</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.empNo} — {lang === 'ar' ? (e.nameAr || e.nameEn) : e.nameEn}</option>
                ))}
              </select>
            </div>
          )}

          <div className="sm:col-span-2 space-y-1">
            <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'نوع الإجازة' : 'Leave Type'}</label>
            <select value={typeId} onChange={(e) => setTypeId(e.target.value)} className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]">
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {lang === 'ar' ? `${t.nameAr} (${t.nameEn})` : `${t.nameEn} (${t.nameAr})`}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'من تاريخ' : 'Start Date'}</label>
            <input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); if (e.target.value > endDate) setEndDate(e.target.value); }} className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'إلى تاريخ' : 'End Date'}</label>
            <input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'المدة' : 'Part of Day'}</label>
            <select value={partOfDay} onChange={(e) => setPartOfDay(e.target.value as 'FULL' | 'AM' | 'PM' | 'HOURS')} className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]">
              <option value="FULL">{lang === 'ar' ? 'يوم كامل' : 'Full Day'}</option>
              <option value="AM">{lang === 'ar' ? 'نصف يوم (صباحاً)' : 'Half Day (AM)'}</option>
              <option value="PM">{lang === 'ar' ? 'نصف يوم (مساءً)' : 'Half Day (PM)'}</option>
              <option value="HOURS">{lang === 'ar' ? 'ساعات (إذن)' : 'Hours (Permission)'}</option>
            </select>
          </div>

          {partOfDay === 'HOURS' && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'عدد الساعات' : 'Hours'}</label>
              <input type="number" step="0.5" min="0.5" max="8" value={hours} onChange={(e) => setHours(Number(e.target.value))} className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'الزميل البديل (تفويض)' : 'Delegate Colleague'}</label>
            <select value={delegateEmpId} onChange={(e) => setDelegateEmpId(e.target.value)} className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]">
              <option value="">{lang === 'ar' ? '— اختياري —' : '— Optional —'}</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{lang === 'ar' ? (e.nameAr || e.nameEn) : e.nameEn}</option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'رابط المرفق / الشهادة الطبية' : 'Attachment / Certificate URL'}</label>
            <input type="url" value={attachmentUrl} onChange={(e) => setAttachmentUrl(e.target.value)} placeholder="https://..." className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'السبب' : 'Reason'}</label>
            <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'ملاحظات تسليم العمل' : 'Handover Note'}</label>
            <textarea rows={2} value={handoverNote} onChange={(e) => setHandoverNote(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border border-[#E2E8F0] text-[#0F172A] rounded-lg hover:bg-slate-50 min-h-[44px]"
          >
            <Save className="w-4 h-4" />
            <span>{lang === 'ar' ? 'حفظ كمسودة' : 'Save Draft'}</span>
          </button>
          <button
            type="button"
            disabled={submitting || (preview?.blockers?.length || 0) > 0}
            onClick={() => handleSubmit(false)}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D9488] disabled:opacity-50 min-h-[44px]"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{lang === 'ar' ? 'إرسال الطلب' : 'Submit Request'}</span>
          </button>
        </div>
      </div>

      {/* Live Preview Panel */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4 h-fit">
        <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#0F766E]" />
          <span>{lang === 'ar' ? 'معاينة فورية' : 'Live Preview'}</span>
        </h3>
        {!preview ? (
          <p className="text-xs text-[#64748B]">{lang === 'ar' ? 'اختر النوع والتواريخ لمعاينة الأيام والرصيد.' : 'Select type and dates to preview days and balance.'}</p>
        ) : (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-[#F4F6F8] rounded-xl p-3">
                <div className="text-[#64748B]">{preview.unit === 'HOURS' ? (lang === 'ar' ? 'الساعات' : 'Hours') : (lang === 'ar' ? 'أيام العمل' : 'Working Days')}</div>
                <div className="text-xl font-semibold text-[#0F172A] tabular-nums">{preview.workingDays}</div>
              </div>
              <div className="bg-[#F4F6F8] rounded-xl p-3">
                <div className="text-[#64748B]">{lang === 'ar' ? 'الرصيد بعد الطلب' : 'Balance After'}</div>
                <div className={`text-xl font-semibold tabular-nums ${!preview.isUnlimited && preview.balanceAfter < 0 ? 'text-[#DC2626]' : 'text-[#0F766E]'}`}>
                  {preview.isUnlimited ? (lang === 'ar' ? 'غير محدود' : 'Unlimited') : preview.balanceAfter}
                </div>
              </div>
            </div>
            <div className="flex justify-between text-[#64748B]">
              <span>{lang === 'ar' ? 'المتاح حالياً' : 'Current Available'}</span>
              <span className="font-semibold text-[#0F172A] tabular-nums">
                {preview.isUnlimited ? (lang === 'ar' ? 'غير محدود' : 'Unlimited') : preview.currentAvailable}
              </span>
            </div>
            <div className="flex justify-between text-[#64748B]">
              <span>{lang === 'ar' ? 'عطلات رسمية داخل المدة' : 'Holidays Inside'}</span>
              <span className="font-medium tabular-nums">{preview.holidayDaysInside}</span>
            </div>
            <div className="flex justify-between text-[#64748B]">
              <span>{lang === 'ar' ? 'أيام راحة أسبوعية' : 'Rest Days Inside'}</span>
              <span className="font-medium tabular-nums">{preview.restDaysInside}</span>
            </div>

            {preview.blockers.length > 0 && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-1 text-[#DC2626]">
                {preview.blockers.map((b, i) => <div key={i}>• {b}</div>)}
              </div>
            )}
            {preview.warnings.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1 text-amber-800">
                {preview.warnings.map((w, i) => <div key={i}>• {w}</div>)}
              </div>
            )}

            <div className="border-t border-[#E2E8F0] pt-3 space-y-1.5">
              <div className="font-semibold text-[#0F172A]">{lang === 'ar' ? 'سلسلة الموافقات' : 'Approval Chain'}</div>
              <div className="flex flex-wrap gap-1.5">
                {preview.approvalChain.map((s) => (
                  <span key={s.level} className="px-2 py-1 rounded bg-slate-100 text-[11px] font-medium text-slate-700">
                    L{s.level}: {s.role}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function LeaveMyRequestsPage({ lang, onError, onNotice }: CommonProps) {
  const [items, setItems] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ requests: LeaveRequest[] }>('/api/leave/requests?mine=true');
      setItems(res.requests || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load requests');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const withdraw = async (id: string) => {
    try {
      await apiFetch(`/api/leave/requests/${id}/withdraw`, { method: 'POST' });
      onNotice(lang === 'ar' ? 'تم سحب الطلب وتحرير الرصيد المحجوز.' : 'Request withdrawn and reserved balance released.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Withdraw failed');
    }
  };

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
      <div className="p-5 border-b border-[#E2E8F0] flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? 'طلباتي' : 'My Leave Requests'}</h2>
        <button type="button" onClick={load} className="text-xs text-[#0F766E] font-medium">{lang === 'ar' ? 'تحديث' : 'Refresh'}</button>
      </div>
      {loading ? (
        <div className="p-8 text-center text-xs text-[#64748B]">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>
      ) : items.length === 0 ? (
        <div className="p-8 text-center text-xs text-[#64748B]">{lang === 'ar' ? 'لا توجد طلبات إجازة بعد.' : 'No leave requests yet.'}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-[#F8FAFC] text-[#64748B] uppercase">
              <tr>
                <th className="px-4 py-3 text-start">{lang === 'ar' ? 'النوع' : 'Type'}</th>
                <th className="px-4 py-3 text-start">{lang === 'ar' ? 'الفترة' : 'Dates'}</th>
                <th className="px-4 py-3 text-start">{lang === 'ar' ? 'الأيام' : 'Days'}</th>
                <th className="px-4 py-3 text-start">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                <th className="px-4 py-3 text-end">{lang === 'ar' ? 'إجراء' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {items.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium text-[#0F172A]">{lang === 'ar' ? r.typeNameAr : r.typeNameEn}</td>
                  <td className="px-4 py-3 font-mono text-[#64748B]">{r.startDate} → {r.endDate}</td>
                  <td className="px-4 py-3 tabular-nums font-semibold">{r.workingDays}</td>
                  <td className="px-4 py-3"><LeaveStatusBadge status={r.status} lang={lang} /></td>
                  <td className="px-4 py-3 text-end">
                    {['DRAFT', 'PENDING_MANAGER', 'PENDING_HR'].includes(r.status) && (
                      <button type="button" onClick={() => withdraw(r.id)} className="text-xs text-[#DC2626] hover:underline font-medium">
                        {lang === 'ar' ? 'سحب' : 'Withdraw'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function LeaveApprovalsPage({ lang, onError, onNotice }: CommonProps) {
  const [items, setItems] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ requests: LeaveRequest[] }>('/api/leave/requests?inbox=true');
      setItems(res.requests || []);
      setSelected([]);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load approvals');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const decide = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    const rNote = (note[id] || '').trim();
    if (decision === 'REJECTED' && !rNote) {
      onError(lang === 'ar' ? 'سبب الرفض مطلوب.' : 'Rejection reason is required.');
      return;
    }
    setBusyId(id);
    try {
      await apiFetch(`/api/leave/requests/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: rNote }),
      });
      onNotice(decision === 'APPROVED'
        ? (lang === 'ar' ? 'تمت الموافقة بنجاح.' : 'Request approved.')
        : (lang === 'ar' ? 'تم رفض الطلب.' : 'Request rejected.'));
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const bulkApprove = async () => {
    for (const id of selected) {
      await apiFetch(`/api/leave/requests/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision: 'APPROVED', note: 'Bulk approved' }),
      }).catch(() => {});
    }
    onNotice(lang === 'ar' ? `تمت الموافقة على ${selected.length} طلب.` : `Approved ${selected.length} request(s).`);
    await load();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-[#0F172A]">
          {lang === 'ar' ? `صندوق الموافقات (${items.length})` : `Approvals Inbox (${items.length})`}
        </h2>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={bulkApprove}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F766E] text-white text-xs font-medium rounded-lg min-h-[40px]"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{lang === 'ar' ? `اعتماد المحدد (${selected.length})` : `Approve Selected (${selected.length})`}</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-[#64748B] bg-white rounded-2xl border border-[#E2E8F0]">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>
      ) : items.length === 0 ? (
        <div className="p-8 text-center text-xs text-[#64748B] bg-white rounded-2xl border border-[#E2E8F0]">{lang === 'ar' ? 'لا توجد طلبات بانتظار موافقتك.' : 'No pending requests waiting for your approval.'}</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((r) => {
            const checked = selected.includes(r.id);
            return (
              <div key={r.id} className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setSelected((prev) => checked ? prev.filter((x) => x !== r.id) : [...prev, r.id])}
                      className="mt-1 rounded border-slate-300"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A] truncate">
                        {lang === 'ar' ? (r.empNameAr || r.empNameEn) : r.empNameEn}
                      </div>
                      <div className="text-xs text-[#64748B]">
                        {lang === 'ar' ? r.typeNameAr : r.typeNameEn} • <span className="font-mono">{r.startDate} → {r.endDate}</span> ({r.workingDays})
                      </div>
                    </div>
                  </label>
                  <LeaveStatusBadge status={r.status} lang={lang} />
                </div>

                {r.reason && <p className="text-xs text-[#334155] bg-[#F8FAFC] rounded-lg p-2.5">{r.reason}</p>}

                <input
                  type="text"
                  value={note[r.id] || ''}
                  onChange={(e) => setNote((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  placeholder={lang === 'ar' ? 'ملاحظة (إلزامية عند الرفض)' : 'Comment (required to reject)'}
                  className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]"
                />

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => decide(r.id, 'APPROVED')}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 bg-[#0F766E] text-white text-xs font-medium rounded-lg hover:bg-[#0D9488] min-h-[44px]"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'موافقة' : 'Approve'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => decide(r.id, 'REJECTED')}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 border border-red-200 text-[#DC2626] bg-red-50/50 text-xs font-medium rounded-lg hover:bg-red-50 min-h-[44px]"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'رفض' : 'Reject'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
