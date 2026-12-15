import { useEffect, useState, useCallback } from 'react';
import { Printer, CheckCircle2, Calendar, List } from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type { OnboardingAsset, OnboardingAssetCategory, OnboardingTask, OnboardingScheduleItem } from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';
import { ASSET_STATUS_LABELS, labelOf } from './helpers.ts';

interface AssetsProps {
  lang: Lang;
  canEdit: boolean;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function OnboardingAssetsView({ lang, canEdit, onError, onNotice }: AssetsProps) {
  const [assets, setAssets] = useState<OnboardingAsset[]>([]);
  const [categories, setCategories] = useState<OnboardingAssetCategory[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ assets: OnboardingAsset[]; categories: OnboardingAssetCategory[] }>('/api/onboarding/assets');
      setAssets(res.assets || []);
      setCategories(res.categories || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load assets.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));

  const updateStatus = async (id: string, status: string) => {
    try {
      if (status === 'HANDED_OVER') {
        await apiFetch(`/api/onboarding/assets/${id}/handover`, { method: 'POST', body: JSON.stringify({}) });
      } else {
        await apiFetch(`/api/onboarding/assets/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      }
      onNotice(lang === 'ar' ? 'تم تحديث حالة العهدة.' : 'Asset status updated.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update asset.');
    }
  };

  if (loading) return <div className="h-48 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />;

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'العهد والمعدات' : 'Assets & Equipment'}
        </h3>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg min-h-[36px]"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'نموذج تسليم' : 'Print Handover'}</span>
        </button>
      </div>
      {assets.length === 0 ? (
        <div className="p-8 text-center text-sm text-[#64748B]">
          {lang === 'ar' ? 'لا توجد طلبات عهد حالياً. أضف طلباً من داخل تفاصيل الحالة.' : 'No asset requests yet. Request assets inside any Case Detail > Assets tab.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#F8FAFC] text-[#64748B] text-xs">
              <tr>
                <th className="text-start font-medium px-5 py-3">{lang === 'ar' ? 'العنصر' : 'Item'}</th>
                <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'الفئة' : 'Category'}</th>
                <th className="text-start font-medium px-4 py-3">SN / Size</th>
                <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                <th className="text-end font-medium px-5 py-3">{lang === 'ar' ? 'إجراء' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {assets.map((a) => {
                const am = ASSET_STATUS_LABELS[a.status] || ASSET_STATUS_LABELS.REQUESTED;
                const cat = catMap[a.categoryId];
                return (
                  <tr key={a.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-5 py-3 font-medium text-[#0F172A]">{a.itemName}</td>
                    <td className="px-4 py-3 text-xs text-[#64748B]">{cat ? (lang === 'ar' ? cat.nameAr : cat.nameEn) : a.categoryId}</td>
                    <td className="px-4 py-3 text-xs text-[#64748B]">{a.serialNo || '—'} {a.size ? `(${a.size})` : ''}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded-md border ${am.cls}`}>
                        {labelOf(lang, am)}
                      </span>
                      {a.employeeConfirmed && (
                        <span className="ms-1.5 text-[11px] text-emerald-700">✓</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-end">
                      {canEdit && (
                        <div className="inline-flex gap-1.5">
                          {a.status === 'REQUESTED' && (
                            <button type="button" onClick={() => updateStatus(a.id, 'READY')} className="px-2.5 py-1 text-xs border border-[#E2E8F0] rounded-lg min-h-[34px]">
                              {lang === 'ar' ? 'جاهز' : 'Mark Ready'}
                            </button>
                          )}
                          {(a.status === 'REQUESTED' || a.status === 'READY') && (
                            <button type="button" onClick={() => updateStatus(a.id, 'HANDED_OVER')} className="px-2.5 py-1 text-xs bg-[#0F766E] text-white rounded-lg min-h-[34px]">
                              {lang === 'ar' ? 'تسليم' : 'Hand Over'}
                            </button>
                          )}
                          {a.status === 'HANDED_OVER' && (
                            <button type="button" onClick={() => updateStatus(a.id, 'RETURNED')} className="px-2.5 py-1 text-xs border border-[#E2E8F0] rounded-lg min-h-[34px]">
                              {lang === 'ar' ? 'استرجاع' : 'Return'}
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

interface HandoffsProps {
  lang: Lang;
  canEdit: boolean;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function OnboardingHandoffsView({ lang, canEdit, onError, onNotice }: HandoffsProps) {
  const [handoffs, setHandoffs] = useState<OnboardingTask[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ handoffs: OnboardingTask[] }>('/api/onboarding/handoffs');
      setHandoffs(res.handoffs || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load handoffs.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const completeHandoff = async (id: string) => {
    try {
      await apiFetch(`/api/onboarding/handoffs/${id}/complete`, { method: 'POST' });
      onNotice(lang === 'ar' ? 'تم إتمام التسليم.' : 'Handoff marked DONE.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to complete handoff.');
    }
  };

  if (loading) return <div className="h-48 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />;

  return (
    <div className="space-y-4">
      <div className="bg-sky-50 border border-sky-200 rounded-2xl px-4 py-3 text-xs text-sky-900">
        {lang === 'ar'
          ? 'يمكن للوحدات الأخرى (الرواتب، المزايا، الحضور، الورديات) إتمام التسليم تلقائياً عبر POST /api/onboarding/handoffs/:id/complete مع ترويسة x-module-secret.'
          : 'Connected modules (payroll, benefits, attendance, shifts) can auto-complete handoffs via POST /api/onboarding/handoffs/:id/complete with header x-module-secret.'}
      </div>
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        {handoffs.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            {lang === 'ar' ? 'لا توجد مهام تسليم حالياً.' : 'No module handoff tasks yet.'}
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {handoffs.map((h) => (
              <div key={h.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-[#0F172A]">{lang === 'ar' ? h.titleAr : h.titleEn}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200">
                      → {h.targetModule}
                    </span>
                  </div>
                  <div className="text-xs text-[#64748B] tabular-nums mt-0.5">
                    Due: {h.dueDate} · Case: {h.caseId}
                  </div>
                </div>
                {h.status === 'DONE' ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    DONE
                  </span>
                ) : (
                  canEdit && (
                    <button
                      type="button"
                      onClick={() => completeHandoff(h.id)}
                      className="px-3 py-1.5 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[38px]"
                    >
                      {lang === 'ar' ? 'تأكيد الإتمام' : 'Mark Done'}
                    </button>
                  )
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function OnboardingOrientationView({ lang, onError }: { lang: Lang; onError: (msg: string) => void }) {
  const [items, setItems] = useState<OnboardingScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');

  useEffect(() => {
    setLoading(true);
    apiFetch<{ items: OnboardingScheduleItem[] }>('/api/onboarding/schedule')
      .then((res) => setItems(res.items || []))
      .catch((err) => onError(err instanceof Error ? err.message : 'Failed to load orientation schedule.'))
      .finally(() => setLoading(false));
  }, [onError]);

  if (loading) return <div className="h-48 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />;

  const groupedByDate = items.reduce<Record<string, OnboardingScheduleItem[]>>((acc, item) => {
    if (!acc[item.date]) acc[item.date] = [];
    acc[item.date].push(item);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'جدول التعريف والتهيئة' : 'Orientation Schedule'}
        </h3>
        <div className="inline-flex border border-[#E2E8F0] rounded-lg overflow-hidden bg-white">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`px-3 py-1.5 text-xs flex items-center gap-1 min-h-[36px] ${viewMode === 'list' ? 'bg-[#0F766E] text-white' : 'text-[#64748B]'}`}
          >
            <List className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'قائمة' : 'List'}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`px-3 py-1.5 text-xs flex items-center gap-1 min-h-[36px] ${viewMode === 'calendar' ? 'bg-[#0F766E] text-white' : 'text-[#64748B]'}`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'تقويم' : 'Calendar'}</span>
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 text-center text-sm text-[#64748B]">
          {lang === 'ar' ? 'لا توجد جلسات مجدولة. أضف جلسات من داخل تفاصيل الحالة.' : 'No orientation sessions scheduled yet. Add sessions from Case Detail > Orientation.'}
        </div>
      ) : viewMode === 'list' ? (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl divide-y divide-[#E2E8F0]">
          {items.map((s) => (
            <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? s.titleAr : s.titleEn}</div>
                <div className="text-xs text-[#64748B]">{s.date} · {s.time} · {s.placeOrSite} · {s.host}</div>
              </div>
              {s.mandatory && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-teal-50 text-[#115E59] border border-teal-200">
                  {lang === 'ar' ? 'إلزامي' : 'Mandatory'}
                </span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Object.entries(groupedByDate).map(([date, list]) => (
            <div key={date} className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-2.5">
              <div className="text-xs font-semibold text-[#0F766E] tabular-nums border-b border-[#E2E8F0] pb-2">
                {date}
              </div>
              {list.map((s) => (
                <div key={s.id} className="text-xs space-y-0.5">
                  <div className="font-medium text-[#0F172A]">{s.time} · {lang === 'ar' ? s.titleAr : s.titleEn}</div>
                  <div className="text-[#64748B]">{s.placeOrSite} · {s.host}</div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
