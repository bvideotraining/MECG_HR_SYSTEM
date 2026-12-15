import { useState, useEffect, useCallback, useRef } from 'react';
import {
  CheckCircle2,
  XCircle,
  Download,
  Printer,
  Lock,
  Trash2,
  Database,
  Camera,
  RefreshCw,
} from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type {
  AttendanceCorrection,
  AttendanceDay,
  AttendanceOvertime,
  AttendancePeriod,
  AttendanceReview,
  AttendanceSettings,
  AttendanceSite,
  Department,
  Employee,
} from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';
import {
  getCameraPreference,
  listVideoDevices,
  openCameraStream,
  saveCameraPreference,
  type CameraPreference,
} from './faceLib.ts';

// =========================================================================
// 1. REVIEW & CORRECTIONS
// =========================================================================
export function AttendanceReviewPage({
  lang,
  sites,
  employees,
  canApprove,
  onError,
  onNotice,
}: {
  lang: Lang;
  sites: AttendanceSite[];
  employees: Employee[];
  canApprove: boolean;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}) {
  const ar = lang === 'ar';
  const [reviews, setReviews] = useState<AttendanceReview[]>([]);
  const [corrections, setCorrections] = useState<AttendanceCorrection[]>([]);
  const [corrForm, setCorrForm] = useState({
    empId: employees[0]?.id || '',
    siteId: sites[0]?.id || '',
    date: new Date().toISOString().slice(0, 10),
    type: 'LEAVE' as AttendanceCorrection['type'],
    reason: '',
  });

  const load = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([
        apiFetch<{ reviews: AttendanceReview[] }>('/api/attendance/reviews'),
        apiFetch<{ corrections: AttendanceCorrection[] }>('/api/attendance/corrections'),
      ]);
      setReviews(r.reviews || []);
      setCorrections(c.corrections || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const decideReview = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    try {
      await apiFetch(`/api/attendance/reviews/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      onNotice(ar ? 'تم تحديث حالة المراجعة.' : `Review ${decision.toLowerCase()}.`);
      void load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Decision failed');
    }
  };

  const submitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corrForm.empId || !corrForm.reason.trim()) return;
    try {
      await apiFetch('/api/attendance/corrections', {
        method: 'POST',
        body: JSON.stringify(corrForm),
      });
      setCorrForm({ ...corrForm, reason: '' });
      onNotice(ar ? 'تم تسجيل الطلب / الاستثناء.' : 'Correction/exception saved.');
      void load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save correction');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            {ar ? 'قائمة مراجعة البصمات' : 'Punch Review Queue'}
          </h3>
          <span className="text-xs text-slate-500">{reviews.filter((r) => r.status === 'PENDING').length} pending</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-start px-4 py-2.5">{ar ? 'الموظف' : 'Employee'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'التاريخ' : 'Date'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الملاحظات' : 'Flags'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'درجة الوجه' : 'Score'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الحالة' : 'Status'}</th>
                <th className="text-end px-4 py-2.5">{ar ? 'قرار' : 'Decision'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reviews.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{ar ? r.empNameAr || r.empNameEn : r.empNameEn || r.empId}</td>
                  <td className="px-4 py-2.5 text-slate-600">{r.date}</td>
                  <td className="px-4 py-2.5 text-xs text-amber-700">{r.flags?.join(', ') || '—'}</td>
                  <td className="px-4 py-2.5 text-slate-600">{typeof r.faceScore === 'number' ? r.faceScore.toFixed(3) : '—'}</td>
                  <td className="px-4 py-2.5 text-xs font-medium">{r.status}</td>
                  <td className="px-4 py-2.5 text-end">
                    {canApprove && r.status === 'PENDING' && (
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => decideReview(r.id, 'APPROVED')}
                          className="min-h-[36px] px-2.5 rounded bg-emerald-600 text-white text-xs inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {ar ? 'اعتماد' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          onClick={() => decideReview(r.id, 'REJECTED')}
                          className="min-h-[36px] px-2.5 rounded bg-red-600 text-white text-xs inline-flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          {ar ? 'رفض' : 'Reject'}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {!reviews.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    {ar ? 'لا توجد بصمات بحاجة للمراجعة.' : 'Review queue is empty.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <form onSubmit={submitCorrection} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">
          {ar ? 'إضافة تصحيح / إجازة / مأمورية / توقف طقس' : 'Add Correction / Leave / Mission / Site Closure'}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'الموظف' : 'Employee'}
            </label>
            <select
              value={corrForm.empId}
              onChange={(e) => setCorrForm({ ...corrForm, empId: e.target.value })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.empNo} — {ar ? e.nameAr || e.nameEn : e.nameEn}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'الموقع' : 'Site'}
            </label>
            <select
              value={corrForm.siteId}
              onChange={(e) => setCorrForm({ ...corrForm, siteId: e.target.value })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'التاريخ' : 'Date'}
            </label>
            <input
              type="date"
              value={corrForm.date}
              onChange={(e) => setCorrForm({ ...corrForm, date: e.target.value })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'نوع الطلب' : 'Correction Type'}
            </label>
            <select
              value={corrForm.type}
              onChange={(e) => setCorrForm({ ...corrForm, type: e.target.value as AttendanceCorrection['type'] })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="LEAVE">{ar ? 'إجازة' : 'Leave'}</option>
              <option value="MISSION">{ar ? 'مأمورية' : 'Mission'}</option>
              <option value="MISSING_PUNCH">{ar ? 'بصمة ناقصة' : 'Missing Punch'}</option>
              <option value="MANUAL_ENTRY">{ar ? 'إدخال يدوي' : 'Manual Entry'}</option>
              <option value="WEATHER_STOPPAGE">{ar ? 'توقف طقس' : 'Weather Stoppage'}</option>
              <option value="SITE_CLOSURE">{ar ? 'إغلاق موقع' : 'Site Closure'}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'السبب' : 'Reason'}
            </label>
            <input
              required
              placeholder={ar ? 'سبب الطلب' : 'Enter reason'}
              value={corrForm.reason}
              onChange={(e) => setCorrForm({ ...corrForm, reason: e.target.value })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
        </div>
        <button
          type="submit"
          className="min-h-[42px] px-5 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59]"
        >
          {ar ? 'تسجيل الطلب' : 'Submit Correction'}
        </button>
        {corrections.length > 0 && (
          <div className="pt-3 border-t border-slate-100 text-xs text-slate-500">
            {ar ? `إجمالي الطلبات المسجلة: ${corrections.length}` : `Total logged corrections: ${corrections.length}`}
          </div>
        )}
      </form>
    </div>
  );
}

// =========================================================================
// 2. OVERTIME (2-step approval: manager -> HR)
// =========================================================================
export function AttendanceOvertimePage({
  lang,
  sites,
  employees,
  canApprove,
  onError,
  onNotice,
}: {
  lang: Lang;
  sites: AttendanceSite[];
  employees: Employee[];
  canApprove: boolean;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}) {
  const ar = lang === 'ar';
  const [items, setItems] = useState<AttendanceOvertime[]>([]);
  const [form, setForm] = useState({
    empId: employees[0]?.id || '',
    siteId: sites[0]?.id || '',
    date: new Date().toISOString().slice(0, 10),
    hours: 2,
    rateType: 'WEEKDAY' as 'WEEKDAY' | 'REST_DAY' | 'HOLIDAY',
    reason: '',
  });

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: AttendanceOvertime[] }>('/api/attendance/overtime');
      setItems(res.items || []);
    } catch {
      setItems([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/attendance/overtime', { method: 'POST', body: JSON.stringify(form) });
      setForm({ ...form, reason: '' });
      onNotice(ar ? 'تم إرسال طلب العمل الإضافي.' : 'Overtime request submitted.');
      void load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to submit overtime');
    }
  };

  const handleDecide = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    try {
      await apiFetch(`/api/attendance/overtime/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      onNotice(ar ? 'تم تحديث حالة الإضافي.' : 'Overtime updated.');
      void load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Decision failed');
    }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">
          {ar ? 'طلب عمل إضافي (اعتماد على مرحلتين: مدير ثم HR)' : 'Overtime Request (2-Step: Manager → HR)'}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'الموظف' : 'Employee'}
            </label>
            <select
              value={form.empId}
              onChange={(e) => setForm({ ...form, empId: e.target.value })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.empNo} — {ar ? e.nameAr || e.nameEn : e.nameEn}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'الموقع' : 'Site'}
            </label>
            <select
              value={form.siteId}
              onChange={(e) => setForm({ ...form, siteId: e.target.value })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'التاريخ' : 'Date'}
            </label>
            <input
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'عدد الساعات' : 'Overtime Hours'}
            </label>
            <input
              type="number"
              min={0.5}
              step={0.5}
              value={form.hours}
              onChange={(e) => setForm({ ...form, hours: Number(e.target.value) })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'نوع اليوم' : 'Rate Type'}
            </label>
            <select
              value={form.rateType}
              onChange={(e) => setForm({ ...form, rateType: e.target.value as 'WEEKDAY' | 'REST_DAY' | 'HOLIDAY' })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="WEEKDAY">{ar ? 'يوم عمل' : 'Weekday'}</option>
              <option value="REST_DAY">{ar ? 'يوم راحة' : 'Rest Day'}</option>
              <option value="HOLIDAY">{ar ? 'عطلة رسمية' : 'Holiday'}</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'سبب العمل الإضافي' : 'Reason'}
            </label>
            <input
              required
              placeholder={ar ? 'اكتب سبب العمل الإضافي...' : 'Reason...'}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <button
            type="submit"
            className="min-h-[42px] px-5 rounded-lg bg-[#0F766E] text-white text-sm font-medium"
          >
            {ar ? 'إرسال' : 'Submit'}
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-start px-4 py-2.5">{ar ? 'الموظف' : 'Employee'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'التاريخ' : 'Date'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الساعات' : 'Hours'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'المعامل' : 'Rate'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الحالة' : 'Status'}</th>
                <th className="text-end px-4 py-2.5">{ar ? 'إجراء' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{ar ? o.empNameAr || o.empNameEn : o.empNameEn || o.empId}</td>
                  <td className="px-4 py-2.5 text-slate-600">{o.date}</td>
                  <td className="px-4 py-2.5 text-slate-700">{o.hours}h</td>
                  <td className="px-4 py-2.5 text-slate-600">{o.rateType} (×{o.multiplier})</td>
                  <td className="px-4 py-2.5 text-xs font-medium">{o.status}</td>
                  <td className="px-4 py-2.5 text-end">
                    {canApprove && (o.status === 'PENDING_MANAGER' || o.status === 'PENDING_HR') && (
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDecide(o.id, 'APPROVED')}
                          className="min-h-[34px] px-2.5 rounded bg-emerald-600 text-white text-xs"
                        >
                          {ar ? 'اعتماد' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecide(o.id, 'REJECTED')}
                          className="min-h-[34px] px-2.5 rounded bg-red-600 text-white text-xs"
                        >
                          {ar ? 'رفض' : 'Reject'}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {!items.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    {ar ? 'لا توجد طلبات عمل إضافي.' : 'No overtime requests.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 3. DAILY WORKERS REGISTER
// =========================================================================
export function DailyWorkersPage({
  lang,
  employees,
}: {
  lang: Lang;
  employees: Employee[];
}) {
  const ar = lang === 'ar';
  const [days, setDays] = useState<AttendanceDay[]>([]);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  useEffect(() => {
    apiFetch<{ days: AttendanceDay[] }>(`/api/attendance/days?date=${encodeURIComponent(date)}`)
      .then((res) => setDays(res.days || []))
      .catch(() => setDays([]));
  }, [date]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            {ar ? 'سجل عمالة اليومية (وحدات اليوم: 1 / 0.5)' : 'Daily-Wage Workers Register (Day Units: 1 / 0.5)'}
          </h3>
          <p className="text-xs text-slate-500">
            {ar ? 'يتم احتساب اليوم الكامل أو نصف اليوم تلقائياً من ساعات العمل.' : 'Full (1) or half (0.5) day units are computed from shift hours.'}
          </p>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            {ar ? 'التاريخ' : 'Date'}
          </label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-200 px-3 text-sm"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-start px-4 py-2.5">{ar ? 'العامل' : 'Worker'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الساعات' : 'Hours'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'وحدة اليوم' : 'Day Unit'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'إضافي (د)' : 'OT (m)'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الحالة' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {days.map((d) => {
                const emp = employees.find((e) => e.id === d.empId);
                return (
                  <tr key={d.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {ar ? d.empNameAr || emp?.nameAr || d.empNameEn : d.empNameEn || emp?.nameEn || d.empId}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{d.hours?.toFixed(2) ?? '0.00'}</td>
                    <td className="px-4 py-2.5 font-semibold text-[#0F766E]">{d.dayUnits ?? 0}</td>
                    <td className="px-4 py-2.5 text-slate-600">{d.overtimeMin ?? 0}</td>
                    <td className="px-4 py-2.5 text-xs">{d.status}</td>
                  </tr>
                );
              })}
              {!days.length && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    {ar ? 'لا توجد سجلات لهذا اليوم.' : 'No worker records for this date.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 4. PERIODS & EXPORT
// =========================================================================
export function AttendancePeriodsPage({
  lang,
  canApprove,
  canExport,
  onError,
  onNotice,
}: {
  lang: Lang;
  canApprove: boolean;
  canExport: boolean;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}) {
  const ar = lang === 'ar';
  const [periods, setPeriods] = useState<AttendancePeriod[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ periods: AttendancePeriod[] }>('/api/attendance/periods');
      setPeriods(res.periods || []);
    } catch {
      setPeriods([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleClose = async (id: string) => {
    try {
      await apiFetch(`/api/attendance/periods/${id}/close`, { method: 'POST' });
      onNotice(ar ? 'تم إغلاق الفترة بنجاح.' : 'Period closed.');
      void load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Cannot close period');
    }
  };

  const handleExport = async (p: AttendancePeriod) => {
    try {
      const res = await apiFetch<{ rows: Record<string, unknown>[] }>(
        `/api/attendance/export?startDate=${encodeURIComponent(p.startDate)}&endDate=${encodeURIComponent(p.endDate)}`
      );
      const rows = res.rows || [];
      if (!rows.length) {
        onNotice(ar ? 'لا توجد بيانات للتصدير.' : 'No rows to export.');
        return;
      }
      const headers = Object.keys(rows[0]);
      const csv = [
        headers.join(','),
        ...rows.map((r) => headers.map((h) => JSON.stringify(r[h] ?? '')).join(',')),
      ].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance_${p.startDate}_${p.endDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Export failed');
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200">
        <h3 className="text-sm font-semibold text-slate-900">
          {ar ? 'فترات الحضور والإغلاق' : 'Attendance Periods & Lock'}
        </h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="text-start px-4 py-2.5">{ar ? 'الفترة' : 'Period'}</th>
              <th className="text-start px-4 py-2.5">{ar ? 'التكرار' : 'Frequency'}</th>
              <th className="text-start px-4 py-2.5">{ar ? 'من' : 'Start'}</th>
              <th className="text-start px-4 py-2.5">{ar ? 'إلى' : 'End'}</th>
              <th className="text-start px-4 py-2.5">{ar ? 'الحالة' : 'Status'}</th>
              <th className="text-end px-4 py-2.5">{ar ? 'إجراءات' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {periods.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2.5 font-medium text-slate-900">{p.name}</td>
                <td className="px-4 py-2.5 text-slate-600">{p.frequency}</td>
                <td className="px-4 py-2.5 text-slate-600">{p.startDate}</td>
                <td className="px-4 py-2.5 text-slate-600">{p.endDate}</td>
                <td className="px-4 py-2.5">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${p.status === 'CLOSED' ? 'bg-slate-200 text-slate-700' : 'bg-emerald-50 text-emerald-700'}`}>
                    {p.status}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-end">
                  <div className="inline-flex gap-1.5">
                    {canExport && (
                      <button
                        type="button"
                        onClick={() => handleExport(p)}
                        className="min-h-[34px] px-2.5 rounded border border-slate-200 text-xs inline-flex items-center gap-1 hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        CSV
                      </button>
                    )}
                    {canApprove && p.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => handleClose(p.id)}
                        className="min-h-[34px] px-2.5 rounded bg-slate-800 text-white text-xs inline-flex items-center gap-1"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        {ar ? 'إغلاق' : 'Close'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!periods.length && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  {ar ? 'لا توجد فترات مسجلة. اضغط تحميل البيانات الافتراضية في الإعدادات.' : 'No periods yet. Use Seed Defaults in Attendance Settings.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// =========================================================================
// 5. REPORTS
// =========================================================================
export function AttendanceReportsPage({ lang }: { lang: Lang }) {
  const ar = lang === 'ar';
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            {ar ? 'تقارير الحضور والانصراف' : 'Attendance Reports'}
          </h3>
          <p className="text-xs text-slate-500">
            {ar ? 'ملخص المواقع، التأخير، الغياب، العمل الإضافي، وحالة الأجهزة.' : 'Site summaries, lateness, absence, overtime, and kiosk health.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[42px] px-4 rounded-lg border border-slate-200 text-sm font-medium inline-flex items-center gap-2 hover:bg-slate-50"
        >
          <Printer className="w-4 h-4" />
          {ar ? 'طباعة / PDF' : 'Print / PDF'}
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { en: 'Attendance by Site', ar: 'الحضور حسب الموقع', descEn: 'Daily & monthly headcount breakdown across construction sites.', descAr: 'توزيع أعداد الحضور اليومية والشهرية عبر المواقع.' },
          { en: 'Lateness & Absence', ar: 'التأخير والغياب', descEn: 'Threshold exceptions, early leaves, and unexcused absences.', descAr: 'تجاوزات السماح والانصراف المبكر والغياب.' },
          { en: 'Overtime & Payroll', ar: 'الإضافي والرواتب', descEn: 'Approved overtime hours with weekday, rest-day, and holiday multipliers.', descAr: 'ساعات الإضافي المعتمدة ومعاملات الأيام.' },
        ].map((card) => (
          <div key={card.en} className="border border-slate-200 rounded-xl p-4 bg-slate-50/60">
            <div className="font-semibold text-slate-900 text-sm">{ar ? card.ar : card.en}</div>
            <p className="text-xs text-slate-500 mt-1">{ar ? card.descAr : card.descEn}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// =========================================================================
// 6. SETTINGS
// =========================================================================
export function AttendanceSettingsPage({
  lang,
  settings,
  employees,
  departments,
  canEdit,
  onRefresh,
  onError,
  onNotice,
}: {
  lang: Lang;
  settings: AttendanceSettings;
  employees: Employee[];
  departments: Department[];
  canEdit: boolean;
  onRefresh: () => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}) {
  const ar = lang === 'ar';
  const [form, setForm] = useState<AttendanceSettings>(settings);
  const [empFilter, setEmpFilter] = useState('');
  const [saving, setSaving] = useState(false);

  const toggleMultiDept = (deptId: string) => {
    const current = Array.isArray(form.multiPunchDeptIds) ? form.multiPunchDeptIds : [];
    const next = current.includes(deptId) ? current.filter((x) => x !== deptId) : [...current, deptId];
    setForm({ ...form, multiPunchDeptIds: next });
  };

  const toggleMultiEmp = (empId: string) => {
    const current = Array.isArray(form.multiPunchEmpIds) ? form.multiPunchEmpIds : [];
    const next = current.includes(empId) ? current.filter((x) => x !== empId) : [...current, empId];
    setForm({ ...form, multiPunchEmpIds: next });
  };

  // Camera device preference state (saved locally per browser/device)
  const [camPref, setCamPref] = useState<CameraPreference>(() => getCameraPreference());
  const [camDevices, setCamDevices] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [testingCam, setTestingCam] = useState(false);
  const [camTestErr, setCamTestErr] = useState('');
  const testVideoRef = useRef<HTMLVideoElement | null>(null);
  const testStreamRef = useRef<MediaStream | null>(null);

  const stopTestCamera = useCallback(() => {
    if (testStreamRef.current) {
      testStreamRef.current.getTracks().forEach((t) => t.stop());
      testStreamRef.current = null;
    }
    setTestingCam(false);
  }, []);

  const refreshDevices = useCallback(async () => {
    try {
      const list = await listVideoDevices();
      setCamDevices(list);
    } catch {
      setCamDevices([]);
    }
  }, []);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    void refreshDevices();
    return () => stopTestCamera();
  }, [refreshDevices, stopTestCamera]);

  const updateCamPref = (patch: Partial<CameraPreference>) => {
    const next = { ...camPref, ...patch };
    setCamPref(next);
    saveCameraPreference(next);
    onNotice(ar ? 'تم حفظ إعداد الكاميرا لهذا الجهاز.' : 'Camera preference saved for this device.');
  };

  const handleTestCamera = async () => {
    if (testingCam) {
      stopTestCamera();
      return;
    }
    setCamTestErr('');
    try {
      const stream = await openCameraStream(camPref);
      testStreamRef.current = stream;
      setTestingCam(true);
      await refreshDevices();
      requestAnimationFrame(() => {
        if (testVideoRef.current) {
          testVideoRef.current.srcObject = stream;
          void testVideoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      setCamTestErr(err instanceof Error ? err.message : 'Could not start video source.');
      stopTestCamera();
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/attendance/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onNotice(ar ? 'تم حفظ الإعدادات.' : 'Settings saved.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleCleanup = async () => {
    try {
      const res = await apiFetch<{ deletedCount?: number }>('/api/attendance/cleanup', { method: 'POST' });
      onNotice(ar ? `تم حذف ${res.deletedCount ?? 0} صورة منتهية الصلاحية.` : `Removed ${res.deletedCount ?? 0} expired selfie(s).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Cleanup failed');
    }
  };

  const handleSeed = async () => {
    try {
      await apiFetch('/api/attendance/seed', { method: 'POST' });
      onNotice(ar ? 'تم تحميل البيانات الافتراضية للحضور.' : 'Attendance defaults seeded.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Seed failed');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#0F766E]" />
              {ar ? 'إعدادات جهاز الكاميرا' : 'Camera Device Settings'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {ar
                ? 'اختر الكاميرا المناسبة والدقة لهذا الجهاز لضمان عمل بصمة الوجه بسلاسة.'
                : 'Select the camera and resolution for this browser/device so face capture runs smoothly.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={refreshDevices}
              className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {ar ? 'تحديث الأجهزة' : 'Refresh Cameras'}
            </button>
            <button
              type="button"
              onClick={handleTestCamera}
              className="min-h-[40px] px-4 rounded-lg bg-[#0F766E] text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#115E59]"
            >
              <Camera className="w-3.5 h-3.5" />
              {testingCam ? (ar ? 'إيقاف الاختبار' : 'Stop Test') : ar ? 'اختبار الكاميرا' : 'Test Camera'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'الكاميرا المفضلة' : 'Preferred Camera Device'}
            </label>
            <select
              value={camPref.deviceId}
              onChange={(e) => updateCamPref({ deviceId: e.target.value })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="">{ar ? 'تلقائي (الأفضل توافقاً)' : 'Auto (Most Compatible)'}</option>
              {camDevices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'اتجاه الكاميرا' : 'Facing Mode'}
            </label>
            <select
              value={camPref.facingMode}
              onChange={(e) => updateCamPref({ facingMode: e.target.value as 'user' | 'environment' })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="user">{ar ? 'أمامية (Front / User)' : 'Front (User)'}</option>
              <option value="environment">{ar ? 'خلفية (Rear / Environment)' : 'Rear (Environment)'}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'دقة الفيديو' : 'Video Resolution'}
            </label>
            <select
              value={camPref.resolution}
              onChange={(e) => updateCamPref({ resolution: e.target.value as CameraPreference['resolution'] })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="default">{ar ? 'افتراضي (الأكثر توافقاً)' : 'Default (Most Compatible)'}</option>
              <option value="480p">{ar ? '480p (سريع)' : '480p (Fast)'}</option>
              <option value="720p">{ar ? '720p (عالي الجودة)' : '720p (HD)'}</option>
            </select>
          </div>
        </div>

        {camTestErr && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {camTestErr} — {ar ? 'جرّب اختيار كاميرا أخرى أو أغلق أي تطبيق آخر يستخدم الكاميرا.' : 'Try selecting another camera device or closing other apps using the webcam.'}
          </div>
        )}

        {testingCam && (
          <div className="max-w-sm rounded-xl overflow-hidden bg-slate-900 border border-slate-200 aspect-[4/3]">
            <video ref={testVideoRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-slate-900">
          {ar ? 'إعدادات وحدة الحضور' : 'Attendance Module Settings'}
        </h3>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSeed}
              className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50"
            >
              <Database className="w-3.5 h-3.5 text-[#0F766E]" />
              {ar ? 'تحميل البيانات الافتراضية' : 'Seed Attendance Defaults'}
            </button>
            <button
              type="button"
              onClick={handleCleanup}
              className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 text-xs font-medium inline-flex items-center gap-1.5 text-amber-700 hover:bg-amber-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {ar ? 'تنظيف صور السيلفي' : 'Run Selfie Cleanup'}
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            {ar ? 'المنطقة الزمنية للدولة' : 'Country Timezone'}
          </label>
          <select
            disabled={!canEdit}
            value={form.timezone || 'Africa/Cairo'}
            onChange={(e) => setForm({ ...form, timezone: e.target.value })}
            className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 text-sm disabled:bg-slate-50"
          >
            <option value="Africa/Cairo">{ar ? 'مصر — القاهرة (Africa/Cairo)' : 'Egypt — Cairo (Africa/Cairo)'}</option>
            <option value="Asia/Riyadh">{ar ? 'السعودية — الرياض (Asia/Riyadh)' : 'Saudi Arabia — Riyadh (Asia/Riyadh)'}</option>
            <option value="Asia/Dubai">{ar ? 'الإمارات — دبي (Asia/Dubai)' : 'UAE — Dubai (Asia/Dubai)'}</option>
            <option value="Asia/Kuwait">{ar ? 'الكويت (Asia/Kuwait)' : 'Kuwait (Asia/Kuwait)'}</option>
            <option value="Asia/Qatar">{ar ? 'قطر — الدوحة (Asia/Qatar)' : 'Qatar — Doha (Asia/Qatar)'}</option>
            <option value="Asia/Amman">{ar ? 'الأردن — عمّان (Asia/Amman)' : 'Jordan — Amman (Asia/Amman)'}</option>
            <option value="Africa/Casablanca">{ar ? 'المغرب (Africa/Casablanca)' : 'Morocco (Africa/Casablanca)'}</option>
            <option value="Europe/London">{ar ? 'لندن (Europe/London)' : 'London (Europe/London)'}</option>
            <option value="UTC">UTC</option>
          </select>
          <p className="text-[11px] text-slate-400 mt-1">
            {ar ? 'يُستخدم لعرض أوقات الحضور والانصراف وحساب التأخير.' : 'Used to display punch times and calculate lateness.'}
          </p>
        </div>
        {[
          { key: 'graceMinutes', en: 'Grace Minutes', ar: 'دقائق السماح', step: 1 },
          { key: 'faceThreshold', en: 'Face Distance Threshold', ar: 'حد مطابقة الوجه', step: 0.01 },
          { key: 'faceReviewMargin', en: 'Face Review Margin', ar: 'هامش المراجعة', step: 0.01 },
          {
            key: 'gpsAccuracyLimitMeters',
            en: 'GPS Accuracy Limit (m)',
            ar: 'حد دقة GPS (متر)',
            step: 10,
            hintEn: 'Increase if indoor/laptop punches trigger LOW_GPS_ACCURACY (typical: 150–400m).',
            hintAr: 'ارفع القيمة إذا ظهرت ملاحظة LOW_GPS_ACCURACY داخل المباني (المعتاد: 150–400 متر).',
          },
          { key: 'clockDriftLimitSeconds', en: 'Clock Drift Limit (s)', ar: 'حد انحراف الوقت (ث)', step: 10 },
          { key: 'selfieRetentionDays', en: 'Selfie Retention (days)', ar: 'احتفاظ الصور (يوم)', step: 1 },
          { key: 'fullDayHoursThreshold', en: 'Full Day Hours', ar: 'ساعات اليوم الكامل', step: 0.5 },
          { key: 'halfDayHoursThreshold', en: 'Half Day Hours', ar: 'ساعات نصف اليوم', step: 0.5 },
          { key: 'overtimeWeekdayMultiplier', en: 'OT Weekday Multiplier', ar: 'معامل إضافي العمل', step: 0.05 },
        ].map((f) => (
          <div key={f.key}>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? f.ar : f.en}
            </label>
            <input
              type="number"
              step={f.step}
              disabled={!canEdit}
              value={Number(form[f.key as keyof AttendanceSettings] ?? 0)}
              onChange={(e) => setForm({ ...form, [f.key]: Number(e.target.value) })}
              className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm disabled:bg-slate-50"
            />
            {f.hintEn && (
              <p className="text-[11px] text-slate-400 mt-1">{ar ? f.hintAr : f.hintEn}</p>
            )}
          </div>
        ))}
      </div>

      {/* Multi Check-In / Check-Out Rules */}
      <div className="pt-5 border-t border-slate-200 space-y-4">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            {ar ? 'تعدد الحضور والانصراف (Multi Check-In / Check-Out)' : 'Multi Check-In / Check-Out'}
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            {ar
              ? 'فعّل هذا الخيار للأقسام أو الموظفين المحددين لاحتساب كل جلسة (دخول ← خروج) وجمع إجمالي الساعات اليومية.'
              : 'Enable for specific departments or employees so each IN → OUT session is tracked and summed into total daily hours.'}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                {ar ? 'الأقسام المسموح لها' : 'Enabled Departments'}
              </span>
              <span className="text-xs text-slate-400">{form.multiPunchDeptIds?.length ?? 0}</span>
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1.5">
              {departments.map((d) => {
                const checked = Boolean(form.multiPunchDeptIds?.includes(d.id));
                return (
                  <label key={d.id} className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer py-1">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={checked}
                      onChange={() => toggleMultiDept(d.id)}
                      className="w-4 h-4 accent-[#0F766E]"
                    />
                    <span>{ar ? d.nameAr || d.nameEn : d.nameEn}</span>
                  </label>
                );
              })}
              {!departments.length && (
                <p className="text-xs text-slate-400">{ar ? 'لا توجد أقسام مسجلة.' : 'No departments found.'}</p>
              )}
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                {ar ? 'الموظفون المحددون' : 'Enabled Employees'}
              </span>
              <span className="text-xs text-slate-400">{form.multiPunchEmpIds?.length ?? 0}</span>
            </div>
            <div>
              <label className="sr-only">{ar ? 'بحث عن موظف' : 'Filter employees'}</label>
              <input
                type="text"
                value={empFilter}
                onChange={(e) => setEmpFilter(e.target.value)}
                placeholder={ar ? 'ابحث بالاسم أو الرقم...' : 'Filter by name or ID...'}
                className="w-full min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs"
              />
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1.5">
              {employees
                .filter((e) => {
                  if (!empFilter.trim()) return true;
                  const q = empFilter.toLowerCase();
                  return (
                    e.empNo.toLowerCase().includes(q) ||
                    e.nameEn.toLowerCase().includes(q) ||
                    (e.nameAr || '').toLowerCase().includes(q)
                  );
                })
                .map((e) => {
                  const checked = Boolean(form.multiPunchEmpIds?.includes(e.id));
                  return (
                    <label key={e.id} className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer py-1">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={checked}
                        onChange={() => toggleMultiEmp(e.id)}
                        className="w-4 h-4 accent-[#0F766E]"
                      />
                      <span>
                        {e.empNo} — {ar ? e.nameAr || e.nameEn : e.nameEn}
                      </span>
                    </label>
                  );
                })}
              {!employees.length && (
                <p className="text-xs text-slate-400">{ar ? 'لا يوجد موظفون.' : 'No employees found.'}</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {canEdit && (
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="min-h-[44px] px-6 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59] disabled:opacity-50"
        >
          {saving ? (ar ? 'جاري الحفظ...' : 'Saving...') : ar ? 'حفظ الإعدادات' : 'Save Settings'}
        </button>
      )}
      </div>
    </div>
  );
}
