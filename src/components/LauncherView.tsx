import { useEffect, useState } from 'react';
import {
  Users,
  Network,
  Briefcase,
  UserPlus,
  Clock,
  CalendarDays,
  CalendarRange,
  Banknote,
  HeartHandshake,
  TrendingUp,
  GraduationCap,
  Receipt,
  Laptop,
  Headphones,
  FileText,
  BarChart3,
  AppWindow,
  ExternalLink,
  Loader2,
  Database,
  Pencil,
  X,
} from 'lucide-react';
import type { ModuleRegistryEntry } from '../types.ts';
import { t, type Lang } from '../i18n.ts';
import { apiFetch } from '../lib/api.ts';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Users,
  Network,
  Briefcase,
  UserPlus,
  Clock,
  CalendarDays,
  CalendarRange,
  Banknote,
  HeartHandshake,
  TrendingUp,
  GraduationCap,
  Receipt,
  Laptop,
  Headphones,
  FileText,
  BarChart3,
};

interface LauncherViewProps {
  lang: Lang;
  modules: ModuleRegistryEntry[];
  loading: boolean;
  needsSeed: boolean;
  canSeed: boolean;
  canEditModules?: boolean;
  onNavigateInternal: (route: string) => void;
  onSeed: () => Promise<void>;
  onModulesChanged?: () => Promise<void>;
  onError: (msg: string) => void;
}

export function LauncherView({
  lang,
  modules,
  loading,
  needsSeed,
  canSeed,
  canEditModules = false,
  onNavigateInternal,
  onSeed,
  onModulesChanged,
  onError,
}: LauncherViewProps) {
  const [launchingKey, setLaunchingKey] = useState<string | null>(null);
  const [badges, setBadges] = useState<Record<string, number>>({});
  const [seeding, setSeeding] = useState(false);
  const [editingMod, setEditingMod] = useState<ModuleRegistryEntry | null>(null);
  const [editUrl, setEditUrl] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'soon'>('active');
  const [savingMod, setSavingMod] = useState(false);
  const [readyLaunch, setReadyLaunch] = useState<{ name: string; url: string } | null>(null);

  useEffect(() => {
    const externalActive = modules.filter(
      (m) =>
        m.status === 'active' &&
        !m.internalRoute &&
        m.url.startsWith('http') &&
        !m.url.includes('ai.studio/') &&
        !m.url.includes('.local')
    );
    if (externalActive.length === 0) return;

    let cancelled = false;
    externalActive.forEach((mod) => {
      apiFetch<{ count: number }>('/api/badge-fetch', {
        method: 'POST',
        body: JSON.stringify({ url: mod.url }),
      })
        .then((res) => {
          if (!cancelled && res.count > 0) {
            setBadges((prev) => ({ ...prev, [mod.key]: res.count }));
          }
        })
        .catch(() => {
          // Graceful non-blocking badge omission
        });
    });

    return () => {
      cancelled = true;
    };
  }, [modules]);

  const handleLaunch = async (mod: ModuleRegistryEntry) => {
    if (mod.status === 'soon') return;
    if (mod.key === 'onboarding') {
      onNavigateInternal('/onboarding');
      return;
    }
    if (mod.key === 'attendance') {
      onNavigateInternal('/attendance');
      return;
    }
    if (mod.key === 'leave') {
      onNavigateInternal('/leave');
      return;
    }
    if (mod.key === 'shifts') {
      onNavigateInternal('/shifts');
      return;
    }
    if (mod.key === 'helpdesk') {
      onNavigateInternal('/helpdesk');
      return;
    }
    if (mod.key === 'benefits') {
      onNavigateInternal('/benefits');
      return;
    }
    if (mod.key === 'assets') {
      onNavigateInternal('/assets');
      return;
    }
    if (mod.internalRoute) {
      onNavigateInternal(mod.internalRoute);
      return;
    }

    setLaunchingKey(mod.key);
    try {
      const { code } = await apiFetch<{ code: string; expiresIn: number }>('/api/sso/code', {
        method: 'POST',
        body: JSON.stringify({ moduleKey: mod.key }),
      });
      const sep = mod.url.includes('?') ? '&' : '?';
      const targetUrl = `${mod.url}${sep}code=${encodeURIComponent(code)}`;
      if (mod.url.includes('ai.studio/')) {
        setReadyLaunch({
          name: lang === 'ar' ? mod.nameAr : mod.nameEn,
          url: targetUrl,
        });
      } else {
        window.location.href = targetUrl;
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to issue SSO code.');
    } finally {
      setLaunchingKey(null);
    }
  };

  const handleSaveMod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMod) return;
    setSavingMod(true);
    try {
      await apiFetch(`/api/modules/${editingMod.key}`, {
        method: 'PATCH',
        body: JSON.stringify({ url: editUrl.trim(), status: editStatus }),
      });
      setEditingMod(null);
      if (onModulesChanged) await onModulesChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update module.');
    } finally {
      setSavingMod(false);
    }
  };

  const handleSeedClick = async () => {
    setSeeding(true);
    try {
      await onSeed();
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-7 w-48 bg-slate-200/70 rounded-lg animate-pulse" />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-slate-200/70 animate-pulse mx-auto" />
              <div className="h-4 w-24 bg-slate-200/70 rounded animate-pulse mx-auto" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (modules.length === 0 || needsSeed) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 sm:p-12 text-center max-w-xl mx-auto my-8 space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-[#CCFBF1] text-[#0F766E] flex items-center justify-center mx-auto">
          <Database className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-semibold text-[#0F172A]">{t(lang, 'emptyModulesTitle')}</h2>
        <p className="text-sm text-[#64748B] leading-relaxed">{t(lang, 'emptyModulesDesc')}</p>
        {canSeed && (
          <button
            type="button"
            onClick={handleSeedClick}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F766E] text-white text-sm font-medium rounded-lg hover:bg-[#0D9488] transition-colors disabled:opacity-60"
          >
            {seeding && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{seeding ? t(lang, 'seeding') : t(lang, 'seedButton')}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
            {t(lang, 'navLauncher')}
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {lang === 'ar'
              ? `${modules.length} وحدة متاحة لحسابك`
              : `${modules.length} authorized HRIS modules`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
        {modules.map((mod) => {
          const Icon = ICON_MAP[mod.icon] || AppWindow;
          const isSoon = mod.status === 'soon';
          const isLaunching = launchingKey === mod.key;
          const badgeCount = badges[mod.key] || 0;
          const label = lang === 'ar' ? mod.nameAr : mod.nameEn;
          const desc = lang === 'ar' ? mod.descriptionAr : mod.descriptionEn;

          return (
            <div key={mod.key} className="relative group">
              {canEditModules && !mod.internalRoute && (
                <button
                  type="button"
                  title={lang === 'ar' ? 'تعديل الرابط' : 'Edit module URL'}
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingMod(mod);
                    setEditUrl(mod.url);
                    setEditStatus(mod.status);
                  }}
                  className="absolute top-2.5 start-2.5 z-10 p-1.5 rounded-lg bg-white/90 border border-[#E2E8F0] text-[#64748B] hover:text-[#0F766E] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleLaunch(mod)}
                disabled={isSoon || isLaunching}
                aria-label={isSoon ? `${label} (${t(lang, 'comingSoon')})` : `${t(lang, 'openModule')}: ${label}`}
                className={`w-full h-full relative bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col items-center text-center gap-3.5 transition-all duration-150 focus-visible:outline-none ${
                  isSoon
                    ? 'opacity-55 cursor-not-allowed grayscale'
                    : 'hover:border-[#0F766E]/50 hover:-translate-y-0.5 cursor-pointer'
                }`}
              >
                {badgeCount > 0 && !isSoon && (
                  <span className="absolute top-3 end-3 min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#DC2626] text-white text-[11px] font-semibold flex items-center justify-center tabular-nums">
                    {badgeCount}
                  </span>
                )}

                <div
                  className="w-16 h-16 rounded-2xl flex items-center justify-center text-white transition-transform duration-150 group-hover:scale-105"
                  style={{ backgroundColor: isSoon ? '#94A3B8' : mod.color || '#0F766E' }}
                >
                  {isLaunching ? (
                    <Loader2 className="w-7 h-7 animate-spin" />
                  ) : (
                    <Icon className="w-8 h-8" />
                  )}
                </div>

                <div className="space-y-1 min-w-0 w-full">
                  <div className="text-sm font-semibold text-[#0F172A] truncate flex items-center justify-center gap-1.5">
                    <span className="truncate">{label}</span>
                    {!mod.internalRoute && !isSoon && (
                      <ExternalLink className="w-3 h-3 text-[#64748B] shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                    )}
                  </div>
                  <p className="text-xs text-[#64748B] line-clamp-2 min-h-[2rem]">
                    {isSoon ? t(lang, 'comingSoon') : desc || ''}
                  </p>
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {editingMod && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={handleSaveMod} className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0F172A]">
                {lang === 'ar' ? editingMod.nameAr : editingMod.nameEn}
              </h2>
              <button type="button" onClick={() => setEditingMod(null)} className="p-1 text-[#64748B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#0F172A]">
                {lang === 'ar' ? 'رابط التطبيق (URL)' : 'Module URL'}
              </label>
              <input
                type="url"
                required
                value={editUrl}
                onChange={(e) => setEditUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'status')}</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as 'active' | 'soon')}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
              >
                <option value="active">{t(lang, 'statusActive')}</option>
                <option value="soon">{t(lang, 'comingSoon')}</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingMod(null)} className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg">
                {t(lang, 'cancel')}
              </button>
              <button type="submit" disabled={savingMod} className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg disabled:opacity-60">
                {savingMod ? t(lang, 'saving') : t(lang, 'save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {readyLaunch && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 space-y-4 text-center">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0F172A]">{readyLaunch.name}</h2>
              <button type="button" onClick={() => setReadyLaunch(null)} className="p-1 text-[#64748B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#64748B] leading-relaxed">
              {lang === 'ar'
                ? 'تم إصدار رمز الدخول الموحد (صالح لمدة 60 ثانية). اضغط الزر أدناه لفتح التطبيق.'
                : 'Your single-use SSO code is ready (expires in 60 seconds). Click below to launch the app.'}
            </p>
            <div className="flex flex-col sm:flex-row justify-center gap-2 pt-1">
              <a
                href={readyLaunch.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setReadyLaunch(null)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0F766E] text-white text-sm font-medium rounded-lg hover:bg-[#0D9488] transition-colors"
              >
                <span>{lang === 'ar' ? `فتح ${readyLaunch.name}` : `Open ${readyLaunch.name}`}</span>
                <ExternalLink className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={() => setReadyLaunch(null)}
                className="px-4 py-2.5 text-sm border border-[#E2E8F0] rounded-lg text-[#0F172A]"
              >
                {t(lang, 'cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
