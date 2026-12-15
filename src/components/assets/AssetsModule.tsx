import { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  BarChart3,
  Boxes,
  Car,
  ClipboardCheck,
  CreditCard,
  Hammer,
  Inbox,
  Laptop,
  LayoutDashboard,
  ListChecks,
  RotateCcw,
  Settings,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type { PermissionMap } from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';
import {
  AssetsCribPage,
  AssetsCustodyPage,
  AssetsDashboard,
  AssetsMyPage,
  AssetsRegisterPage,
  AssetsRequestsPage,
} from './AssetsCorePages.tsx';
import {
  AssetsAuditsPage,
  AssetsBadgesPage,
  AssetsClearancePage,
  AssetsIncidentsPage,
  AssetsMaintenancePage,
  AssetsReportsPage,
  AssetsSettingsPage,
  AssetsStoresPage,
} from './AssetsOpsPages.tsx';

export type AssetsTab =
  | 'dashboard'
  | 'register'
  | 'laptops'
  | 'phones'
  | 'badges'
  | 'tools'
  | 'vehicles'
  | 'stores'
  | 'custody'
  | 'requests'
  | 'clearance'
  | 'incidents'
  | 'maintenance'
  | 'audits'
  | 'reports'
  | 'settings'
  | 'my'
  | 'crib';

export function AssetsModule({
  lang,
  perms,
  roleIds = [],
  myEmpId = '',
  initialTab = 'dashboard',
  onTabChange,
  onError,
}: {
  lang: Lang;
  perms: PermissionMap;
  roleIds?: string[];
  myEmpId?: string;
  initialTab?: AssetsTab;
  onTabChange?: (tab: AssetsTab) => void;
  onError: (msg: string) => void;
}) {
  const isSuper = roleIds.includes('super_admin');
  const isHr = isSuper || roleIds.includes('hr_manager');
  const ap = perms?.assets || { view: false, create: false, edit: false, approve: false, export: false, scope: 'own' };
  const isOwnOnly = !isSuper && !isHr && ap.scope === 'own' && !ap.edit && !ap.approve;

  const [tab, setTabState] = useState<AssetsTab>(isOwnOnly && initialTab === 'dashboard' ? 'my' : initialTab);
  const [siteId, setSiteId] = useState('');
  const [bootstrap, setBootstrap] = useState<Record<string, any> | null>(null);

  const setTab = (next: AssetsTab) => {
    setTabState(next);
    if (onTabChange) onTabChange(next);
  };

  const loadBootstrap = useCallback(async () => {
    try {
      const qs = siteId ? `?siteId=${encodeURIComponent(siteId)}` : '';
      const r = await apiFetch<Record<string, any>>(`/api/assets/bootstrap${qs}`);
      setBootstrap(r);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load Assets module');
    }
  }, [siteId, onError]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const tabs: Array<{ id: AssetsTab; en: string; ar: string; icon: React.ComponentType<{ className?: string }>; show: boolean }> = [
    { id: 'dashboard', en: 'Dashboard', ar: 'لوحة التحكم', icon: LayoutDashboard, show: !isOwnOnly },
    { id: 'register', en: 'Register', ar: 'السجل', icon: ListChecks, show: !isOwnOnly },
    { id: 'laptops', en: 'Laptops', ar: 'اللابتوب', icon: Laptop, show: !isOwnOnly },
    { id: 'phones', en: 'Phones/SIM', ar: 'الهواتف', icon: Smartphone, show: !isOwnOnly },
    { id: 'badges', en: 'Badges', ar: 'الشارات', icon: CreditCard, show: !isOwnOnly },
    { id: 'tools', en: 'Tools', ar: 'الأدوات', icon: Hammer, show: !isOwnOnly },
    { id: 'vehicles', en: 'Vehicles', ar: 'المركبات', icon: Car, show: !isOwnOnly },
    { id: 'stores', en: 'Stores/PPE', ar: 'المخازن', icon: Boxes, show: !isOwnOnly },
    { id: 'custody', en: 'Custody', ar: 'العهد', icon: RotateCcw, show: !isOwnOnly },
    { id: 'crib', en: 'Tool Crib', ar: 'كشك الأدوات', icon: Wrench, show: !isOwnOnly },
    { id: 'requests', en: 'Requests', ar: 'الطلبات', icon: Inbox, show: true },
    { id: 'clearance', en: 'Clearance', ar: 'إخلاء طرف', icon: ShieldCheck, show: !isOwnOnly },
    { id: 'incidents', en: 'Incidents', ar: 'البلاغات', icon: AlertOctagon, show: !isOwnOnly },
    { id: 'maintenance', en: 'Maintenance', ar: 'الصيانة', icon: ClipboardCheck, show: !isOwnOnly },
    { id: 'audits', en: 'Audits', ar: 'الجرد', icon: ClipboardCheck, show: !isOwnOnly },
    { id: 'reports', en: 'Reports', ar: 'التقارير', icon: BarChart3, show: !isOwnOnly },
    { id: 'my', en: 'My Custody', ar: 'عهدي', icon: UserCheck, show: true },
    { id: 'settings', en: 'Settings', ar: 'الإعدادات', icon: Settings, show: isSuper || isHr },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
          {lang === 'ar' ? 'الأصول والعهد' : 'Assets & Custody'}
        </h1>
        <p className="text-xs text-[#64748B]">
          {lang === 'ar'
            ? 'إدارة الأجهزة والأدوات والشارات والمركبات ومخزون السلامة وتسليم العهد وإخلاء الطرف'
            : 'IT, phones, SIMs, badges, tools, vehicles, PPE stock, custody receipts, tool crib & clearances'}
        </p>
      </div>

      {/* Responsive multi-line wrapped navigation (no horizontal scrollbar) */}
      <div className="flex flex-wrap items-center gap-1.5 pb-1 border-b border-[#E2E8F0]">
        {tabs.filter((t) => t.show).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[40px] shrink-0 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors ${
                active
                  ? 'border-[#B45309] text-[#B45309] bg-amber-50/60'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A] hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? t.ar : t.en}</span>
            </button>
          );
        })}
      </div>

      {tab === 'dashboard' && <AssetsDashboard lang={lang} bootstrap={bootstrap} siteId={siteId} onSiteChange={setSiteId} onOpenTab={(t) => setTab(t as AssetsTab)} onRefresh={() => void loadBootstrap()} canSeed={isSuper || isHr} onError={onError} />}
      {tab === 'register' && <AssetsRegisterPage lang={lang} bootstrap={bootstrap} onError={onError} />}
      {tab === 'laptops' && <AssetsRegisterPage lang={lang} bootstrap={bootstrap} categoryFilter="cat_laptop" titleEn="Laptops & IT" titleAr="أجهزة اللابتوب وتقنية المعلومات" onError={onError} />}
      {tab === 'phones' && <AssetsRegisterPage lang={lang} bootstrap={bootstrap} categoryFilter="cat_phone" titleEn="Phones & SIM Cards" titleAr="الهواتف وشرائح الاتصال" onError={onError} />}
      {tab === 'tools' && <AssetsRegisterPage lang={lang} bootstrap={bootstrap} categoryFilter="cat_tool" titleEn="Tools & Instruments" titleAr="الأدوات وأجهزة القياس" onError={onError} />}
      {tab === 'vehicles' && <AssetsRegisterPage lang={lang} bootstrap={bootstrap} categoryFilter="cat_vehicle" titleEn="Vehicles & Fuel Cards" titleAr="سيارات الشركة وبطاقات الوقود" onError={onError} />}
      {tab === 'badges' && <AssetsBadgesPage lang={lang} bootstrap={bootstrap} onError={onError} />}
      {tab === 'stores' && <AssetsStoresPage lang={lang} onError={onError} />}
      {tab === 'custody' && <AssetsCustodyPage lang={lang} bootstrap={bootstrap} onError={onError} />}
      {tab === 'crib' && <AssetsCribPage lang={lang} onError={onError} />}
      {tab === 'requests' && <AssetsRequestsPage lang={lang} bootstrap={bootstrap} onError={onError} />}
      {tab === 'clearance' && <AssetsClearancePage lang={lang} onError={onError} />}
      {tab === 'incidents' && <AssetsIncidentsPage lang={lang} onError={onError} />}
      {tab === 'maintenance' && <AssetsMaintenancePage lang={lang} onError={onError} />}
      {tab === 'audits' && <AssetsAuditsPage lang={lang} onError={onError} />}
      {tab === 'reports' && <AssetsReportsPage lang={lang} onError={onError} />}
      {tab === 'my' && <AssetsMyPage lang={lang} myEmpId={myEmpId} bootstrap={bootstrap} onError={onError} />}
      {tab === 'settings' && <AssetsSettingsPage lang={lang} bootstrap={bootstrap} onRefresh={() => void loadBootstrap()} onError={onError} />}
    </div>
  );
}
