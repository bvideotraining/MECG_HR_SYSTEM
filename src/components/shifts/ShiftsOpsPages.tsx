import { useCallback, useEffect, useState } from 'react';
import {
  CloudRain,
  Copy,
  Download,
  Lock,
  Plus,
  Send,
  Trash2,
  UserCheck,
  X,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type {
  ShiftAssignment,
  ShiftDemand,
  ShiftEmpSkill,
  ShiftOpenShift,
  ShiftRoster,
  ShiftSwap,
  ShiftTemplate,
} from '../../types.ts';
import type { ShiftsCommonProps } from './ShiftsCorePages.tsx';

function addDaysIso(iso: string, delta: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

// =========================================================================
// 1. ROSTER BUILDER (/shifts/roster)
// =========================================================================
export function ShiftRosterPage({ lang, isHr, isManager, sites, employees, onError, onNotice }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [daysCount, setDaysCount] = useState(7);
  const [siteId, setSiteId] = useState(sites[0]?.id || '');
  const [assignments, setAssignments] = useState<ShiftAssignment[]>([]);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [rosters, setRosters] = useState<ShiftRoster[]>([]);
  const [loading, setLoading] = useState(true);
  const [cellModal, setCellModal] = useState<{ empId: string; empName: string; date: string; existing?: ShiftAssignment } | null>(null);
  const [cellForm, setCellForm] = useState({ kind: 'SHIFT' as 'SHIFT' | 'OFF' | 'TRAVEL', templateId: '', trade: '', notes: '' });
  const [weatherNote, setWeatherNote] = useState('');

  const endDate = addDaysIso(startDate, daysCount - 1);
  const dates = Array.from({ length: daysCount }, (_, i) => addDaysIso(startDate, i));

  useEffect(() => {
    if (!siteId && sites[0]?.id) setSiteId(sites[0].id);
  }, [sites, siteId]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ startDate, endDate });
      if (siteId) qs.set('siteId', siteId);
      const [aRes, tRes, rRes] = await Promise.all([
        apiFetch<{ items: ShiftAssignment[] }>(`/api/shifts/assignments?${qs.toString()}`),
        apiFetch<{ items: ShiftTemplate[] }>('/api/shifts/templates'),
        apiFetch<{ items: ShiftRoster[] }>('/api/shifts/rosters'),
      ]);
      setAssignments(aRes.items || []);
      setTemplates(tRes.items || []);
      setRosters(rRes.items || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load roster');
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, siteId, onError]);

  useEffect(() => { void load(); }, [load]);

  const openCell = (empId: string, empName: string, date: string) => {
    if (!isHr && !isManager) return;
    const existing = assignments.find((a) => a.empId === empId && a.date === date);
    setCellModal({ empId, empName, date, existing });
    setCellForm({
      kind: existing?.kind || 'SHIFT',
      templateId: existing?.templateId || templates[0]?.id || '',
      trade: existing?.trade || '',
      notes: existing?.notes || '',
    });
  };

  const saveCell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cellModal) return;
    try {
      const res = await apiFetch<{ warnings?: string[] }>('/api/shifts/assignments', {
        method: 'POST',
        body: JSON.stringify({
          empId: cellModal.empId,
          date: cellModal.date,
          siteId,
          ...cellForm,
          source: 'MANUAL',
        }),
      });
      if (res.warnings?.length) {
        onNotice(`${ar ? 'تم الحفظ مع تحذير:' : 'Saved with warning:'} ${res.warnings.join(' ')}`);
      } else {
        onNotice(ar ? 'تم حفظ التكليف.' : 'Assignment saved.');
      }
      setCellModal(null);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Assignment rejected');
    }
  };

  const copyWeek = async () => {
    try {
      const res = await apiFetch<{ copied: number }>('/api/shifts/assignments/copy-week', {
        method: 'POST',
        body: JSON.stringify({ fromStartDate: startDate, toStartDate: addDaysIso(startDate, 7), siteId }),
      });
      onNotice(ar ? `تم نسخ ${res.copied} تكليف للأسبوع التالي.` : `Copied ${res.copied} assignment(s) to next week.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Copy failed');
    }
  };

  const triggerWeather = async (action: 'STOPPED' | 'SHIFTED') => {
    try {
      const res = await apiFetch<{ affected: number }>('/api/shifts/assignments/weather', {
        method: 'POST',
        body: JSON.stringify({ siteId, date: startDate, action, note: weatherNote || `Weather ${action} on ${startDate}` }),
      });
      onNotice(ar ? `تم تحديث ${res.affected} تكليف وإشعار الموظفين.` : `Weather ${action}: notified ${res.affected} employee(s).`);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Weather action failed');
    }
  };

  const createDraftRoster = async () => {
    try {
      await apiFetch('/api/shifts/rosters', {
        method: 'POST',
        body: JSON.stringify({ siteId, nameEn: `Roster ${startDate}`, nameAr: `جدول ${startDate}`, startDate, endDate }),
      });
      onNotice(ar ? 'تم إنشاء مسودة جدول.' : 'Draft roster created.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create roster');
    }
  };

  const canEdit = isHr || isManager;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select value={siteId} onChange={(e) => setSiteId(e.target.value)} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
            <option value="">{ar ? 'كل المواقع' : 'All sites'}</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{ar ? s.nameAr : s.nameEn}</option>)}
          </select>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <select value={daysCount} onChange={(e) => setDaysCount(Number(e.target.value))} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
            <option value={7}>{ar ? 'أسبوع (7 أيام)' : 'Week (7d)'}</option>
            <option value={14}>{ar ? 'أسبوعان (14 يوم)' : '2 Weeks (14d)'}</option>
            <option value={28}>{ar ? 'شهر (28 يوم)' : 'Month (28d)'}</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <>
              <button type="button" onClick={copyWeek} className="min-h-[38px] inline-flex items-center gap-1 px-3 border border-slate-200 rounded-lg hover:bg-slate-50"><Copy className="w-3.5 h-3.5" /> {ar ? 'نسخ الأسبوع' : 'Copy Week'}</button>
              <button type="button" onClick={createDraftRoster} className="min-h-[38px] inline-flex items-center gap-1 px-3 bg-[#0F766E] text-white rounded-lg"><Plus className="w-3.5 h-3.5" /> {ar ? 'حفظ كمسودة جدول' : 'Create Roster'}</button>
            </>
          )}
          <a href={`/api/shifts/export?startDate=${startDate}&endDate=${endDate}`} className="min-h-[38px] inline-flex items-center gap-1 px-3 border border-slate-200 rounded-lg hover:bg-slate-50"><Download className="w-3.5 h-3.5" /> CSV</a>
        </div>
      </div>

      {canEdit && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs">
          <CloudRain className="w-4 h-4 text-slate-600" />
          <input type="text" value={weatherNote} onChange={(e) => setWeatherNote(e.target.value)} placeholder={ar ? 'ملاحظة طوارئ طقس...' : 'Weather contingency note...'} className="flex-1 min-w-[180px] min-h-[34px] px-2.5 bg-white border border-slate-200 rounded-lg" />
          <button type="button" onClick={() => triggerWeather('STOPPED')} className="min-h-[34px] px-3 bg-amber-600 text-white rounded-lg font-medium">{ar ? 'إيقاف يوم الموقع' : 'Weather Stop'}</button>
          <button type="button" onClick={() => triggerWeather('SHIFTED')} className="min-h-[34px] px-3 border border-slate-300 bg-white rounded-lg">{ar ? 'تعديل الموعد' : 'Shift Hours'}</button>
        </div>
      )}

      {/* Horizontally scrollable grid inside its own container */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">{ar ? 'جاري التحميل...' : 'Loading...'}</div>
        ) : (
          <table className="w-full text-xs border-collapse min-w-[720px]">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2.5 text-start sticky start-0 bg-slate-50 border-b border-e border-slate-200 min-w-[160px]">{ar ? 'الموظف' : 'Employee'}</th>
                {dates.map((d) => (
                  <th key={d} className="px-2 py-2.5 text-center border-b border-slate-200 min-w-[84px] tabular-nums">{d.slice(5)}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employees.slice(0, 40).map((emp) => (
                <tr key={emp.id}>
                  <td className="px-3 py-2 font-medium text-slate-900 sticky start-0 bg-white border-e border-slate-200 truncate max-w-[180px]">
                    {ar ? (emp.nameAr || emp.nameEn) : emp.nameEn}
                  </td>
                  {dates.map((d) => {
                    const a = assignments.find((x) => x.empId === emp.id && x.date === d);
                    const tpl = a?.templateId ? templates.find((t) => t.id === a.templateId) : undefined;
                    return (
                      <td key={d} className="p-1 text-center border-e border-slate-50">
                        <button
                          type="button"
                          onClick={() => openCell(emp.id, ar ? (emp.nameAr || emp.nameEn) : emp.nameEn, d)}
                          className="w-full min-h-[40px] rounded-lg px-1.5 py-1 text-[10px] font-medium border transition hover:border-[#0F766E]"
                          style={
                            a?.status === 'WEATHER_STOP'
                              ? { backgroundColor: '#FEF3C7', borderColor: '#F59E0B', color: '#92400E' }
                              : a?.kind === 'SHIFT' && tpl
                                ? { backgroundColor: `${tpl.color}18`, borderColor: `${tpl.color}55`, color: tpl.color }
                                : a?.kind === 'TRAVEL'
                                  ? { backgroundColor: '#FFFBEB', borderColor: '#FCD34D', color: '#B45309' }
                                  : a?.kind === 'OFF'
                                    ? { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1', color: '#64748B' }
                                    : { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', color: '#94A3B8' }
                          }
                        >
                          {a?.status === 'WEATHER_STOP'
                            ? (ar ? 'توقف' : 'STOP')
                            : a?.kind === 'SHIFT'
                              ? (tpl?.code || 'SHIFT')
                              : a?.kind === 'TRAVEL'
                                ? 'TRV'
                                : a?.kind === 'OFF'
                                  ? 'OFF'
                                  : '+'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {rosters.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
          <h3 className="text-sm font-semibold text-slate-900">{ar ? 'إصدارات الجداول والنشر' : 'Roster Versions & Publishing'}</h3>
          <div className="divide-y divide-slate-100">
            {rosters.map((r) => (
              <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-900">{ar ? r.nameAr : r.nameEn}</span>{' '}
                  <span className="text-slate-500 tabular-nums">v{r.version} · {r.startDate} → {r.endDate}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded font-medium ${r.status === 'PUBLISHED' ? 'bg-emerald-50 text-emerald-700' : r.status === 'LOCKED' ? 'bg-slate-200 text-slate-700' : 'bg-amber-50 text-amber-700'}`}>{r.status}</span>
                  {canEdit && r.status !== 'LOCKED' && (
                    <button type="button" onClick={async () => { await apiFetch(`/api/shifts/rosters/${r.id}/publish`, { method: 'POST' }); onNotice(ar ? 'تم نشر الجدول وإشعار الموظفين.' : 'Roster published & staff notified.'); await load(); }} className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0F766E] text-white rounded">
                      <Send className="w-3 h-3" /> {ar ? 'نشر' : 'Publish'}
                    </button>
                  )}
                  {isHr && r.status === 'PUBLISHED' && (
                    <button type="button" onClick={async () => { await apiFetch(`/api/shifts/rosters/${r.id}/lock`, { method: 'POST' }); onNotice(ar ? 'تم إغلاق الجدول.' : 'Roster locked.'); await load(); }} className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded">
                      <Lock className="w-3 h-3" /> {ar ? 'قفل' : 'Lock'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {cellModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={saveCell} className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm text-slate-900">{cellModal.empName} — {cellModal.date}</div>
              <button type="button" onClick={() => setCellModal(null)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <select value={cellForm.kind} onChange={(e) => setCellForm({ ...cellForm, kind: e.target.value as 'SHIFT' | 'OFF' | 'TRAVEL' })} className="w-full min-h-[40px] px-3 border border-slate-200 rounded-lg bg-white">
              <option value="SHIFT">{ar ? 'وردية عمل' : 'SHIFT'}</option>
              <option value="OFF">{ar ? 'يوم راحة' : 'OFF'}</option>
              <option value="TRAVEL">{ar ? 'يوم سفر' : 'TRAVEL'}</option>
            </select>
            {cellForm.kind === 'SHIFT' && (
              <select required value={cellForm.templateId} onChange={(e) => setCellForm({ ...cellForm, templateId: e.target.value })} className="w-full min-h-[40px] px-3 border border-slate-200 rounded-lg bg-white">
                <option value="">{ar ? 'اختر قالب الوردية...' : 'Select template...'}</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.code} — {ar ? t.nameAr : t.nameEn} ({t.startTime}–{t.endTime})</option>)}
              </select>
            )}
            <input type="text" value={cellForm.trade} onChange={(e) => setCellForm({ ...cellForm, trade: e.target.value })} placeholder={ar ? 'المهنة / التخصص (اختياري)' : 'Trade (optional)'} className="w-full min-h-[40px] px-3 border border-slate-200 rounded-lg" />
            <input type="text" value={cellForm.notes} onChange={(e) => setCellForm({ ...cellForm, notes: e.target.value })} placeholder={ar ? 'ملاحظة (اختياري)' : 'Notes (optional)'} className="w-full min-h-[40px] px-3 border border-slate-200 rounded-lg" />
            <div className="flex justify-end gap-2 pt-2">
              {cellModal.existing && (
                <button type="button" onClick={async () => { await apiFetch(`/api/shifts/assignments/${cellModal.existing!.id}`, { method: 'DELETE' }); setCellModal(null); await load(); }} className="px-3 py-2 text-red-600 border border-red-200 rounded-lg">{ar ? 'حذف' : 'Delete'}</button>
              )}
              <button type="button" onClick={() => setCellModal(null)} className="px-3 py-2 border border-slate-200 rounded-lg">{ar ? 'إلغاء' : 'Cancel'}</button>
              <button type="submit" className="px-4 py-2 bg-[#0F766E] text-white rounded-lg font-medium">{ar ? 'حفظ' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 2. DEMAND, COVERAGE & MUSTER (/shifts/demand)
// =========================================================================
export function ShiftDemandPage({ lang, isHr, isManager, sites, onError, onNotice }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [rows, setRows] = useState<Array<ShiftDemand & { filled: number; gap: number }>>([]);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [muster, setMuster] = useState<{ expected: number; onSite: number; list: Array<{ empId: string; empNameEn: string; checkedIn: boolean; lastPunchTime: string }> } | null>(null);
  const [form, setForm] = useState({ siteId: sites[0]?.id || '', date: new Date().toISOString().slice(0, 10), templateId: '', trade: '', requiredCount: 5, dailyWageNeeded: 0, projectPhase: '' });

  const load = useCallback(async () => {
    try {
      const start = new Date().toISOString().slice(0, 10);
      const end = addDaysIso(start, 13);
      const [cRes, tRes, mRes] = await Promise.all([
        apiFetch<{ rows: typeof rows }>(`/api/shifts/coverage?startDate=${start}&endDate=${end}`),
        apiFetch<{ items: ShiftTemplate[] }>('/api/shifts/templates'),
        apiFetch<typeof muster>(`/api/shifts/muster?date=${start}`),
      ]);
      setRows(cRes.rows || []);
      setTemplates(tRes.items || []);
      setMuster(mRes);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load demand');
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/shifts/demand', { method: 'POST', body: JSON.stringify({ ...form, requiredCount: Number(form.requiredCount), dailyWageNeeded: Number(form.dailyWageNeeded) }) });
      onNotice(ar ? 'تمت إضافة الاحتياج.' : 'Demand record added.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add demand');
    }
  };

  return (
    <div className="space-y-4">
      {(isHr || isManager) && (
        <form onSubmit={submit} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <select value={form.siteId} onChange={(e) => setForm({ ...form, siteId: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
            {sites.map((s) => <option key={s.id} value={s.id}>{ar ? s.nameAr : s.nameEn}</option>)}
          </select>
          <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <select value={form.templateId} onChange={(e) => setForm({ ...form, templateId: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
            <option value="">{ar ? 'أي وردية' : 'Any shift'}</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
          </select>
          <input required value={form.trade} onChange={(e) => setForm({ ...form, trade: e.target.value })} placeholder={ar ? 'المهنة (نجار/حداد)' : 'Trade (e.g. Mason)'} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <input type="number" min={1} value={form.requiredCount} onChange={(e) => setForm({ ...form, requiredCount: Number(e.target.value) })} placeholder="Req" className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <button type="submit" className="min-h-[38px] bg-[#0F766E] text-white rounded-lg font-medium">{ar ? 'إضافة احتياج' : 'Add Demand'}</button>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold">{ar ? 'الاحتياج والتغطية' : 'Manpower Demand & Coverage Gap'}</div>
        {rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">{ar ? 'لا توجد متطلبات عمالة مسجلة.' : 'No manpower demand records for the next 14 days.'}</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2.5 text-start">{ar ? 'التاريخ' : 'Date'}</th>
                <th className="px-4 py-2.5 text-start">{ar ? 'الموقع' : 'Site'}</th>
                <th className="px-4 py-2.5 text-start">{ar ? 'المهنة' : 'Trade'}</th>
                <th className="px-4 py-2.5 text-end">{ar ? 'مطلوب' : 'Required'}</th>
                <th className="px-4 py-2.5 text-end">{ar ? 'مغطى' : 'Filled'}</th>
                <th className="px-4 py-2.5 text-end">{ar ? 'عجز' : 'Gap'}</th>
                <th className="px-4 py-2.5 text-end"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 tabular-nums">{r.date}</td>
                  <td className="px-4 py-2.5">{sites.find((s) => s.id === r.siteId)?.nameEn || r.siteId}</td>
                  <td className="px-4 py-2.5 font-medium">{r.trade}</td>
                  <td className="px-4 py-2.5 text-end tabular-nums">{r.requiredCount}</td>
                  <td className="px-4 py-2.5 text-end tabular-nums text-[#0F766E]">{r.filled}</td>
                  <td className="px-4 py-2.5 text-end tabular-nums font-semibold">{r.gap > 0 ? <span className="text-amber-700">{r.gap}</span> : '0'}</td>
                  <td className="px-4 py-2.5 text-end"><button type="button" onClick={async () => { await apiFetch(`/api/shifts/demand/${r.id}`, { method: 'DELETE' }); await load(); }} className="p-1 text-slate-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {muster && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">{ar ? 'كشف الطوارئ (المتوقع مقابل البصمات الحية)' : 'Emergency Muster List (Expected vs Live Punches)'}</h3>
            <span className="font-semibold text-[#0F766E] tabular-nums">{muster.onSite} / {muster.expected} {ar ? 'بالموقع' : 'on site'}</span>
          </div>
          {muster.list.length === 0 ? (
            <div className="text-slate-500">{ar ? 'لا يوجد موظفون مجدولون اليوم.' : 'No employees scheduled today.'}</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {muster.list.map((m) => (
                <div key={m.empId} className={`flex items-center justify-between px-3 py-2 rounded-lg border ${m.checkedIn ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200 bg-slate-50'}`}>
                  <span className="font-medium truncate">{m.empNameEn}</span>
                  {m.checkedIn ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 3. SKILLS & LICENCES (/shifts/skills)
// =========================================================================
export function ShiftSkillsPage({ lang, isHr, employees, onError, onNotice }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [items, setItems] = useState<ShiftEmpSkill[]>([]);
  const [form, setForm] = useState({ empId: '', trade: '', certificateName: '', licenceNo: '', expiryDate: '', restrictedDuty: '' as '' | 'MINOR' | 'PREGNANCY' | 'MEDICAL', verified: true });

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: ShiftEmpSkill[] }>('/api/shifts/skills');
      setItems(res.items || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load skills');
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === form.empId);
    try {
      await apiFetch('/api/shifts/skills', {
        method: 'POST',
        body: JSON.stringify({ ...form, empNameEn: emp?.nameEn || form.empId, empNameAr: emp?.nameAr || emp?.nameEn || form.empId }),
      });
      setForm({ empId: '', trade: '', certificateName: '', licenceNo: '', expiryDate: '', restrictedDuty: '', verified: true });
      onNotice(ar ? 'تم حفظ المهارة/الرخصة.' : 'Skill/licence added.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Save failed');
    }
  };

  return (
    <div className="space-y-4">
      {isHr && (
        <form onSubmit={submit} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <select required value={form.empId} onChange={(e) => setForm({ ...form, empId: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
            <option value="">{ar ? 'اختر الموظف...' : 'Select employee...'}</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{ar ? (e.nameAr || e.nameEn) : e.nameEn}</option>)}
          </select>
          <input required value={form.trade} onChange={(e) => setForm({ ...form, trade: e.target.value })} placeholder={ar ? 'المهنة' : 'Trade'} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <input required value={form.certificateName} onChange={(e) => setForm({ ...form, certificateName: e.target.value })} placeholder={ar ? 'الشهادة / الرخصة' : 'Certificate'} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <select value={form.restrictedDuty} onChange={(e) => setForm({ ...form, restrictedDuty: e.target.value as '' | 'MINOR' | 'PREGNANCY' | 'MEDICAL' })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
            <option value="">{ar ? 'بدون قيود' : 'No restriction'}</option>
            <option value="MINOR">{ar ? 'قاصر' : 'Minor'}</option>
            <option value="PREGNANCY">{ar ? 'حمل' : 'Pregnancy'}</option>
            <option value="MEDICAL">{ar ? 'قيد طبي' : 'Medical'}</option>
          </select>
          <button type="submit" className="min-h-[38px] bg-[#0F766E] text-white rounded-lg font-medium">{ar ? 'إضافة' : 'Add'}</button>
        </form>
      )}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        {items.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">{ar ? 'لا توجد مهارات أو رخص مسجلة.' : 'No skills or licences recorded yet.'}</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2.5 text-start">{ar ? 'الموظف' : 'Employee'}</th>
                <th className="px-4 py-2.5 text-start">{ar ? 'المهنة' : 'Trade'}</th>
                <th className="px-4 py-2.5 text-start">{ar ? 'الشهادة' : 'Certificate'}</th>
                <th className="px-4 py-2.5 text-start">{ar ? 'الانتهاء' : 'Expiry'}</th>
                <th className="px-4 py-2.5 text-start">{ar ? 'القيود' : 'Restriction'}</th>
                <th className="px-4 py-2.5 text-end"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2.5 font-medium">{ar ? (s.empNameAr || s.empNameEn) : s.empNameEn}</td>
                  <td className="px-4 py-2.5">{s.trade}</td>
                  <td className="px-4 py-2.5">{s.certificateName}</td>
                  <td className="px-4 py-2.5 tabular-nums">{s.expiryDate || '—'}</td>
                  <td className="px-4 py-2.5">{s.restrictedDuty ? <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 font-medium">{s.restrictedDuty}</span> : '—'}</td>
                  <td className="px-4 py-2.5 text-end">{isHr && <button type="button" onClick={async () => { await apiFetch(`/api/shifts/skills/${s.id}`, { method: 'DELETE' }); await load(); }} className="p-1 text-slate-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// =========================================================================
// 4. SWAPS (/shifts/swaps)
// =========================================================================
export function ShiftSwapsPage({ lang, isHr, isManager, myEmpId, sites, employees, onError, onNotice }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [swaps, setSwaps] = useState<ShiftSwap[]>([]);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [form, setForm] = useState({ kind: 'SWAP' as 'SWAP' | 'GIVE_AWAY' | 'CHANGE', requesterEmpId: myEmpId, targetEmpId: '', requesterDate: new Date().toISOString().slice(0, 10), requesterTemplateId: '', siteId: sites[0]?.id || '', reason: '' });

  const load = useCallback(async () => {
    try {
      const [sRes, tRes] = await Promise.all([
        apiFetch<{ items: ShiftSwap[] }>('/api/shifts/swaps'),
        apiFetch<{ items: ShiftTemplate[] }>('/api/shifts/templates'),
      ]);
      setSwaps(sRes.items || []);
      setTemplates(tRes.items || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load swaps');
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/shifts/swaps', { method: 'POST', body: JSON.stringify(form) });
      onNotice(ar ? 'تم إرسال طلب التبديل.' : 'Swap request submitted.');
      setForm({ ...form, reason: '' });
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Swap failed');
    }
  };

  const decide = async (id: string, action: string) => {
    const note = action === 'REJECT' ? 'Rejected by reviewer' : '';
    try {
      await apiFetch(`/api/shifts/swaps/${id}/decide`, { method: 'POST', body: JSON.stringify({ action, note }) });
      onNotice(ar ? 'تم تحديث حالة الطلب.' : 'Swap status updated.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
        <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as 'SWAP' | 'GIVE_AWAY' | 'CHANGE' })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
          <option value="SWAP">{ar ? 'تبديل' : 'Swap'}</option>
          <option value="GIVE_AWAY">{ar ? 'تنازل عن وردية' : 'Give Away'}</option>
          <option value="CHANGE">{ar ? 'تغيير موعد' : 'Change'}</option>
        </select>
        <input type="date" value={form.requesterDate} onChange={(e) => setForm({ ...form, requesterDate: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
        <select value={form.targetEmpId} onChange={(e) => setForm({ ...form, targetEmpId: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
          <option value="">{ar ? 'الزميل البديل...' : 'Colleague...'}</option>
          {employees.map((e) => <option key={e.id} value={e.id}>{ar ? (e.nameAr || e.nameEn) : e.nameEn}</option>)}
        </select>
        <select value={form.requesterTemplateId} onChange={(e) => setForm({ ...form, requesterTemplateId: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
          <option value="">{ar ? 'الوردية...' : 'Shift...'}</option>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
        </select>
        <input required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder={ar ? 'السبب' : 'Reason'} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
        <button type="submit" className="min-h-[38px] bg-[#0F766E] text-white rounded-lg font-medium">{ar ? 'إرسال الطلب' : 'Submit Swap'}</button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
        {swaps.length === 0 ? (
          <div className="p-8 text-center text-slate-500">{ar ? 'لا توجد طلبات تبديل.' : 'No swap requests yet.'}</div>
        ) : swaps.map((s) => (
          <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="font-semibold text-slate-900">{s.kind} · {s.requesterNameEn} {s.targetNameEn ? `⇄ ${s.targetNameEn}` : ''} ({s.requesterDate})</div>
              <div className="text-slate-600">{s.reason}</div>
              {s.validationWarnings?.length > 0 && (
                <div className="text-amber-700 text-[11px]">{s.validationWarnings.join(' · ')}</div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">{s.status}</span>
              {s.status === 'REQUESTED' && (
                <button type="button" onClick={() => decide(s.id, 'PEER_ACCEPT')} className="px-2.5 py-1.5 bg-indigo-600 text-white rounded-lg">{ar ? 'قبول الزميل' : 'Peer Accept'}</button>
              )}
              {(isManager || isHr) && s.status === 'PEER_ACCEPTED' && (
                <button type="button" onClick={() => decide(s.id, 'MANAGER_APPROVE')} className="px-2.5 py-1.5 bg-[#0F766E] text-white rounded-lg">{ar ? 'موافقة المدير' : 'Manager Approve'}</button>
              )}
              {isHr && s.status === 'MANAGER_APPROVED' && (
                <button type="button" onClick={() => decide(s.id, 'HR_APPROVE')} className="px-2.5 py-1.5 bg-emerald-700 text-white rounded-lg">{ar ? 'موافقة HR' : 'HR Approve'}</button>
              )}
              {(isManager || isHr) && !['APPLIED', 'REJECTED', 'EXPIRED'].includes(s.status) && (
                <button type="button" onClick={() => decide(s.id, 'REJECT')} className="px-2.5 py-1.5 border border-red-200 text-red-700 rounded-lg">{ar ? 'رفض' : 'Reject'}</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// =========================================================================
// 5. OPEN SHIFTS & STANDBY (/shifts/open)
// =========================================================================
export function ShiftOpenPage({ lang, isHr, isManager, myEmpId, sites, onError, onNotice }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [items, setItems] = useState<ShiftOpenShift[]>([]);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [form, setForm] = useState({ siteId: sites[0]?.id || '', date: new Date().toISOString().slice(0, 10), templateId: '', trade: '', slots: 1, isEmergencyCallout: false });

  const load = useCallback(async () => {
    try {
      const [oRes, tRes] = await Promise.all([
        apiFetch<{ items: ShiftOpenShift[] }>('/api/shifts/open'),
        apiFetch<{ items: ShiftTemplate[] }>('/api/shifts/templates'),
      ]);
      setItems(oRes.items || []);
      setTemplates(tRes.items || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load open shifts');
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/shifts/open', { method: 'POST', body: JSON.stringify({ ...form, slots: Number(form.slots) }) });
      onNotice(ar ? 'تم نشر الوردية المفتوحة.' : 'Open shift posted.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Post failed');
    }
  };

  return (
    <div className="space-y-4">
      {(isHr || isManager) && (
        <form onSubmit={submit} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <select value={form.siteId} onChange={(e) => setForm({ ...form, siteId: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
            {sites.map((s) => <option key={s.id} value={s.id}>{ar ? s.nameAr : s.nameEn}</option>)}
          </select>
          <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <select value={form.templateId} onChange={(e) => setForm({ ...form, templateId: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
            <option value="">{ar ? 'القالب...' : 'Template...'}</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
          </select>
          <input value={form.trade} onChange={(e) => setForm({ ...form, trade: e.target.value })} placeholder={ar ? 'المهنة' : 'Trade'} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <label className="inline-flex items-center gap-1.5 px-2"><input type="checkbox" checked={form.isEmergencyCallout} onChange={(e) => setForm({ ...form, isEmergencyCallout: e.target.checked })} /><span>{ar ? 'استدعاء طارئ' : 'Emergency'}</span></label>
          <button type="submit" className="min-h-[38px] bg-[#0F766E] text-white rounded-lg font-medium">{ar ? 'نشر وردية' : 'Post Shift'}</button>
        </form>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        {items.length === 0 ? (
          <div className="col-span-full bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500">{ar ? 'لا توجد ورديات مفتوحة حالياً.' : 'No open shifts posted.'}</div>
        ) : items.map((o) => (
          <div key={o.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-sm font-semibold text-slate-900">{o.date} · {o.trade || 'General'}</div>
                <div className="text-slate-500">{o.filledEmpIds?.length || 0} / {o.slots} {ar ? 'مغطى' : 'filled'}</div>
              </div>
              <span className={`px-2 py-0.5 rounded font-medium ${o.isEmergencyCallout ? 'bg-red-50 text-red-700' : o.status === 'OPEN' ? 'bg-teal-50 text-[#0F766E]' : 'bg-slate-100 text-slate-600'}`}>
                {o.isEmergencyCallout ? 'EMERGENCY' : o.status}
              </span>
            </div>
            {o.status === 'OPEN' && myEmpId && (
              <button
                type="button"
                onClick={async () => { await apiFetch(`/api/shifts/open/${o.id}/claim`, { method: 'POST', body: JSON.stringify({ empId: myEmpId }) }); onNotice(ar ? 'تم تقديم طلب التغطية.' : 'Claim submitted.'); await load(); }}
                className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 border border-[#0F766E] text-[#0F766E] rounded-lg font-medium hover:bg-teal-50"
              >
                <UserCheck className="w-4 h-4" /> {ar ? 'طلب استلام الوردية' : 'Claim Shift'}
              </button>
            )}
            {(isHr || isManager) && (o.claims || []).filter((c) => c.status === 'PENDING').map((c) => (
              <div key={c.empId} className="flex items-center justify-between bg-slate-50 rounded-lg px-3 py-2">
                <span>{c.empNameEn}</span>
                <div className="flex gap-1.5">
                  <button type="button" onClick={async () => { await apiFetch(`/api/shifts/open/${o.id}/decide`, { method: 'POST', body: JSON.stringify({ empId: c.empId, approve: true }) }); await load(); }} className="px-2 py-1 bg-[#0F766E] text-white rounded">{ar ? 'قبول' : 'Approve'}</button>
                  <button type="button" onClick={async () => { await apiFetch(`/api/shifts/open/${o.id}/decide`, { method: 'POST', body: JSON.stringify({ empId: c.empId, approve: false }) }); await load(); }} className="px-2 py-1 border border-slate-300 rounded">{ar ? 'رفض' : 'Decline'}</button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
