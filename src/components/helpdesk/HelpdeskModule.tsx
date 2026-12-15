import { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Database,
  FileText,
  Headphones,
  Inbox,
  LayoutDashboard,
  Plus,
  Settings,
  ShieldAlert,
  UserPlus,
  Wrench,
} from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type { PermissionMap } from '../../types.ts';
import { HelpdeskDashboard, HelpdeskMyRequests, HelpdeskNewRequest } from './HelpdeskCorePages.tsx';
import { HelpdeskAgentQueue, HelpdeskLettersPage, HelpdeskServicesPage } from './HelpdeskOpsPages.tsx';
import {
  HelpdeskKbPage,
  HelpdeskReportsPage,
  HelpdeskSettingsPage,
  HelpdeskSiteDeskPage,
} from './HelpdeskAdminPages.tsx';

type HelpTab =
  | 'dashboard'
  | 'new'
  | 'my'
  | 'tickets'
  | 'letters'
  | 'services'
  | 'data-changes'
  | 'grievances'
  | 'kb'
  | 'site-desk'
  | 'reports'
  | 'settings';

export function HelpdeskModule({
  lang,
  perms,
  roleIds = [],
  onError,
}: {
  lang: Lang;
  perms: PermissionMap;
  roleIds?: string[];
  onError: (msg: string) => void;
}) {
  const [tab, setTab] = useState<HelpTab>('dashboard');

  const isSuperOrHr = roleIds.includes('super_admin') || roleIds.includes('hr_manager');
  const hp = perms?.helpdesk || { view: false, create: false, edit: false, approve: false, export: false, scope: 'own' };
  const isAgent = isSuperOrHr || hp.scope === 'all';
  const canEdit = isSuperOrHr || Boolean(hp.edit);
  const canApprove = isSuperOrHr || Boolean(hp.approve);
  const canConfidential = isSuperOrHr || Boolean(hp.confidential);
  const canSalary = isSuperOrHr || Boolean(hp.salary);
  const canSiteDesk = isSuperOrHr || hp.scope === 'team' || roleIds.includes('foreman') || roleIds.includes('site_hr_desk') || isAgent;

  const tabs: { id: HelpTab; en: string; ar: string; icon: React.ComponentType<{ className?: string }>; show: boolean }[] = [
    { id: 'dashboard', en: 'Dashboard', ar: 'لوحة التحكم', icon: LayoutDashboard, show: true },
    { id: 'new', en: 'New Request', ar: 'طلب جديد', icon: Plus, show: true },
    { id: 'my', en: 'My Requests', ar: 'طلباتي', icon: Inbox, show: true },
    { id: 'tickets', en: 'Agent Queue', ar: 'صندوق التذاكر', icon: Headphones, show: isAgent },
    { id: 'letters', en: 'Letters', ar: 'الخطابات', icon: FileText, show: true },
    { id: 'services', en: 'Services', ar: 'الخدمات', icon: Wrench, show: true },
    { id: 'data-changes', en: 'Data Changes', ar: 'تعديل البيانات', icon: Database, show: isAgent },
    { id: 'grievances', en: 'Grievances', ar: 'الشكاوى السرية', icon: ShieldAlert, show: canConfidential },
    { id: 'kb', en: 'KB & Notices', ar: 'المعرفة والتعاميم', icon: BookOpen, show: true },
    { id: 'site-desk', en: 'Site HR Desk', ar: 'مكتب الموقع', icon: UserPlus, show: canSiteDesk },
    { id: 'reports', en: 'Reports', ar: 'التقارير', icon: BarChart3, show: isAgent || Boolean(hp.export) },
    { id: 'settings', en: 'Settings', ar: 'الإعدادات', icon: Settings, show: canEdit },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
            {lang === 'ar' ? 'خدمات الموارد البشرية (Helpdesk)' : 'HR Helpdesk'}
          </h1>
          <p className="text-xs text-[#64748B]">
            {lang === 'ar'
              ? 'التذاكر والخطابات الرسمية وطلبات المواقع والشكاوى السرية'
              : 'Employee tickets, official letters with QR verify, site services & confidential grievances'}
          </p>
        </div>
      </div>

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
                  ? 'border-[#0F766E] text-[#0F766E] bg-teal-50/40'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A] hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? t.ar : t.en}</span>
            </button>
          );
        })}
      </div>

      {tab === 'dashboard' && <HelpdeskDashboard lang={lang} onOpenTab={(next) => setTab(next as HelpTab)} />}
      {tab === 'new' && <HelpdeskNewRequest lang={lang} onCreated={() => setTab('my')} onError={onError} />}
      {tab === 'my' && <HelpdeskMyRequests lang={lang} onError={onError} />}
      {tab === 'tickets' && <HelpdeskAgentQueue lang={lang} canEdit={canEdit} canApprove={canApprove} onError={onError} />}
      {tab === 'letters' && <HelpdeskLettersPage lang={lang} canApprove={canApprove} canSalary={canSalary} onError={onError} />}
      {tab === 'services' && <HelpdeskServicesPage lang={lang} onCreated={() => setTab('my')} onError={onError} />}
      {tab === 'data-changes' && (
        <HelpdeskAgentQueue lang={lang} filterKind="DATA_CHANGE" canEdit={canEdit} canApprove={canApprove} onError={onError} />
      )}
      {tab === 'grievances' && (
        <HelpdeskAgentQueue lang={lang} filterKind="GRIEVANCE" canEdit={canConfidential} canApprove={canConfidential} onError={onError} />
      )}
      {tab === 'kb' && <HelpdeskKbPage lang={lang} />}
      {tab === 'site-desk' && <HelpdeskSiteDeskPage lang={lang} onError={onError} />}
      {tab === 'reports' && <HelpdeskReportsPage lang={lang} />}
      {tab === 'settings' && <HelpdeskSettingsPage lang={lang} onError={onError} />}
    </div>
  );
}
