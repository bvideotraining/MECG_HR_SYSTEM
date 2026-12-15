import { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Play,
  CheckCircle2,
  AlertTriangle,
  Users,
  Calendar,
  Clock,
  Sparkles,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';
import type {
  AttendanceSite,
  Employee,
  ShiftAssignment,
  ShiftCrew,
  ShiftPattern,
  ShiftTemplate,
  ShiftTemplateCategory,
} from '../../types.ts';

export interface ShiftsCommonProps {
  lang: Lang;
  isHr: boolean;
  isManager: boolean;
  myEmpId: string;
  sites: AttendanceSite[];
  employees: Employee[];
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
  onNavigate?: (tab: string) => void;
}

const CAT_LABELS: Record<ShiftTemplateCategory, { en: string; ar: string }> = {
  DAY: { en: 'Day', ar: 'نهاري' },
  NIGHT: { en: 'Night', ar: 'ليلي' },
  SPLIT: { en: 'Split', ar: 'مقسم' },
  FLEXIBLE: { en: 'Flexible', ar: 'مرن' },
  CONT_12H: { en: '12h Continuous', ar: '12 ساعة مستمر' },
  CONT_24H: { en: '24h Continuous', ar: '24 ساعة مستمر' },
};

// =========================================================================
// 1. DASHBOARD (/shifts)
// =========================================================================
export function ShiftsDashboardPage({ lang, isHr, onError, onNotice, onNavigate }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [data, setData] = useState<{
    today: string;
    kpis: Record<string, number>;
    coverage7Days: Array<{ date: string; assigned: number; required: number; open: number }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<typeof data>('/api/shifts/dashboard');
      setData(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const seedDefaults = async () => {
    setSeeding(true);
    try {
      await apiFetch('/api/shifts/seed', { method: 'POST' });
      onNotice(ar ? 'تم تحميل القوالب والأنماط والقواعد الافتراضية.' : 'Starter templates, patterns, rules, and seasons seeded.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Seed failed');
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="bg-white border border-slate-200 rounded-xl p-4 h-24 animate-pulse" />
        ))}
      </div>
    );
  }

  const k = data?.kpis || {};
  const cards = [
    { label: ar ? 'المكلفون اليوم' : 'Assigned Today', value: k.assignedToday ?? 0, icon: Calendar, color: 'text-[#0F766E]' },
    { label: ar ? 'موجودون بالموقع الآن' : 'On Site Now', value: k.onSiteNow ?? 0, icon: CheckCircle2, color: 'text-emerald-700' },
    { label: ar ? 'شواغر غير مغطاة' : 'Unfilled Slots', value: k.unfilledSlots ?? 0, icon: AlertTriangle, color: (k.unfilledSlots ?? 0) > 0 ? 'text-amber-700' : 'text-slate-700' },
    { label: ar ? 'تبديلات معلقة' : 'Pending Swaps', value: k.pendingSwaps ?? 0, icon: Clock, color: 'text-indigo-700' },
    { label: ar ? 'جداول بانتظار النشر' : 'Awaiting Publish', value: k.rostersAwaitingPublish ?? 0, icon: Users, color: 'text-slate-800' },
    { label: ar ? 'ورديات مفتوحة' : 'Open Shifts', value: k.openShiftsCount ?? 0, icon: Sparkles, color: 'text-[#0F766E]' },
    { label: ar ? 'رخص قريبة الانتهاء' : 'Expiring Licences', value: k.expiringLicences ?? 0, icon: AlertTriangle, color: (k.expiringLicences ?? 0) > 0 ? 'text-red-700' : 'text-slate-700' },
    { label: ar ? 'التغطية الأسبوعية' : 'Week Assigned / Req', value: `${k.assignedWeek ?? 0} / ${k.requiredWeek ?? 0}`, icon: Calendar, color: 'text-slate-900' },
  ];

  return (
    <div className="space-y-4">
      {isHr && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
          <span>
            {ar
              ? 'القواعد والقوالب الأولية هي قيم مبدئية — يجب على الموارد البشرية مراجعتها وفق قانون العمل.'
              : 'Starter templates, patterns, and compliance rules are placeholders — HR must verify them against labor law and policy.'}
          </span>
          <button
            type="button"
            disabled={seeding}
            onClick={seedDefaults}
            className="min-h-[36px] px-3 rounded-lg bg-[#0F766E] text-white font-medium hover:bg-[#115E59] disabled:opacity-50"
          >
            {seeding ? (ar ? 'جاري التحميل...' : 'Seeding...') : (ar ? 'تحميل البيانات الأولية' : 'Seed Starter Data')}
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{c.label}</span>
                <Icon className="w-4 h-4 text-slate-400" />
              </div>
              <div className={`text-2xl font-bold tabular-nums ${c.color}`}>{c.value}</div>
            </div>
          );
        })}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            {ar ? 'تغطية الأيام السبعة القادمة' : 'Next 7 Days Coverage'}
          </h3>
          {onNavigate && (
            <button type="button" onClick={() => onNavigate('roster')} className="text-xs font-medium text-[#0F766E] hover:underline">
              {ar ? 'فتح جدول الورديات' : 'Open Roster Builder'}
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <div className="grid grid-cols-7 gap-2 min-w-[600px]">
            {(data?.coverage7Days || []).map((d) => {
              const pct = d.required > 0 ? Math.min(100, Math.round((d.assigned / d.required) * 100)) : d.assigned > 0 ? 100 : 0;
              const hasGap = d.required > d.assigned;
              return (
                <div key={d.date} className={`rounded-lg border p-3 text-xs space-y-2 ${hasGap ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-slate-50/40'}`}>
                  <div className="font-semibold text-slate-800 tabular-nums">{d.date.slice(5)}</div>
                  <div className="text-[11px] text-slate-600 tabular-nums">
                    {d.assigned} / {d.required || '—'}
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div className={`h-full ${hasGap ? 'bg-amber-500' : 'bg-[#0F766E]'}`} style={{ width: `${pct}%` }} />
                  </div>
                  {d.open > 0 && (
                    <div className="text-[10px] font-medium text-indigo-700">
                      {ar ? `مفتوح: ${d.open}` : `Open: ${d.open}`}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 2. TEMPLATES (/shifts/templates)
// =========================================================================
export function ShiftTemplatesPage({ lang, isHr, onError, onNotice }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [items, setItems] = useState<ShiftTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    code: '',
    nameEn: '',
    nameAr: '',
    category: 'DAY' as ShiftTemplateCategory,
    startTime: '07:00',
    endTime: '15:30',
    crossesMidnight: false,
    breakMinutes: 30,
    graceMinutes: 10,
    paidHours: 8,
    nightPremium: false,
    restDayPremium: false,
    premiumMultiplier: 1.0,
    color: '#0F766E',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: ShiftTemplate[] }>('/api/shifts/templates');
      setItems(res.items || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load templates');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        await apiFetch(`/api/shifts/templates/${editingId}`, { method: 'PATCH', body: JSON.stringify(form) });
        onNotice(ar ? 'تم تحديث القالب.' : 'Template updated.');
      } else {
        await apiFetch('/api/shifts/templates', { method: 'POST', body: JSON.stringify({ ...form, active: true }) });
        onNotice(ar ? 'تمت إضافة القالب.' : 'Template created.');
      }
      setEditingId(null);
      setForm({ code: '', nameEn: '', nameAr: '', category: 'DAY', startTime: '07:00', endTime: '15:30', crossesMidnight: false, breakMinutes: 30, graceMinutes: 10, paidHours: 8, nightPremium: false, restDayPremium: false, premiumMultiplier: 1.0, color: '#0F766E' });
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const remove = async (id: string) => {
    try {
      await apiFetch(`/api/shifts/templates/${id}`, { method: 'DELETE' });
      onNotice(ar ? 'تم حذف القالب.' : 'Template deleted.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="space-y-4">
      {isHr && (
        <form onSubmit={submit} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? (ar ? 'تعديل قالب الوردية' : 'Edit Shift Template') : (ar ? 'إضافة قالب وردية' : 'Add Shift Template')}
            </h3>
            {editingId && (
              <button type="button" onClick={() => setEditingId(null)} className="text-xs text-slate-500 hover:underline flex items-center gap-1">
                <X className="w-3.5 h-3.5" /> {ar ? 'إلغاء' : 'Cancel'}
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder={ar ? 'الكود (DAY-8)' : 'Code (DAY-8)'} className="min-h-[40px] px-3 border border-slate-200 rounded-lg" />
            <input required value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} placeholder="Name (EN)" className="min-h-[40px] px-3 border border-slate-200 rounded-lg" />
            <input required value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} placeholder="الاسم (عربي)" className="min-h-[40px] px-3 border border-slate-200 rounded-lg" />
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ShiftTemplateCategory })} className="min-h-[40px] px-3 border border-slate-200 rounded-lg bg-white">
              {Object.entries(CAT_LABELS).map(([k, v]) => <option key={k} value={k}>{ar ? v.ar : v.en}</option>)}
            </select>
            <label className="flex flex-col gap-1"><span className="text-slate-500">{ar ? 'البداية' : 'Start'}</span><input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="min-h-[40px] px-3 border border-slate-200 rounded-lg" /></label>
            <label className="flex flex-col gap-1"><span className="text-slate-500">{ar ? 'النهاية' : 'End'}</span><input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className="min-h-[40px] px-3 border border-slate-200 rounded-lg" /></label>
            <label className="flex flex-col gap-1"><span className="text-slate-500">{ar ? 'ساعات مدفوعة' : 'Paid Hours'}</span><input type="number" step="0.5" value={form.paidHours} onChange={(e) => setForm({ ...form, paidHours: Number(e.target.value) })} className="min-h-[40px] px-3 border border-slate-200 rounded-lg" /></label>
            <label className="flex flex-col gap-1"><span className="text-slate-500">{ar ? 'الاستراحة (د) / السماح' : 'Break (m)'}</span><input type="number" value={form.breakMinutes} onChange={(e) => setForm({ ...form, breakMinutes: Number(e.target.value) })} className="min-h-[40px] px-3 border border-slate-200 rounded-lg" /></label>
            <label className="flex flex-col gap-1"><span className="text-slate-500">{ar ? 'فترة السماح (د)' : 'Grace (m)'}</span><input type="number" value={form.graceMinutes} onChange={(e) => setForm({ ...form, graceMinutes: Number(e.target.value) })} className="min-h-[40px] px-3 border border-slate-200 rounded-lg" /></label>
            <label className="flex flex-col gap-1"><span className="text-slate-500">{ar ? 'معامل الأجر' : 'Multiplier'}</span><input type="number" step="0.05" value={form.premiumMultiplier} onChange={(e) => setForm({ ...form, premiumMultiplier: Number(e.target.value) })} className="min-h-[40px] px-3 border border-slate-200 rounded-lg" /></label>
            <label className="flex flex-col gap-1"><span className="text-slate-500">{ar ? 'اللون' : 'Color'}</span><input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className="min-h-[40px] w-full p-1 border border-slate-200 rounded-lg" /></label>
            <div className="flex flex-wrap items-center gap-3 pt-4">
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={form.crossesMidnight} onChange={(e) => setForm({ ...form, crossesMidnight: e.target.checked })} /><span>{ar ? 'يعبر منتصف الليل' : 'Overnight'}</span></label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={form.nightPremium} onChange={(e) => setForm({ ...form, nightPremium: e.target.checked })} /><span>{ar ? 'بدل ليلي' : 'Night Prem.'}</span></label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={form.restDayPremium} onChange={(e) => setForm({ ...form, restDayPremium: e.target.checked })} /><span>{ar ? 'بدل راحة' : 'Rest Prem.'}</span></label>
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="min-h-[40px] inline-flex items-center gap-1.5 px-4 bg-[#0F766E] text-white text-xs font-medium rounded-lg hover:bg-[#115E59]">
              <Plus className="w-4 h-4" />
              <span>{editingId ? (ar ? 'حفظ التعديل' : 'Save Template') : (ar ? 'إضافة قالب' : 'Add Template')}</span>
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {loading ? (
          <div className="col-span-full p-8 text-center text-xs text-slate-500">{ar ? 'جاري التحميل...' : 'Loading...'}</div>
        ) : items.length === 0 ? (
          <div className="col-span-full bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            {ar ? 'لا توجد قوالب بعد. قم بتحميل البيانات الأولية من لوحة التحكم.' : 'No shift templates yet. Click Seed Starter Data on the Dashboard or add one above.'}
          </div>
        ) : items.map((t) => (
          <div key={t.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: t.color || '#0F766E' }} />
                <div className="truncate">
                  <div className="text-sm font-semibold text-slate-900 truncate">{ar ? t.nameAr : t.nameEn}</div>
                  <div className="text-[11px] text-slate-500 font-mono">{t.code} · {ar ? CAT_LABELS[t.category]?.ar : CAT_LABELS[t.category]?.en}</div>
                </div>
              </div>
              {isHr && (
                <div className="flex items-center gap-1 shrink-0">
                  <button type="button" onClick={() => { setEditingId(t.id); setForm({ code: t.code, nameEn: t.nameEn, nameAr: t.nameAr, category: t.category, startTime: t.startTime, endTime: t.endTime, crossesMidnight: Boolean(t.crossesMidnight), breakMinutes: t.breakMinutes, graceMinutes: t.graceMinutes, paidHours: t.paidHours, nightPremium: Boolean(t.nightPremium), restDayPremium: Boolean(t.restDayPremium), premiumMultiplier: t.premiumMultiplier || 1, color: t.color || '#0F766E' }); }} className="p-1.5 text-slate-500 hover:text-[#0F766E] hover:bg-teal-50 rounded"><Pencil className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => remove(t.id)} className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              )}
            </div>
            <div className="text-xs text-slate-700 tabular-nums">
              {t.startTime} – {t.endTime}{t.crossesMidnight ? ' (+1d)' : ''} · {t.paidHours}h {ar ? 'مدفوعة' : 'paid'} · {t.breakMinutes}m {ar ? 'استراحة' : 'break'}
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {t.nightPremium && <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium">{ar ? 'بدل ليلي' : 'Night Prem.'}</span>}
              {t.restDayPremium && <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 font-medium">{ar ? 'بدل راحة' : 'Rest Prem.'}</span>}
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 tabular-nums">×{t.premiumMultiplier || 1}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// =========================================================================
// 3. PATTERNS (/shifts/patterns)
// =========================================================================
export function ShiftPatternsPage({ lang, isHr, sites, employees, onError, onNotice }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [patterns, setPatterns] = useState<ShiftPattern[]>([]);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [crews, setCrews] = useState<ShiftCrew[]>([]);
  const [genForm, setGenForm] = useState({
    patternId: '',
    crewId: '',
    siteId: sites[0]?.id || '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 13 * 86_400_000).toISOString().slice(0, 10),
  });
  const [newPat, setNewPat] = useState({ code: '', nameEn: '', nameAr: '', cycleDays: 7, anchorDate: '2026-01-04', defaultTemplateId: '' });

  const load = useCallback(async () => {
    try {
      const [pRes, tRes, cRes] = await Promise.all([
        apiFetch<{ items: ShiftPattern[] }>('/api/shifts/patterns'),
        apiFetch<{ items: ShiftTemplate[] }>('/api/shifts/templates'),
        apiFetch<{ items: ShiftCrew[] }>('/api/shifts/crews'),
      ]);
      setPatterns(pRes.items || []);
      setTemplates(tRes.items || []);
      setCrews(cRes.items || []);
      if (!genForm.patternId && pRes.items?.[0]?.id) setGenForm((g) => ({ ...g, patternId: pRes.items[0].id }));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load patterns');
    }
  }, [onError, genForm.patternId]);

  useEffect(() => { void load(); }, [load]);

  const addPattern = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const days = Array.from({ length: Math.max(1, Number(newPat.cycleDays)) }, (_, i) => ({
        dayIndex: i,
        kind: i < Number(newPat.cycleDays) - 1 ? 'SHIFT' : 'OFF',
        templateId: i < Number(newPat.cycleDays) - 1 ? (newPat.defaultTemplateId || templates[0]?.id || '') : undefined,
      }));
      await apiFetch('/api/shifts/patterns', {
        method: 'POST',
        body: JSON.stringify({ code: newPat.code, nameEn: newPat.nameEn, nameAr: newPat.nameAr, cycleDays: Number(newPat.cycleDays), anchorDate: newPat.anchorDate, days, active: true }),
      });
      setNewPat({ code: '', nameEn: '', nameAr: '', cycleDays: 7, anchorDate: '2026-01-04', defaultTemplateId: '' });
      onNotice(ar ? 'تم إنشاء النمط.' : 'Pattern created.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create pattern');
    }
  };

  const generate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genForm.patternId) return;
    try {
      const res = await apiFetch<{ created: number }>(`/api/shifts/patterns/${genForm.patternId}/generate`, {
        method: 'POST',
        body: JSON.stringify({
          startDate: genForm.startDate,
          endDate: genForm.endDate,
          siteId: genForm.siteId,
          crewId: genForm.crewId || undefined,
          empIds: genForm.crewId ? undefined : employees.slice(0, 10).map((x) => x.id),
        }),
      });
      onNotice(ar ? `تم توليد ${res.created} تكليف وردية.` : `Generated ${res.created} shift assignment(s).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Generation failed');
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={generate} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">{ar ? 'توليد الورديات من نمط مناوبة' : 'Generate Assignments from Pattern'}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <select value={genForm.patternId} onChange={(e) => setGenForm({ ...genForm, patternId: e.target.value })} className="min-h-[40px] px-3 border border-slate-200 rounded-lg bg-white">
            <option value="">{ar ? 'اختر النمط...' : 'Select pattern...'}</option>
            {patterns.map((p) => <option key={p.id} value={p.id}>{ar ? p.nameAr : p.nameEn}</option>)}
          </select>
          <select value={genForm.crewId} onChange={(e) => setGenForm({ ...genForm, crewId: e.target.value })} className="min-h-[40px] px-3 border border-slate-200 rounded-lg bg-white">
            <option value="">{ar ? 'كل الموظفين النشطين (عينة)' : 'All active (sample)'}</option>
            {crews.map((c) => <option key={c.id} value={c.id}>{ar ? c.nameAr : c.nameEn} ({c.memberEmpIds?.length || 0})</option>)}
          </select>
          <select value={genForm.siteId} onChange={(e) => setGenForm({ ...genForm, siteId: e.target.value })} className="min-h-[40px] px-3 border border-slate-200 rounded-lg bg-white">
            {sites.map((s) => <option key={s.id} value={s.id}>{ar ? s.nameAr : s.nameEn}</option>)}
          </select>
          <input type="date" value={genForm.startDate} onChange={(e) => setGenForm({ ...genForm, startDate: e.target.value })} className="min-h-[40px] px-3 border border-slate-200 rounded-lg" />
          <input type="date" value={genForm.endDate} onChange={(e) => setGenForm({ ...genForm, endDate: e.target.value })} className="min-h-[40px] px-3 border border-slate-200 rounded-lg" />
        </div>
        <div className="flex justify-end">
          <button type="submit" className="min-h-[40px] inline-flex items-center gap-1.5 px-4 bg-[#0F766E] text-white text-xs font-medium rounded-lg">
            <Play className="w-3.5 h-3.5" /> {ar ? 'توليد التكليفات' : 'Generate Assignments'}
          </button>
        </div>
      </form>

      {isHr && (
        <form onSubmit={addPattern} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <input required value={newPat.code} onChange={(e) => setNewPat({ ...newPat, code: e.target.value })} placeholder="Code" className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <input required value={newPat.nameEn} onChange={(e) => setNewPat({ ...newPat, nameEn: e.target.value })} placeholder="Name (EN)" className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <input required value={newPat.nameAr} onChange={(e) => setNewPat({ ...newPat, nameAr: e.target.value })} placeholder="الاسم (عربي)" className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <input type="number" min={2} max={56} value={newPat.cycleDays} onChange={(e) => setNewPat({ ...newPat, cycleDays: Number(e.target.value) })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
          <select value={newPat.defaultTemplateId} onChange={(e) => setNewPat({ ...newPat, defaultTemplateId: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
            <option value="">{ar ? 'القالب الافتراضي' : 'Template...'}</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
          </select>
          <button type="submit" className="min-h-[38px] bg-slate-900 text-white rounded-lg font-medium">{ar ? 'إضافة نمط' : 'Add Pattern'}</button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {patterns.map((p) => (
          <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold text-slate-900">{ar ? p.nameAr : p.nameEn}</div>
                <div className="text-[11px] text-slate-500 font-mono">{p.code} · {p.cycleDays}d cycle · anchor {p.anchorDate}</div>
              </div>
              {isHr && (
                <button type="button" onClick={async () => { await apiFetch(`/api/shifts/patterns/${p.id}`, { method: 'DELETE' }); await load(); }} className="p-1.5 text-slate-400 hover:text-red-600 rounded"><Trash2 className="w-3.5 h-3.5" /></button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {(p.days || []).map((d) => (
                <span key={d.dayIndex} className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${d.kind === 'OFF' ? 'bg-slate-100 text-slate-500' : d.kind === 'TRAVEL' ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-teal-50 text-[#0F766E] border border-teal-200'}`}>
                  D{d.dayIndex + 1}:{d.kind === 'SHIFT' ? 'S' : d.kind === 'TRAVEL' ? 'T' : 'OFF'}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// =========================================================================
// 4. CREWS (/shifts/crews)
// =========================================================================
export function ShiftCrewsPage({ lang, isHr, sites, employees, onError, onNotice }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [crews, setCrews] = useState<ShiftCrew[]>([]);
  const [patterns, setPatterns] = useState<ShiftPattern[]>([]);
  const [form, setForm] = useState({ code: '', nameEn: '', nameAr: '', homeSiteId: sites[0]?.id || '', foremanEmpId: '', patternId: '', memberEmpIds: [] as string[] });

  const load = useCallback(async () => {
    try {
      const [cRes, pRes] = await Promise.all([
        apiFetch<{ items: ShiftCrew[] }>('/api/shifts/crews'),
        apiFetch<{ items: ShiftPattern[] }>('/api/shifts/patterns'),
      ]);
      setCrews(cRes.items || []);
      setPatterns(pRes.items || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load crews');
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/shifts/crews', { method: 'POST', body: JSON.stringify({ ...form, active: true }) });
      setForm({ code: '', nameEn: '', nameAr: '', homeSiteId: sites[0]?.id || '', foremanEmpId: '', patternId: '', memberEmpIds: [] });
      onNotice(ar ? 'تم حفظ الفرقة.' : 'Crew created.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save crew');
    }
  };

  return (
    <div className="space-y-4">
      {isHr && (
        <form onSubmit={submit} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-slate-900">{ar ? 'إضافة فرقة عمل جديدة' : 'Add Work Crew'}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Code (CRW-A)" className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
            <input required value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} placeholder="Crew Name (EN)" className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
            <input required value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} placeholder="اسم الفرقة (عربي)" className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
            <select value={form.homeSiteId} onChange={(e) => setForm({ ...form, homeSiteId: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
              {sites.map((s) => <option key={s.id} value={s.id}>{ar ? s.nameAr : s.nameEn}</option>)}
            </select>
            <select value={form.foremanEmpId} onChange={(e) => setForm({ ...form, foremanEmpId: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
              <option value="">{ar ? 'اختر المشرف...' : 'Select foreman...'}</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{ar ? (e.nameAr || e.nameEn) : e.nameEn}</option>)}
            </select>
            <select value={form.patternId} onChange={(e) => setForm({ ...form, patternId: e.target.value })} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
              <option value="">{ar ? 'نمط المناوبة (اختياري)' : 'Pattern (optional)'}</option>
              {patterns.map((p) => <option key={p.id} value={p.id}>{ar ? p.nameAr : p.nameEn}</option>)}
            </select>
          </div>
          <div className="border border-slate-200 rounded-lg p-2.5 max-h-36 overflow-y-auto flex flex-wrap gap-2">
            {employees.map((emp) => {
              const checked = form.memberEmpIds.includes(emp.id);
              return (
                <label key={emp.id} className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border cursor-pointer ${checked ? 'border-[#0F766E] bg-teal-50 text-[#0F766E]' : 'border-slate-200'}`}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => setForm((f) => ({ ...f, memberEmpIds: checked ? f.memberEmpIds.filter((x) => x !== emp.id) : [...f.memberEmpIds, emp.id] }))}
                  />
                  <span>{ar ? (emp.nameAr || emp.nameEn) : emp.nameEn}</span>
                </label>
              );
            })}
          </div>
          <div className="flex justify-end">
            <button type="submit" className="min-h-[38px] px-4 bg-[#0F766E] text-white font-medium rounded-lg">{ar ? 'إنشاء الفرقة' : 'Create Crew'}</button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {crews.length === 0 ? (
          <div className="col-span-full bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            {ar ? 'لا توجد فرق عمل بعد.' : 'No crews created yet.'}
          </div>
        ) : crews.map((c) => {
          const site = sites.find((s) => s.id === c.homeSiteId);
          const pat = patterns.find((p) => p.id === c.patternId);
          return (
            <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{ar ? c.nameAr : c.nameEn}</div>
                  <div className="text-slate-500 font-mono">{c.code} · {site ? (ar ? site.nameAr : site.nameEn) : '—'}</div>
                </div>
                {isHr && (
                  <button type="button" onClick={async () => { await apiFetch(`/api/shifts/crews/${c.id}`, { method: 'DELETE' }); await load(); }} className="p-1.5 text-slate-400 hover:text-red-600 rounded"><Trash2 className="w-3.5 h-3.5" /></button>
                )}
              </div>
              <div className="text-slate-600">
                {ar ? 'الأعضاء' : 'Members'}: <span className="font-semibold">{c.memberEmpIds?.length || 0}</span> · {ar ? 'النمط' : 'Pattern'}: {pat ? (ar ? pat.nameAr : pat.nameEn) : '—'}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// =========================================================================
// 5. MY ROSTER (/shifts/my — mobile first)
// =========================================================================
export function MyRosterPage({ lang, myEmpId, sites, onError, onNotice }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [items, setItems] = useState<ShiftAssignment[]>([]);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const end = new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10);
      const [aRes, tRes] = await Promise.all([
        apiFetch<{ items: ShiftAssignment[] }>(`/api/shifts/assignments?startDate=${today}&endDate=${end}${myEmpId ? `&empId=${encodeURIComponent(myEmpId)}` : ''}`),
        apiFetch<{ items: ShiftTemplate[] }>('/api/shifts/templates'),
      ]);
      setItems(aRes.items || []);
      setTemplates(tRes.items || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load roster');
    } finally {
      setLoading(false);
    }
  }, [myEmpId, onError]);

  useEffect(() => { void load(); }, [load]);

  const acknowledge = async (id: string) => {
    try {
      await apiFetch(`/api/shifts/assignments/${id}/ack`, { method: 'POST' });
      onNotice(ar ? 'تم تأكيد استلام الوردية.' : 'Shift acknowledged.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to acknowledge');
    }
  };

  return (
    <div className="space-y-3 max-w-2xl">
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="text-sm font-semibold text-slate-900">{ar ? 'جدولي القادم (21 يوم)' : 'My Upcoming Shifts (21 Days)'}</h3>
      </div>
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">{ar ? 'جاري التحميل...' : 'Loading...'}</div>
      ) : items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">{ar ? 'لا توجد ورديات مجدولة قادمة.' : 'No upcoming shifts assigned yet.'}</div>
      ) : items.map((a) => {
        const tpl = templates.find((t) => t.id === a.templateId);
        const site = sites.find((s) => s.id === a.siteId);
        return (
          <div key={a.id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900 tabular-nums">{a.date}</div>
              <div className="text-xs text-slate-600">
                {a.kind === 'OFF' ? (ar ? 'يوم راحة' : 'Day Off') : a.kind === 'TRAVEL' ? (ar ? 'يوم سفر' : 'Travel Day') : tpl ? `${ar ? tpl.nameAr : tpl.nameEn} (${tpl.startTime}–${tpl.endTime})` : a.templateId}
              </div>
              {site && <div className="text-[11px] text-slate-500">{ar ? site.nameAr : site.nameEn}</div>}
            </div>
            <div className="flex items-center gap-2">
              <span className={`px-2 py-1 rounded text-[11px] font-medium ${a.status === 'ACKNOWLEDGED' ? 'bg-emerald-50 text-emerald-700' : a.status === 'WEATHER_STOP' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-700'}`}>
                {a.status}
              </span>
              {a.kind === 'SHIFT' && a.status === 'SCHEDULED' && (
                <button type="button" onClick={() => acknowledge(a.id)} className="min-h-[44px] px-4 rounded-lg bg-[#0F766E] text-white text-xs font-medium">
                  {ar ? 'تأكيد' : 'Acknowledge'}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
