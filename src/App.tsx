/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  LayoutGrid,
  Users,
  Network,
  ShieldCheck,
  Webhook,
  ScrollText,
  Globe,
  Bell,
  Search,
  LogOut,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  UserPlus,
  Clock,
  CalendarDays,
  CalendarRange,
  Headphones,
  HeartHandshake,
  Laptop,
  Settings,
} from 'lucide-react';
import { auth, testConnection } from './firebase.ts';
import { t, type Lang } from './i18n.ts';
import { apiFetch, ApiError } from './lib/api.ts';
import type { ModuleRegistryEntry, NotificationItem, UserClaims } from './types.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { LauncherView } from './components/LauncherView.tsx';
import { EmployeesView } from './components/EmployeesView.tsx';
import { UsersRolesView } from './components/UsersRolesView.tsx';
import { OrgView } from './components/OrgView.tsx';
import { WebhooksView } from './components/WebhooksView.tsx';
import { AuditLogsView } from './components/AuditLogsView.tsx';
import { OnboardingModule } from './components/onboarding/OnboardingModule.tsx';
import { AttendanceModule, type AttendanceSubTab } from './components/attendance/AttendanceModule.tsx';
import { LeaveModule, type LeaveSubTab } from './components/leave/LeaveModule.tsx';
import { ShiftsModule, SHIFTS_SUB_TABS, type ShiftsSubTab } from './components/shifts/ShiftsModule.tsx';
import { HelpdeskModule } from './components/helpdesk/HelpdeskModule.tsx';
import { PublicLetterVerifyPage } from './components/helpdesk/PublicLetterVerifyPage.tsx';
import { BenefitsModule } from './components/benefits/BenefitsModule.tsx';
import { AssetsModule, type AssetsTab } from './components/assets/AssetsModule.tsx';
import { SettingsView, applyAppTheme, type GlobalAppSettings } from './components/SettingsView.tsx';

type RouteKey = 'launcher' | 'employees' | 'organization' | 'users' | 'webhooks' | 'audit' | 'onboarding' | 'onboarding_me' | 'attendance' | 'leave' | 'shifts' | 'helpdesk' | 'benefits' | 'assets' | 'settings';

const DEFAULT_APP_SETTINGS: GlobalAppSettings = {
  appNameEn: 'HR Main',
  appNameAr: 'الموارد البشرية',
  logoUrl: '',
  colorScheme: 'teal',
  brandColor: '#0F766E',
  brandHover: '#0D9488',
  brandSoft: '#CCFBF1',
  brandInk: '#115E59',
  defaultCameraId: '',
  defaultCameraFacing: 'environment',
  defaultCameraLabel: '',
  locationEnabled: true,
  defaultLocationName: '',
  defaultLat: null,
  defaultLng: null,
  defaultRadiusMeters: 250,
  devices: [],
  disabledModules: [],
};

function pathToRoute(pathname: string): RouteKey {
  if (pathname.startsWith('/onboarding/me')) return 'onboarding_me';
  if (pathname.startsWith('/onboarding')) return 'onboarding';
  if (pathname.startsWith('/attendance')) return 'attendance';
  if (pathname.startsWith('/leave')) return 'leave';
  if (pathname.startsWith('/shifts')) return 'shifts';
  if (pathname.startsWith('/helpdesk')) return 'helpdesk';
  if (pathname.startsWith('/benefits')) return 'benefits';
  if (pathname.startsWith('/assets')) return 'assets';
  if (pathname.startsWith('/employees')) return 'employees';
  if (pathname.startsWith('/organization')) return 'organization';
  if (pathname.startsWith('/users')) return 'users';
  if (pathname.startsWith('/webhooks')) return 'webhooks';
  if (pathname.startsWith('/audit')) return 'audit';
  if (pathname.startsWith('/settings')) return 'settings';
  return 'launcher';
}

function pathToAttendanceSub(pathname: string): string | undefined {
  if (!pathname.startsWith('/attendance/')) return undefined;
  const sub = pathname.slice('/attendance/'.length).split('/')[0];
  return sub || undefined;
}

function pathToLeaveSub(pathname: string): string | undefined {
  if (!pathname.startsWith('/leave/')) return undefined;
  const sub = pathname.slice('/leave/'.length).split('/')[0];
  return sub || undefined;
}

function pathToShiftsSub(pathname: string): ShiftsSubTab {
  if (!pathname.startsWith('/shifts/')) return 'dashboard';
  const sub = pathname.slice('/shifts/'.length).split('/')[0] as ShiftsSubTab;
  return SHIFTS_SUB_TABS.includes(sub) ? sub : 'dashboard';
}

function routeToPath(r: RouteKey): string {
  if (r === 'onboarding_me') return '/onboarding/me';
  if (r === 'onboarding') return '/onboarding';
  if (r === 'attendance') return '/attendance';
  if (r === 'leave') return '/leave';
  if (r === 'shifts') return '/shifts';
  if (r === 'helpdesk') return '/helpdesk';
  if (r === 'benefits') return '/benefits';
  if (r === 'assets') return '/assets';
  if (r === 'employees') return '/employees';
  if (r === 'organization') return '/organization';
  if (r === 'users') return '/users';
  if (r === 'webhooks') return '/webhooks';
  if (r === 'audit') return '/audit';
  if (r === 'settings') return '/settings';
  return '/';
}

function HrMainApp() {
  const [lang, setLang] = useState<Lang>('en');
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [claims, setClaims] = useState<UserClaims>({ roleIds: [], perms: {} });
  const [modules, setModules] = useState<ModuleRegistryEntry[]>([]);
  const [modulesLoading, setModulesLoading] = useState(true);
  const [needsSeed, setNeedsSeed] = useState(false);

  const [route, setRouteState] = useState<RouteKey>(() => pathToRoute(window.location.pathname));
  const [attendanceSub, setAttendanceSub] = useState<string | undefined>(() => pathToAttendanceSub(window.location.pathname));
  const [leaveSub, setLeaveSub] = useState<string | undefined>(() => pathToLeaveSub(window.location.pathname));
  const [shiftsSub, setShiftsSub] = useState<ShiftsSubTab>(() => pathToShiftsSub(window.location.pathname));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [showNotifs, setShowNotifs] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [noticeToast, setNoticeToast] = useState('');
  const [appSettings, setAppSettings] = useState<GlobalAppSettings>(DEFAULT_APP_SETTINGS);

  const navigate = useCallback((next: RouteKey) => {
    setRouteState(next);
    const targetPath = routeToPath(next);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      setRouteState(pathToRoute(window.location.pathname));
      setAttendanceSub(pathToAttendanceSub(window.location.pathname));
      setLeaveSub(pathToLeaveSub(window.location.pathname));
      setShiftsSub(pathToShiftsSub(window.location.pathname));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  const showNotice = useCallback((msg: string) => {
    setNoticeToast(msg);
    setTimeout(() => setNoticeToast((cur) => (cur === msg ? '' : cur)), 3500);
  }, []);

  const showError = useCallback((msg: string) => {
    setErrorBanner(msg);
  }, []);

  const loadModules = useCallback(async () => {
    setModulesLoading(true);
    try {
      const res = await apiFetch<{ modules: ModuleRegistryEntry[]; allCount: number }>('/api/modules');
      setModules(res.modules || []);
      setNeedsSeed((res.allCount || 0) === 0);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ADMIN_IAM_REQUIRED') {
        showError(t(lang, 'iamNoticeBody'));
      }
      setModules([]);
    } finally {
      setModulesLoading(false);
    }
  }, [lang, showError]);

  const syncAuthAndClaims = useCallback(
    async (user: User) => {
      try {
        const res = await apiFetch<{
          claims: UserClaims;
          claimsUpdated: boolean;
          needsSeed: boolean;
        }>('/api/auth/sync', {
          method: 'POST',
          body: JSON.stringify({ provider: user.providerData?.[0]?.providerId || 'firebase' }),
        });

        if (res.claimsUpdated) {
          await user.getIdToken(true);
        }
        setClaims(res.claims || { roleIds: [], perms: {} });
        setNeedsSeed(Boolean(res.needsSeed));
        await loadModules();
        apiFetch<{ settings: GlobalAppSettings }>('/api/settings')
          .then((s) => {
            if (s?.settings) {
              setAppSettings(s.settings);
              applyAppTheme(s.settings);
              try {
                localStorage.setItem('hrmain_global_device_prefs_v1', JSON.stringify({
                  defaultCameraId: s.settings.defaultCameraId || '',
                  defaultCameraFacing: s.settings.defaultCameraFacing || 'environment',
                  defaultCameraLabel: s.settings.defaultCameraLabel || '',
                  locationEnabled: Boolean(s.settings.locationEnabled),
                  defaultLat: s.settings.defaultLat,
                  defaultLng: s.settings.defaultLng,
                  defaultRadiusMeters: s.settings.defaultRadiusMeters || 250,
                }));
              } catch {
                // ignore storage errors
              }
            }
          })
          .catch(() => {});
        apiFetch<{ notifications: NotificationItem[] }>('/api/notifications')
          .then((n) => setNotifications(n.notifications || []))
          .catch(() => {});
      } catch (err) {
        if (err instanceof ApiError && err.code === 'ADMIN_IAM_REQUIRED') {
          showError(t(lang, 'iamNoticeBody'));
        } else {
          showError(err instanceof Error ? err.message : 'Unable to sync account.');
        }
        setModulesLoading(false);
      }
    },
    [lang, loadModules, showError]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (user) {
        void testConnection();
        await syncAuthAndClaims(user);
      } else {
        setClaims({ roleIds: [], perms: {} });
        setModules([]);
        setModulesLoading(false);
      }
    });
    return unsub;
  }, [syncAuthAndClaims]);

  const refreshClaims = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.getIdToken(true);
    await syncAuthAndClaims(auth.currentUser);
  };

  const handleSeed = async () => {
    try {
      await apiFetch('/api/admin/seed', { method: 'POST' });
      await refreshClaims();
      showNotice(t(lang, 'seedSuccess'));
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to seed defaults.');
    }
  };

  const perms = claims.perms || {};
  const isSuperAdmin = claims.roleIds?.includes('super_admin');
  const isNewHireOnly =
    !isSuperAdmin &&
    claims.roleIds?.includes('new_hire') &&
    claims.roleIds.every((r) => r === 'new_hire');
  const canViewEmployees = Boolean(perms.employees?.view);
  const canViewOrg = Boolean(perms.org?.view);
  const canViewUsers = Boolean(perms.users?.view);
  const canViewOnboarding = Boolean(perms.onboarding?.view);
  const canViewAttendance = Boolean(perms.attendance?.view);
  const canViewLeave = Boolean(perms.leave?.view);
  const canViewShifts = Boolean(perms.shifts?.view);
  const canViewHelpdesk = Boolean(perms.helpdesk?.view);
  const canViewBenefits = Boolean(perms.benefits?.view);
  const canViewAssets = Boolean(perms.assets?.view);
  const unreadNotifs = notifications.filter((n) => !n.read).length;

  // Enforce route guards
  useEffect(() => {
    if (!authReady || !fbUser || modulesLoading) return;
    if (isNewHireOnly) {
      if (route !== 'onboarding_me') {
        navigate('onboarding_me');
      }
      setLang('ar');
      return;
    }
    if ((route === 'onboarding' || route === 'onboarding_me') && !canViewOnboarding && !isSuperAdmin) {
      navigate('launcher');
    }
    if (route === 'attendance' && !canViewAttendance && !isSuperAdmin) {
      navigate('launcher');
    }
    if (route === 'leave' && !canViewLeave && !isSuperAdmin) {
      navigate('launcher');
    }
    if (route === 'shifts' && !canViewShifts && !isSuperAdmin) {
      navigate('launcher');
    }
    if (route === 'helpdesk' && !canViewHelpdesk && !isSuperAdmin) {
      navigate('launcher');
    }
    if (route === 'benefits' && !canViewBenefits && !isSuperAdmin) {
      navigate('launcher');
    }
    if (route === 'assets' && !canViewAssets && !isSuperAdmin) {
      navigate('launcher');
    }
    if (route === 'settings' && !canViewUsers && !isSuperAdmin) {
      navigate('launcher');
    }
  }, [authReady, fbUser, modulesLoading, isNewHireOnly, route, canViewOnboarding, canViewAttendance, canViewLeave, canViewShifts, canViewHelpdesk, canViewBenefits, canViewAssets, canViewUsers, isSuperAdmin, navigate]);

  const navItems: Array<{ key: RouteKey; label: string; icon: React.ComponentType<{ className?: string }>; visible: boolean }> = isNewHireOnly
    ? [{ key: 'onboarding_me', label: t(lang, 'navOnboarding'), icon: UserPlus, visible: true }]
    : [
        { key: 'launcher', label: t(lang, 'navLauncher'), icon: LayoutGrid, visible: true },
        { key: 'employees', label: t(lang, 'navEmployees'), icon: Users, visible: canViewEmployees || isSuperAdmin },
        { key: 'onboarding', label: t(lang, 'navOnboarding'), icon: UserPlus, visible: canViewOnboarding || isSuperAdmin },
        { key: 'attendance', label: t(lang, 'navAttendance'), icon: Clock, visible: canViewAttendance || isSuperAdmin },
        { key: 'leave', label: t(lang, 'navLeave'), icon: CalendarDays, visible: canViewLeave || isSuperAdmin },
        { key: 'shifts', label: lang === 'ar' ? 'الورديات والجدولة' : 'Shifts & Rosters', icon: CalendarRange, visible: canViewShifts || isSuperAdmin },
        { key: 'benefits', label: lang === 'ar' ? 'التعويضات والمزايا' : 'Comp & Benefits', icon: HeartHandshake, visible: canViewBenefits || isSuperAdmin },
        { key: 'assets', label: lang === 'ar' ? 'الأصول والعهد' : 'Assets & Custody', icon: Laptop, visible: canViewAssets || isSuperAdmin },
        { key: 'helpdesk', label: lang === 'ar' ? 'خدمات الموارد البشرية' : 'HR Helpdesk', icon: Headphones, visible: canViewHelpdesk || isSuperAdmin },
        { key: 'organization', label: t(lang, 'navOrg'), icon: Network, visible: canViewOrg || isSuperAdmin },
        { key: 'users', label: t(lang, 'navUsersRoles'), icon: ShieldCheck, visible: canViewUsers || isSuperAdmin },
        { key: 'webhooks', label: t(lang, 'navWebhooks'), icon: Webhook, visible: canViewUsers || isSuperAdmin },
        { key: 'audit', label: t(lang, 'navAudit'), icon: ScrollText, visible: canViewUsers || isSuperAdmin },
        { key: 'settings', label: lang === 'ar' ? 'الإعدادات' : 'Settings', icon: Settings, visible: canViewUsers || isSuperAdmin },
      ];

  const visibleNav = navItems.filter((n) => n.visible);
  const setRoute = navigate;

  // Public QR letter verification route (no auth required)
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/verify/')) {
    const parts = window.location.pathname.split('/').filter(Boolean);
    return <PublicLetterVerifyPage refNo={parts[1] || ''} code={parts[2] || ''} />;
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F8] flex items-center justify-center">
        <div className="text-sm text-[#64748B]">{t(lang, 'loading')}</div>
      </div>
    );
  }

  if (!fbUser) {
    return <AuthScreen lang={lang} onToggleLang={() => setLang((l) => (l === 'en' ? 'ar' : 'en'))} />;
  }

  return (
    <div className="min-h-screen bg-[#F4F6F8] flex overflow-x-hidden">
      {/* Desktop Sidebar & Tablet Collapsible Rail */}
      <aside
        className={`hidden md:flex flex-col bg-white border-e border-[#E2E8F0] shrink-0 transition-all duration-150 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-60'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#E2E8F0]">
          <button
            type="button"
            onClick={() => setRoute('launcher')}
            className="flex items-center gap-2.5 min-w-0"
          >
            {appSettings.logoUrl ? (
              <img
                src={appSettings.logoUrl}
                alt={lang === 'ar' ? appSettings.appNameAr : appSettings.appNameEn}
                className="w-8 h-8 rounded-lg object-cover border border-[#E2E8F0] shrink-0 bg-white"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#0F766E] text-white flex items-center justify-center font-semibold text-sm shrink-0">
                {(lang === 'ar' ? appSettings.appNameAr : appSettings.appNameEn || 'H').slice(0, 1).toUpperCase()}
              </div>
            )}
            {!sidebarCollapsed && (
              <span className="font-semibold text-[#0F172A] tracking-tight truncate">
                {lang === 'ar' ? appSettings.appNameAr || t(lang, 'appTitle') : appSettings.appNameEn || t(lang, 'appTitle')}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg hover:bg-slate-100 shrink-0"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = route === item.key;
            return (
              <button
                key={item.key}
                type="button"
                title={item.label}
                onClick={() => setRoute(item.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#CCFBF1] text-[#115E59]'
                    : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={() => signOut(auth)}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#64748B] hover:text-[#DC2626] hover:bg-red-50 transition-colors ${
              sidebarCollapsed ? 'justify-center px-0' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>{t(lang, 'signOut')}</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0 flex-1 max-w-md">
            {appSettings.logoUrl ? (
              <img
                src={appSettings.logoUrl}
                alt={lang === 'ar' ? appSettings.appNameAr : appSettings.appNameEn}
                className="w-8 h-8 rounded-lg object-cover border border-[#E2E8F0] shrink-0 md:hidden bg-white"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#0F766E] text-white flex items-center justify-center font-semibold text-sm shrink-0 md:hidden">
                {(lang === 'ar' ? appSettings.appNameAr : appSettings.appNameEn || 'H').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#64748B] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && globalSearch.trim()) {
                    setRoute('employees');
                  }
                }}
                placeholder={t(lang, 'searchEmployees')}
                className="w-full ps-9 pe-3 py-1.5 text-sm bg-[#F4F6F8] border border-transparent focus:border-[#0F766E] focus:bg-white rounded-lg outline-none transition-colors"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'en' ? 'ar' : 'en'))}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#0F172A] border border-[#E2E8F0] rounded-lg hover:bg-[#F8FAFC] whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-[#0F766E]" />
              <span className="hidden sm:inline">{lang === 'en' ? 'العربية' : 'EN'}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                aria-label={t(lang, 'notifications')}
                onClick={() => {
                  setShowNotifs((v) => !v);
                  setShowUserMenu(false);
                }}
                className="relative p-2 text-[#64748B] hover:text-[#0F172A] rounded-lg hover:bg-slate-100"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute top-1 end-1 w-2 h-2 rounded-full bg-[#DC2626]" />
                )}
              </button>
              {showNotifs && (
                <div className="absolute end-0 mt-2 w-72 bg-white border border-[#E2E8F0] rounded-xl p-4 z-40 shadow-sm space-y-2 max-h-80 overflow-y-auto">
                  <div className="text-xs font-semibold text-[#0F172A]">
                    {t(lang, 'notifications')}
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-[#64748B]">{t(lang, 'noNotifications')}</p>
                  ) : (
                    <div className="divide-y divide-[#E2E8F0]">
                      {notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
                            setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                            if (n.route?.startsWith('/onboarding/me')) setRoute('onboarding_me');
                            else if (n.route?.startsWith('/onboarding')) setRoute('onboarding');
                            else if (n.route?.startsWith('/leave')) {
                              setLeaveSub(pathToLeaveSub(n.route));
                              setRoute('leave');
                            } else if (n.route?.startsWith('/shifts')) {
                              setShiftsSub(pathToShiftsSub(n.route));
                              setRoute('shifts');
                            }
                            setShowNotifs(false);
                          }}
                          className={`w-full text-start py-2 space-y-0.5 ${n.read ? 'opacity-65' : ''}`}
                        >
                          <div className="text-xs font-medium text-[#0F172A]">
                            {lang === 'ar' ? n.titleAr : n.titleEn}
                          </div>
                          <div className="text-[11px] text-[#64748B]">
                            {lang === 'ar' ? n.bodyAr : n.bodyEn}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowUserMenu((v) => !v);
                  setShowNotifs(false);
                }}
                className="w-8 h-8 rounded-full bg-[#0F766E] text-white text-xs font-semibold flex items-center justify-center uppercase"
                aria-label="User menu"
              >
                {(fbUser.displayName || fbUser.email || 'U').slice(0, 1)}
              </button>
              {showUserMenu && (
                <div className="absolute end-0 mt-2 w-56 bg-white border border-[#E2E8F0] rounded-xl p-3 z-40 space-y-2 shadow-sm">
                  <div className="border-b border-[#E2E8F0] pb-2">
                    <div className="text-xs font-semibold text-[#0F172A] truncate">
                      {fbUser.displayName || fbUser.email}
                    </div>
                    <div className="text-[11px] text-[#64748B] truncate">{fbUser.email}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => signOut(auth)}
                    className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-[#DC2626] hover:bg-red-50 rounded-lg"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {t(lang, 'signOut')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Feedback Banners */}
        {errorBanner && (
          <div role="alert" className="mx-4 sm:mx-6 mt-4 bg-red-50 border border-red-200 text-[#DC2626] rounded-xl px-4 py-3 text-xs flex items-start justify-between gap-3">
            <span>{errorBanner}</span>
            <button type="button" onClick={() => setErrorBanner('')} className="shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {noticeToast && (
          <div role="status" className="mx-4 sm:mx-6 mt-4 bg-teal-50 border border-teal-200 text-[#115E59] rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-3">
            <span>{noticeToast}</span>
            <button type="button" onClick={() => setNoticeToast('')} className="shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Active View */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-[1440px] w-full mx-auto">
          {route === 'launcher' && (
            <LauncherView
              lang={lang}
              modules={modules}
              loading={modulesLoading}
              needsSeed={needsSeed}
              canSeed={isSuperAdmin || needsSeed}
              canEditModules={Boolean(perms.users?.edit) || isSuperAdmin}
              onNavigateInternal={(target) => {
                if (target === '/onboarding/me') {
                  setRoute('onboarding_me');
                } else if (target === '/onboarding' || target === 'onboarding') {
                  setRoute('onboarding');
                } else if (target.startsWith('/attendance')) {
                  setAttendanceSub(pathToAttendanceSub(target));
                  setRoute('attendance');
                } else if (target.startsWith('/leave')) {
                  setLeaveSub(pathToLeaveSub(target));
                  setRoute('leave');
                } else if (target.startsWith('/shifts')) {
                  setShiftsSub(pathToShiftsSub(target));
                  setRoute('shifts');
                } else if (target.startsWith('/helpdesk')) {
                  setRoute('helpdesk');
                } else if (target.startsWith('/benefits')) {
                  setRoute('benefits');
                } else if (target.startsWith('/assets')) {
                  setRoute('assets');
                } else if (target === 'employees' || target === 'organization' || target === 'users') {
                  setRoute(target);
                }
              }}
              onSeed={handleSeed}
              onModulesChanged={loadModules}
              onError={showError}
            />
          )}
          {route === 'employees' && (
            <EmployeesView
              lang={lang}
              canCreate={Boolean(perms.employees?.create) || isSuperAdmin}
              canEdit={Boolean(perms.employees?.edit) || isSuperAdmin}
              canExport={Boolean(perms.employees?.export) || isSuperAdmin}
              canPrivate={Boolean(perms.employees?.private) || isSuperAdmin}
              initialSearch={globalSearch}
              onError={showError}
              onNotice={showNotice}
            />
          )}
          {route === 'organization' && (
            <OrgView
              lang={lang}
              canCreate={Boolean(perms.org?.create) || isSuperAdmin}
              canEdit={Boolean(perms.org?.edit) || isSuperAdmin}
              onError={showError}
              onNotice={showNotice}
            />
          )}
          {route === 'users' && (
            <UsersRolesView
              lang={lang}
              canCreate={Boolean(perms.users?.create) || isSuperAdmin}
              canEdit={Boolean(perms.users?.edit) || isSuperAdmin}
              onClaimsMayHaveChanged={refreshClaims}
              onError={showError}
              onNotice={showNotice}
            />
          )}
          {route === 'webhooks' && (
            <WebhooksView
              lang={lang}
              canEdit={Boolean(perms.users?.edit) || isSuperAdmin}
              onError={showError}
              onNotice={showNotice}
            />
          )}
          {route === 'audit' && <AuditLogsView lang={lang} onError={showError} />}
          {route === 'settings' && (
            <SettingsView
              lang={lang}
              settings={appSettings}
              onSettingsSaved={(next) => {
                setAppSettings(next);
                applyAppTheme(next);
                void loadModules();
              }}
              onError={showError}
              onNotice={showNotice}
            />
          )}
          {(route === 'onboarding' || route === 'onboarding_me') && (
            <OnboardingModule
              lang={lang}
              claims={claims}
              isPortalOnly={route === 'onboarding_me' || isNewHireOnly}
              onError={showError}
              onNotice={showNotice}
            />
          )}
          {route === 'attendance' && (
            <AttendanceModule
              lang={lang}
              claims={claims}
              initialSubTab={attendanceSub}
              onSubTabChange={(sub: AttendanceSubTab) => {
                setAttendanceSub(sub);
                const p = sub === 'dashboard' ? '/attendance' : `/attendance/${sub}`;
                if (window.location.pathname !== p) {
                  window.history.pushState({}, '', p);
                }
              }}
              onError={showError}
              onNotice={showNotice}
            />
          )}
          {route === 'leave' && (
            <LeaveModule
              lang={lang}
              claims={claims}
              initialSubTab={leaveSub}
              onSubTabChange={(sub: LeaveSubTab) => {
                setLeaveSub(sub);
                const p = sub === 'dashboard' ? '/leave' : `/leave/${sub}`;
                if (window.location.pathname !== p) {
                  window.history.pushState({}, '', p);
                }
              }}
              onError={showError}
              onNotice={showNotice}
            />
          )}
          {route === 'shifts' && (
            claims?.perms?.shifts?.view || claims?.roleIds?.includes('super_admin') ? (
              <ShiftsModule
                lang={lang}
                isHr={Boolean(claims?.roleIds?.includes('super_admin') || claims?.roleIds?.includes('hr_manager') || claims?.perms?.shifts?.scope === 'all')}
                isManager={Boolean(claims?.perms?.shifts?.approve || claims?.perms?.shifts?.scope === 'dept' || claims?.perms?.shifts?.scope === 'team')}
                myEmpId={String(claims?.empId || '')}
                activeTab={shiftsSub}
                onSelectTab={(sub: ShiftsSubTab) => {
                  setShiftsSub(sub);
                  const p = sub === 'dashboard' ? '/shifts' : `/shifts/${sub}`;
                  if (window.location.pathname !== p) {
                    window.history.pushState({}, '', p);
                  }
                }}
                onBackToLauncher={() => setRoute('launcher')}
              />
            ) : (
              <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 text-center text-sm text-[#64748B]">
                {lang === 'ar' ? 'ليس لديك صلاحية للوصول إلى الورديات والجدولة.' : 'You do not have permission to access Shifts & Rosters.'}
              </div>
            )
          )}
          {route === 'helpdesk' && (
            claims?.perms?.helpdesk?.view || claims?.roleIds?.includes('super_admin') ? (
              <HelpdeskModule
                lang={lang}
                perms={claims?.perms || {}}
                roleIds={claims?.roleIds || []}
                onError={showError}
              />
            ) : (
              <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 text-center text-sm text-[#64748B]">
                {lang === 'ar' ? 'ليس لديك صلاحية للوصول إلى خدمات الموارد البشرية.' : 'You do not have permission to access HR Helpdesk.'}
              </div>
            )
          )}
          {route === 'benefits' && (
            claims?.perms?.benefits?.view || claims?.roleIds?.includes('super_admin') ? (
              <BenefitsModule
                lang={lang}
                perms={claims?.perms || {}}
                roleIds={claims?.roleIds || []}
                myEmpId={String(claims?.empId || '')}
                onError={showError}
              />
            ) : (
              <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 text-center text-sm text-[#64748B]">
                {lang === 'ar' ? 'ليس لديك صلاحية للوصول إلى التعويضات والمزايا.' : 'You do not have permission to access Compensation & Benefits.'}
              </div>
            )
          )}
          {route === 'assets' && (
            claims?.perms?.assets?.view || claims?.roleIds?.includes('super_admin') ? (
              <AssetsModule
                lang={lang}
                perms={claims?.perms || {}}
                roleIds={claims?.roleIds || []}
                myEmpId={String(claims?.empId || '')}
                onTabChange={(t: AssetsTab) => {
                  const p = t === 'dashboard' ? '/assets' : `/assets/${t}`;
                  if (window.location.pathname !== p) window.history.pushState({}, '', p);
                }}
                onError={showError}
              />
            ) : (
              <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 text-center text-sm text-[#64748B]">
                {lang === 'ar' ? 'ليس لديك صلاحية للوصول إلى الأصول والعهد.' : 'You do not have permission to access Assets & Custody.'}
              </div>
            )
          )}
        </main>
      </div>

      {/* Phone Bottom Tab Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-[#E2E8F0] flex items-center justify-around px-1 py-1 z-30">
        {visibleNav.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = route === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setRoute(item.key)}
              className={`flex flex-col items-center justify-center gap-0.5 min-w-[56px] min-h-[44px] rounded-lg text-[10px] font-medium transition-colors ${
                active ? 'text-[#0F766E]' : 'text-[#64748B]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[64px]">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HrMainApp />
    </ErrorBoundary>
  );
}
