import { useCallback, useEffect, useState } from 'react';
import { Download, Play, Plus, Trash2, ShieldAlert, Sun } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';
import type { ShiftRule, ShiftSeason, ShiftSettings } from '../../types.ts';
import type { ShiftsCommonProps } from './ShiftsCorePages.tsx';

// =========================================================================
// 1. COMPLIANCE RULES (/shifts/rules)
// =========================================================================
export function ShiftRulesPage({ lang, isHr, onError, onNotice }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [rules, setRules] = useState<ShiftRule[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: ShiftRule[] }>('/api/shifts/rules');
      setRules(res.items || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load rules');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const updateRule = async (r: ShiftRule, patch: Partial<ShiftRule>) => {
    try {
      await apiFetch(`/api/shifts/rules/${r.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      onNotice(ar ? 'تم تحديث القاعدة.' : 'Rule updated.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-center gap-2">
        <ShieldAlert className="w-4 h-4 shrink-0" />
        <span>
          {ar
            ? 'القيم الافتراضية استرشادية — يجب على الموارد البشرية مطابقتها مع قانون العمل.'
            : 'Starter compliance thresholds are placeholders — HR must verify them against applicable labor law and company policy.'}
        </span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">{ar ? 'جاري التحميل...' : 'Loading...'}</div>
        ) : rules.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">{ar ? 'لا توجد قواعد بعد.' : 'No rules seeded yet.'}</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3 text-start">{ar ? 'القاعدة' : 'Rule'}</th>
                <th className="px-4 py-3 text-start">{ar ? 'الحد' : 'Threshold'}</th>
                <th className="px-4 py-3 text-start">{ar ? 'الإجراء' : 'Severity'}</th>
                <th className="px-4 py-3 text-start">{ar ? 'الحالة' : 'Active'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{ar ? r.nameAr : r.nameEn}</div>
                    <div className="text-[11px] text-slate-500">{r.note}</div>
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      disabled={!isHr}
                      defaultValue={r.threshold}
                      onBlur={(e) => updateRule(r, { threshold: Number(e.target.value) })}
                      className="w-20 px-2 py-1 border border-slate-200 rounded text-xs"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <select
                      disabled={!isHr}
                      value={r.severity}
                      onChange={(e) => updateRule(r, { severity: e.target.value as 'WARN' | 'BLOCK' })}
                      className="px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                    >
                      <option value="WARN">{ar ? 'تحذير' : 'WARN'}</option>
                      <option value="BLOCK">{ar ? 'منع' : 'BLOCK'}</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <input type="checkbox" disabled={!isHr} checked={r.active} onChange={(e) => updateRule(r, { active: e.target.checked })} />
                  </td>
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
// 2. FORECAST & FAIRNESS (/shifts/forecast)
// =========================================================================
export function ShiftForecastPage({ lang, sites, onError }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10));
  const [siteId, setSiteId] = useState('');
  const [whatIfRate, setWhatIfRate] = useState('');
  const [result, setResult] = useState<{
    hourlyRate: number;
    summary: { shifts: number; totalHours: number; overtimeHours: number; nightHours: number; restDayHours: number; estimatedCost: number };
    fairness: Array<{ empId: string; name: string; hours: number; night: number; weekend: number; overtimeHours: number; cost: number }>;
  } | null>(null);

  const run = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ startDate, endDate });
      if (siteId) qs.set('siteId', siteId);
      if (whatIfRate) qs.set('whatIfRate', whatIfRate);
      const res = await apiFetch<typeof result>(`/api/shifts/forecast?${qs.toString()}`);
      setResult(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Forecast failed');
    }
  }, [startDate, endDate, siteId, whatIfRate, onError]);

  useEffect(() => { void run(); }, [run]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
        <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
        <select value={siteId} onChange={(e) => setSiteId(e.target.value)} className="min-h-[38px] px-3 border border-slate-200 rounded-lg bg-white">
          <option value="">{ar ? 'كل المواقع' : 'All sites'}</option>
          {sites.map((s) => <option key={s.id} value={s.id}>{ar ? s.nameAr : s.nameEn}</option>)}
        </select>
        <input type="number" value={whatIfRate} onChange={(e) => setWhatIfRate(e.target.value)} placeholder={ar ? 'سعر ساعة تجريبي (What-if)' : 'What-if hourly rate'} className="min-h-[38px] px-3 border border-slate-200 rounded-lg" />
        <button type="button" onClick={() => void run()} className="min-h-[38px] bg-[#0F766E] text-white rounded-lg font-medium">{ar ? 'حساب التوقعات' : 'Calculate'}</button>
      </div>

      {result && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">{ar ? 'إجمالي الساعات' : 'Total Hours'}</div><div className="text-xl font-bold tabular-nums">{result.summary.totalHours}h</div></div>
            <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">{ar ? 'ساعات إضافية' : 'Overtime'}</div><div className="text-xl font-bold text-amber-700 tabular-nums">{result.summary.overtimeHours}h</div></div>
            <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">{ar ? 'ساعات ليلية' : 'Night Hours'}</div><div className="text-xl font-bold text-indigo-700 tabular-nums">{result.summary.nightHours}h</div></div>
            <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">{ar ? 'أيام الراحة' : 'Rest Day Hours'}</div><div className="text-xl font-bold tabular-nums">{result.summary.restDayHours}h</div></div>
            <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">{ar ? 'التكلفة التقديرية' : 'Estimated Cost'}</div><div className="text-xl font-bold text-[#0F766E] tabular-nums">{result.summary.estimatedCost.toLocaleString()}</div></div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold">{ar ? 'توزيع العدالة والإجهاد' : 'Fairness & Fatigue Distribution'}</div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5 text-start">{ar ? 'الموظف' : 'Employee'}</th>
                  <th className="px-4 py-2.5 text-end">{ar ? 'الساعات' : 'Hours'}</th>
                  <th className="px-4 py-2.5 text-end">{ar ? 'إضافي' : 'OT'}</th>
                  <th className="px-4 py-2.5 text-end">{ar ? 'ليلي' : 'Night'}</th>
                  <th className="px-4 py-2.5 text-end">{ar ? 'جمعة/راحة' : 'Rest'}</th>
                  <th className="px-4 py-2.5 text-end">{ar ? 'التكلفة' : 'Cost'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.fairness.map((f) => (
                  <tr key={f.empId}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{f.name}</td>
                    <td className="px-4 py-2.5 text-end tabular-nums">{f.hours}</td>
                    <td className="px-4 py-2.5 text-end tabular-nums text-amber-700">{f.overtimeHours}</td>
                    <td className="px-4 py-2.5 text-end tabular-nums">{f.night}</td>
                    <td className="px-4 py-2.5 text-end tabular-nums">{f.weekend}</td>
                    <td className="px-4 py-2.5 text-end tabular-nums font-medium">{Math.round(f.cost).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// =========================================================================
// 3. REPORTS (/shifts/reports)
// =========================================================================
export function ShiftReportsPage({ lang }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [startDate, setStartDate] = useState(() => new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
      <h3 className="text-sm font-semibold text-slate-900">{ar ? 'تقارير الورديات والجدولة' : 'Shifts & Rosters Reports'}</h3>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="min-h-[40px] px-3 border border-slate-200 rounded-lg" />
        <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="min-h-[40px] px-3 border border-slate-200 rounded-lg" />
        <a
          href={`/api/shifts/export?startDate=${startDate}&endDate=${endDate}`}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 bg-[#0F766E] text-white rounded-lg font-medium hover:bg-[#115E59]"
        >
          <Download className="w-4 h-4" />
          <span>{ar ? 'تصدير الجدول CSV' : 'Export Roster CSV'}</span>
        </a>
        <button type="button" onClick={() => window.print()} className="min-h-[40px] px-4 border border-slate-200 rounded-lg hover:bg-slate-50">
          {ar ? 'طباعة / PDF' : 'Print / PDF'}
        </button>
      </div>
    </div>
  );
}

// =========================================================================
// 4. SETTINGS & SEASONAL PROFILES (/shifts/settings)
// =========================================================================
export function ShiftSettingsPage({ lang, isHr, onError, onNotice }: ShiftsCommonProps) {
  const ar = lang === 'ar';
  const [settings, setSettings] = useState<ShiftSettings | null>(null);
  const [seasons, setSeasons] = useState<ShiftSeason[]>([]);
  const [newSeason, setNewSeason] = useState({ code: '', nameEn: '', nameAr: '', kind: 'RAMADAN' as 'RAMADAN' | 'SUMMER' | 'CUSTOM', startDate: '2026-02-18', endDate: '2026-03-19', overrideStartTime: '09:00', overrideEndTime: '15:00', reducedHoursDelta: -2 });

  const load = useCallback(async () => {
    try {
      const [sRes, seaRes] = await Promise.all([
        apiFetch<{ settings: ShiftSettings }>('/api/shifts/settings'),
        apiFetch<{ items: ShiftSeason[] }>('/api/shifts/seasons'),
      ]);
      setSettings(sRes.settings);
      setSeasons(seaRes.items || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load settings');
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      await apiFetch('/api/shifts/settings', { method: 'PATCH', body: JSON.stringify(settings) });
      onNotice(ar ? 'تم حفظ الإعدادات.' : 'Settings saved.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const addSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/shifts/seasons', { method: 'POST', body: JSON.stringify({ ...newSeason, siteIds: [], active: true }) });
      setNewSeason({ code: '', nameEn: '', nameAr: '', kind: 'RAMADAN', startDate: '2026-02-18', endDate: '2026-03-19', overrideStartTime: '09:00', overrideEndTime: '15:00', reducedHoursDelta: -2 });
      onNotice(ar ? 'تم إضافة الموسم.' : 'Seasonal profile added.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add season');
    }
  };

  const runJob = async (path: string, label: string) => {
    try {
      const res = await apiFetch<Record<string, unknown>>(path, { method: 'POST' });
      onNotice(`${label}: ${JSON.stringify(res)}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Job failed');
    }
  };

  return (
    <div className="space-y-4">
      {settings && (
        <form onSubmit={saveSettings} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-slate-900">{ar ? 'إعدادات الورديات والجدولة' : 'Shifts Settings'}</h3>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="space-y-1"><span>{ar ? 'أيام النشر المسبق' : 'Publish Lead Days'}</span><input type="number" disabled={!isHr} value={settings.publishLeadDays} onChange={(e) => setSettings({ ...settings, publishLeadDays: Number(e.target.value) })} className="w-full min-h-[38px] px-3 border border-slate-200 rounded-lg" /></label>
            <label className="space-y-1"><span>{ar ? 'ساعات الإغلاق' : 'Lock Window (h)'}</span><input type="number" disabled={!isHr} value={settings.lockWindowHours} onChange={(e) => setSettings({ ...settings, lockWindowHours: Number(e.target.value) })} className="w-full min-h-[38px] px-3 border border-slate-200 rounded-lg" /></label>
            <label className="space-y-1"><span>{ar ? 'انتهاء طلب التبديل (س)' : 'Swap Expiry (h)'}</span><input type="number" disabled={!isHr} value={settings.swapExpiryHours} onChange={(e) => setSettings({ ...settings, swapExpiryHours: Number(e.target.value) })} className="w-full min-h-[38px] px-3 border border-slate-200 rounded-lg" /></label>
            <label className="space-y-1"><span>{ar ? 'سعر الساعة الافتراضي' : 'Default Hourly Rate'}</span><input type="number" disabled={!isHr} value={settings.defaultHourlyRate} onChange={(e) => setSettings({ ...settings, defaultHourlyRate: Number(e.target.value) })} className="w-full min-h-[38px] px-3 border border-slate-200 rounded-lg" /></label>
          </div>
          {isHr && <div className="flex justify-end"><button type="submit" className="min-h-[38px] px-4 bg-[#0F766E] text-white rounded-lg font-medium">{ar ? 'حفظ' : 'Save Settings'}</button></div>}
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Sun className="w-4 h-4 text-amber-600" />
          <span>{ar ? 'الملفات الموسمية (رمضان / الصيف)' : 'Seasonal Profiles (Ramadan / Summer)'}</span>
        </div>
        {isHr && (
          <form onSubmit={addSeason} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <input required value={newSeason.code} onChange={(e) => setNewSeason({ ...newSeason, code: e.target.value })} placeholder="Code" className="min-h-[36px] px-3 border border-slate-200 rounded-lg" />
            <input required value={newSeason.nameEn} onChange={(e) => setNewSeason({ ...newSeason, nameEn: e.target.value })} placeholder="Name (EN)" className="min-h-[36px] px-3 border border-slate-200 rounded-lg" />
            <input type="date" value={newSeason.startDate} onChange={(e) => setNewSeason({ ...newSeason, startDate: e.target.value })} className="min-h-[36px] px-3 border border-slate-200 rounded-lg" />
            <input type="date" value={newSeason.endDate} onChange={(e) => setNewSeason({ ...newSeason, endDate: e.target.value })} className="min-h-[36px] px-3 border border-slate-200 rounded-lg" />
            <input type="time" value={newSeason.overrideStartTime} onChange={(e) => setNewSeason({ ...newSeason, overrideStartTime: e.target.value })} className="min-h-[36px] px-3 border border-slate-200 rounded-lg" />
            <input type="time" value={newSeason.overrideEndTime} onChange={(e) => setNewSeason({ ...newSeason, overrideEndTime: e.target.value })} className="min-h-[36px] px-3 border border-slate-200 rounded-lg" />
            <input type="number" step="0.5" value={newSeason.reducedHoursDelta} onChange={(e) => setNewSeason({ ...newSeason, reducedHoursDelta: Number(e.target.value) })} placeholder="Hours delta (-2)" className="min-h-[36px] px-3 border border-slate-200 rounded-lg" />
            <button type="submit" className="min-h-[36px] inline-flex items-center justify-center gap-1 bg-slate-900 text-white rounded-lg"><Plus className="w-3.5 h-3.5" /> {ar ? 'إضافة' : 'Add'}</button>
          </form>
        )}
        <div className="divide-y divide-slate-100">
          {seasons.map((s) => (
            <div key={s.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-slate-900">{ar ? s.nameAr : s.nameEn} ({s.code})</div>
                <div className="text-slate-500 tabular-nums">{s.startDate} → {s.endDate} · {s.overrideStartTime}–{s.overrideEndTime}</div>
              </div>
              {isHr && (
                <div className="flex items-center gap-2">
                  <button type="button" onClick={async () => { await apiFetch(`/api/shifts/seasons/${s.id}`, { method: 'PATCH', body: JSON.stringify({ active: !s.active }) }); await load(); }} className={`px-2.5 py-1 rounded text-[11px] font-medium ${s.active ? 'bg-teal-50 text-[#0F766E]' : 'bg-slate-100 text-slate-600'}`}>
                    {s.active ? (ar ? 'نشط' : 'Active') : (ar ? 'غير نشط' : 'Inactive')}
                  </button>
                  <button type="button" onClick={async () => { await apiFetch(`/api/shifts/seasons/${s.id}`, { method: 'DELETE' }); await load(); }} className="p-1 text-slate-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {isHr && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-slate-900">{ar ? 'المهام المجدولة' : 'Scheduled Jobs'}</h3>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => runJob('/api/shifts/jobs/swap-expiry', 'Swap expiry')} className="min-h-[38px] inline-flex items-center gap-1.5 px-3 border border-slate-200 rounded-lg hover:bg-slate-50"><Play className="w-3.5 h-3.5 text-[#0F766E]" /> {ar ? 'إنهاء التبديلات المنتهية' : 'Expire Old Swaps'}</button>
            <button type="button" onClick={() => runJob('/api/shifts/jobs/licence-reminders', 'Licence reminders')} className="min-h-[38px] inline-flex items-center gap-1.5 px-3 border border-slate-200 rounded-lg hover:bg-slate-50"><Play className="w-3.5 h-3.5 text-[#0F766E]" /> {ar ? 'تذكيرات انتهاء الرخص' : 'Send Licence Reminders'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
