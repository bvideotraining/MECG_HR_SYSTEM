import { useEffect, useState, useCallback, type FormEvent } from 'react';
import { Bell, Database, Loader2, CheckCircle2, X } from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type {
  OnboardingCheckin,
  OnboardingDocType,
  OnboardingPolicy,
  OnboardingAssetCategory,
  OnboardingContractTemplate,
  OnboardingSettings,
} from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';

interface ProbationProps {
  lang: Lang;
  canApprove: boolean;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function OnboardingProbationView({ lang, canApprove, onError, onNotice }: ProbationProps) {
  const [checkins, setCheckins] = useState<OnboardingCheckin[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCheckin, setActiveCheckin] = useState<OnboardingCheckin | null>(null);
  const [ratings, setRatings] = useState({ attendance: 4, quality: 4, teamwork: 4, learning: 4 });
  const [comments, setComments] = useState('');
  const [decisionCaseId, setDecisionCaseId] = useState('');
  const [decision, setDecision] = useState<'CONFIRM' | 'EXTEND' | 'TERMINATE'>('CONFIRM');
  const [newEndDate, setNewEndDate] = useState('');
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ checkins: OnboardingCheckin[] }>('/api/onboarding/checkins');
      setCheckins(res.checkins || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load probation check-ins.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCompleteCheckin = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeCheckin) return;
    try {
      await apiFetch(`/api/onboarding/checkins/${activeCheckin.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ ratings, comments }),
      });
      setActiveCheckin(null);
      setComments('');
      onNotice(lang === 'ar' ? 'تم حفظ تقييم فترة التجربة.' : 'Check-in evaluation saved.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to complete check-in.');
    }
  };

  const handleDecision = async (e: FormEvent) => {
    e.preventDefault();
    if (!decisionCaseId) return;
    try {
      const res = await apiFetch<{ outstandingAssets?: string[] }>(
        `/api/onboarding/probation/${decisionCaseId}/decision`,
        {
          method: 'POST',
          body: JSON.stringify({ decision, newProbationEnd: newEndDate, reason }),
        }
      );
      setDecisionCaseId('');
      setReason('');
      setNewEndDate('');
      const assetMsg =
        res.outstandingAssets && res.outstandingAssets.length > 0
          ? ` Outstanding assets: ${res.outstandingAssets.join(', ')}`
          : '';
      onNotice((lang === 'ar' ? 'تم تسجيل قرار فترة التجربة.' : `Probation decision ${decision} recorded.`) + assetMsg);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to apply probation decision.');
    }
  };

  if (loading) return <div className="h-48 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        {checkins.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            {lang === 'ar' ? 'لا توجد متابعات فترة تجربة حالياً.' : 'No probation check-ins scheduled yet.'}
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {checkins.map((ck) => (
              <div key={ck.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-[#0F172A]">
                    {lang === 'ar' ? `متابعة يوم ${ck.dayNumber}` : `Day ${ck.dayNumber} Check-in`}
                  </div>
                  <div className="text-xs text-[#64748B] tabular-nums">
                    {ck.dueDate} · Case: {ck.caseId}
                  </div>
                  {ck.ratings && (
                    <div className="text-[11px] text-[#0F172A] mt-1">
                      Attendance {ck.ratings.attendance}/5 · Quality {ck.ratings.quality}/5 · Teamwork {ck.ratings.teamwork}/5 · Learning {ck.ratings.learning}/5
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {ck.status === 'COMPLETED' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" />
                      Completed
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCheckin(ck);
                        setRatings({ attendance: 4, quality: 4, teamwork: 4, learning: 4 });
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[38px]"
                    >
                      {lang === 'ar' ? 'تقييم المدير' : 'Complete Check-in'}
                    </button>
                  )}
                  {canApprove && (
                    <button
                      type="button"
                      onClick={() => {
                        setDecisionCaseId(ck.caseId);
                        setDecision('CONFIRM');
                      }}
                      className="px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg min-h-[38px]"
                    >
                      {lang === 'ar' ? 'قرار HR' : 'HR Decision'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {activeCheckin && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={handleCompleteCheckin} className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0F172A]">
                {lang === 'ar' ? `تقييم يوم ${activeCheckin.dayNumber}` : `Day ${activeCheckin.dayNumber} Evaluation`}
              </h3>
              <button type="button" onClick={() => setActiveCheckin(null)}><X className="w-5 h-5 text-[#64748B]" /></button>
            </div>
            {(['attendance', 'quality', 'teamwork', 'learning'] as const).map((k) => (
              <div key={k} className="flex items-center justify-between gap-4">
                <label className="text-xs font-medium text-[#0F172A] capitalize">{k}</label>
                <select
                  value={ratings[k]}
                  onChange={(e) => setRatings((p) => ({ ...p, [k]: Number(e.target.value) }))}
                  className="px-3 py-1.5 text-sm border border-[#E2E8F0] rounded-lg bg-white min-w-[80px]"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>{n} / 5</option>
                  ))}
                </select>
              </div>
            ))}
            <textarea
              rows={3}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder={lang === 'ar' ? 'ملاحظات المدير...' : 'Manager comments...'}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setActiveCheckin(null)} className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]">
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[40px]">
                {lang === 'ar' ? 'حفظ' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {decisionCaseId && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={handleDecision} className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0F172A]">
                {lang === 'ar' ? 'قرار فترة التجربة' : 'Probation HR Decision'}
              </h3>
              <button type="button" onClick={() => setDecisionCaseId('')}><X className="w-5 h-5 text-[#64748B]" /></button>
            </div>
            <select
              value={decision}
              onChange={(e) => setDecision(e.target.value as 'CONFIRM' | 'EXTEND' | 'TERMINATE')}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]"
            >
              <option value="CONFIRM">{lang === 'ar' ? 'تثبيت الموظف (CONFIRM)' : 'CONFIRM'}</option>
              <option value="EXTEND">{lang === 'ar' ? 'تمديد فترة التجربة (EXTEND)' : 'EXTEND'}</option>
              <option value="TERMINATE">{lang === 'ar' ? 'إنهاء الخدمة (TERMINATE)' : 'TERMINATE'}</option>
            </select>
            {decision === 'EXTEND' && (
              <input
                required
                type="date"
                value={newEndDate}
                onChange={(e) => setNewEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]"
              />
            )}
            {decision === 'TERMINATE' && (
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={lang === 'ar' ? 'سبب إنهاء الخدمة...' : 'Termination reason...'}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
              />
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDecisionCaseId('')} className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]">
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button type="submit" className={`px-4 py-2 text-xs font-medium text-white rounded-lg min-h-[40px] ${decision === 'TERMINATE' ? 'bg-[#DC2626]' : 'bg-[#0F766E]'}`}>
                {lang === 'ar' ? 'تطبيق القرار' : 'Apply Decision'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

interface SettingsProps {
  lang: Lang;
  canEdit: boolean;
  settings: OnboardingSettings;
  docTypes: OnboardingDocType[];
  policies: OnboardingPolicy[];
  assetCategories: OnboardingAssetCategory[];
  contractTemplates: OnboardingContractTemplate[];
  onReload: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function OnboardingSettingsView({
  lang,
  canEdit,
  settings,
  docTypes,
  policies,
  assetCategories,
  contractTemplates,
  onReload,
  onError,
  onNotice,
}: SettingsProps) {
  const [daysInput, setDaysInput] = useState(settings.probationDays.join(', '));
  const [taskRemDays, setTaskRemDays] = useState(settings.taskDueReminderDays);
  const [licRemDays, setLicRemDays] = useState(settings.licenceExpiryReminderDays);
  const [seeding, setSeeding] = useState(false);
  const [runningReminders, setRunningReminders] = useState(false);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    const probationDays = daysInput
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (probationDays.length === 0) {
      onError(lang === 'ar' ? 'أدخل أرقاماً صحيحة لأيام المتابعة.' : 'Enter valid probation check-in days.');
      return;
    }
    try {
      await apiFetch('/api/onboarding/settings', {
        method: 'PUT',
        body: JSON.stringify({
          probationDays,
          taskDueReminderDays: Number(taskRemDays),
          licenceExpiryReminderDays: Number(licRemDays),
          autoActivateOnStartDate: true,
        }),
      });
      onNotice(lang === 'ar' ? 'تم حفظ الإعدادات.' : 'Settings saved.');
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await apiFetch('/api/onboarding/seed', { method: 'POST' });
      onNotice(lang === 'ar' ? 'تمت تهيئة بيانات Onboarding الافتراضية بنجاح.' : 'Onboarding defaults seeded successfully.');
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to seed onboarding data.');
    } finally {
      setSeeding(false);
    }
  };

  const handleSeedSamples = async () => {
    setSeeding(true);
    try {
      await apiFetch('/api/onboarding/seed-samples', { method: 'POST' });
      onNotice(
        lang === 'ar'
          ? 'تمت إضافة عينات كاملة لجميع أقسام التهيئة الوظيفية.'
          : 'Full sample records loaded across all Onboarding sections.'
      );
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load sample data.');
    } finally {
      setSeeding(false);
    }
  };

  const handleRunReminders = async () => {
    setRunningReminders(true);
    try {
      const res = await apiFetch<{ notificationsCreated: number }>('/api/onboarding/reminders/run', { method: 'POST' });
      onNotice(
        lang === 'ar'
          ? `تم إنشاء ${res.notificationsCreated} إشعار.`
          : `Generated ${res.notificationsCreated} reminder notification(s).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to run reminders.');
    } finally {
      setRunningReminders(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Quick Admin Actions */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'تهيئة البيانات والتنبيهات' : 'Seed & Scheduled Reminders'}
          </h3>
          <p className="text-xs text-[#64748B]">
            {lang === 'ar'
              ? 'زر التهيئة آمن وقابل للتكرار دون حذف البيانات الحالية.'
              : 'Idempotent seed populates templates, document types, policies, asset categories, and probation days.'}
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={runningReminders}
              onClick={handleRunReminders}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E2E8F0] rounded-lg min-h-[40px]"
            >
              {runningReminders ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5 text-[#0F766E]" />}
              <span>{lang === 'ar' ? 'تشغيل التنبيهات الآن' : 'Run Reminders Now'}</span>
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedSamples}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#0F766E] text-[#0F766E] rounded-lg min-h-[40px] disabled:opacity-60"
            >
              {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
              <span>{lang === 'ar' ? 'تحميل عينات كاملة' : 'Load Full Sample Data'}</span>
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeed}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[40px] disabled:opacity-60"
            >
              {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
              <span>{lang === 'ar' ? 'تهيئة بيانات Onboarding' : 'Seed Onboarding Defaults'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Probation & Reminder Rules */}
      <form onSubmit={handleSaveSettings} className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'إعدادات فترة التجربة والتنبيهات' : 'Probation Days & Reminder Rules'}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#64748B]">{lang === 'ar' ? 'أيام المتابعة' : 'Probation Check-in Days'}</label>
            <input value={daysInput} onChange={(e) => setDaysInput(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#64748B]">{lang === 'ar' ? 'تذكير المهام (أيام)' : 'Task Due Reminder (days)'}</label>
            <input type="number" value={taskRemDays} onChange={(e) => setTaskRemDays(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#64748B]">{lang === 'ar' ? 'تذكير انتهاء الرخص (أيام)' : 'Licence Expiry Reminder (days)'}</label>
            <input type="number" value={licRemDays} onChange={(e) => setLicRemDays(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          </div>
        </div>
        {canEdit && (
          <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[40px]">
            {lang === 'ar' ? 'حفظ الإعدادات' : 'Save Settings'}
          </button>
        )}
      </form>

      {/* Catalog Summaries */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-2">
          <h4 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? `أنواع المستندات (${docTypes.length})` : `Document Types (${docTypes.length})`}</h4>
          <ul className="text-xs text-[#64748B] space-y-1">
            {docTypes.map((d) => (
              <li key={d.id} className="flex justify-between">
                <span>{lang === 'ar' ? d.nameAr : d.nameEn}</span>
                <span>{d.required ? (lang === 'ar' ? 'مطلوب' : 'Required') : (lang === 'ar' ? 'اختياري' : 'Optional')}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-2">
          <h4 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? `فئات العهد (${assetCategories.length})` : `Asset Categories (${assetCategories.length})`}</h4>
          <ul className="text-xs text-[#64748B] space-y-1">
            {assetCategories.map((c) => (
              <li key={c.id} className="flex justify-between">
                <span>{lang === 'ar' ? c.nameAr : c.nameEn}</span>
                <span>{c.code}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-2">
          <h4 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? `السياسات (${policies.length})` : `Policies (${policies.length})`}</h4>
          <ul className="text-xs text-[#64748B] space-y-1">
            {policies.map((p) => (
              <li key={p.id}>{lang === 'ar' ? p.titleAr : p.titleEn}</li>
            ))}
          </ul>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-2">
          <h4 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? `قوالب العقود (${contractTemplates.length})` : `Contract Templates (${contractTemplates.length})`}</h4>
          <ul className="text-xs text-[#64748B] space-y-1">
            {contractTemplates.map((ct) => (
              <li key={ct.id}>{lang === 'ar' ? ct.nameAr : ct.nameEn}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
