import { useState } from 'react';
import {
  Award,
  BarChart3,
  Calculator,
  CheckSquare,
  Clock,
  FileSpreadsheet,
  Gift,
  HeartPulse,
  Layers,
  LayoutDashboard,
  ListChecks,
  Settings,
  ShieldCheck,
  Wallet,
  Hammer,
} from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type { PermissionMap } from '../../types.ts';
import {
  BenefitsComponentsPage,
  BenefitsDashboard,
  BenefitsGradesPage,
  BenefitsPackagesPage,
  BenefitsRateCardsPage,
} from './BenefitsCorePages.tsx';
import {
  BenefitsApprovalsPage,
  BenefitsBonusesPage,
  BenefitsMedicalPage,
  BenefitsOvertimeAndPlansPage,
  BenefitsSocialInsurancePage,
} from './BenefitsInsuranceAndPayPages.tsx';
import {
  BenefitsBudgetsPage,
  BenefitsReportsPage,
  BenefitsSettingsPage,
  BenefitsStatementPage,
} from './BenefitsRewardsAndAdminPages.tsx';

type BenTab =
  | 'dashboard'
  | 'grades'
  | 'components'
  | 'rate-cards'
  | 'packages'
  | 'approvals'
  | 'bonuses'
  | 'social'
  | 'medical'
  | 'plans'
  | 'overtime'
  | 'statement'
  | 'budgets'
  | 'reports'
  | 'settings';

export function BenefitsModule({
  lang,
  perms,
  roleIds = [],
  myEmpId = '',
  onError,
}: {
  lang: Lang;
  perms: PermissionMap;
  roleIds?: string[];
  myEmpId?: string;
  onError: (msg: string) => void;
}) {
  const isSuper = roleIds.includes('super_admin');
  const isHrMgr = roleIds.includes('hr_manager');
  const isExec = isSuper || roleIds.includes('finance_approver') || roleIds.includes('gm_ceo');
  const bp = perms?.benefits || { view: false, create: false, edit: false, approve: false, export: false, scope: 'own' };
  const canSalary = isSuper || isHrMgr || isExec || roleIds.includes('payroll_officer') || Boolean(bp.salary);
  const canInsurance = canSalary || Boolean(bp.insurance);
  const canEdit = isSuper || isHrMgr || Boolean(bp.edit);
  const canPropose = isSuper || isHrMgr || Boolean(bp.create);
  const isOwnOnly = !canSalary && !canInsurance && !canPropose && bp.scope === 'own';

  const [tab, setTab] = useState<BenTab>(isOwnOnly ? 'statement' : 'dashboard');

  const tabs: { id: BenTab; en: string; ar: string; icon: React.ComponentType<{ className?: string }>; show: boolean }[] = [
    { id: 'dashboard', en: 'Dashboard', ar: 'لوحة التحكم', icon: LayoutDashboard, show: !isOwnOnly },
    { id: 'grades', en: 'Grades', ar: 'الدرجات', icon: Layers, show: !isOwnOnly },
    { id: 'components', en: 'Components', ar: 'المكونات', icon: ListChecks, show: !isOwnOnly },
    { id: 'rate-cards', en: 'Rate Cards', ar: 'أجور اليومية', icon: Hammer, show: !isOwnOnly },
    { id: 'packages', en: 'Packages', ar: 'الباقات', icon: Wallet, show: canSalary },
    { id: 'approvals', en: 'Approvals', ar: 'الموافقات', icon: CheckSquare, show: canPropose || isExec || canSalary },
    { id: 'bonuses', en: 'Bonuses', ar: 'المكافآت', icon: Award, show: canSalary || isExec },
    { id: 'social', en: 'Social Ins.', ar: 'التأمين الاجتماعي', icon: ShieldCheck, show: canInsurance },
    { id: 'medical', en: 'Medical Ins.', ar: 'التأمين الطبي', icon: HeartPulse, show: canInsurance },
    { id: 'plans', en: 'Non-Cash', ar: 'مزايا غير نقدية', icon: Gift, show: !isOwnOnly },
    { id: 'overtime', en: 'Overtime', ar: 'الإضافي', icon: Clock, show: !isOwnOnly },
    { id: 'statement', en: 'Rewards Statement', ar: 'كشف المكافآت', icon: FileSpreadsheet, show: true },
    { id: 'budgets', en: 'Budgets', ar: 'الميزانية', icon: Calculator, show: canSalary || isExec },
    { id: 'reports', en: 'Reports & Log', ar: 'التقارير', icon: BarChart3, show: canSalary || Boolean(bp.export) },
    { id: 'settings', en: 'Settings', ar: 'الإعدادات', icon: Settings, show: canEdit },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
          {lang === 'ar' ? 'التعويضات والمزايا' : 'Compensation & Benefits'}
        </h1>
        <p className="text-xs text-[#64748B]">
          {lang === 'ar'
            ? 'نطاقات الرواتب والباقات المؤرخة والتأمينات الاجتماعية والطبية وسياسات الإضافي وكشف المكافآت'
            : 'Pay bands, effective-dated packages, social & medical insurance, overtime policies & Total Rewards'}
        </p>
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

      {tab === 'dashboard' && <BenefitsDashboard lang={lang} onOpenTab={(n) => setTab(n as BenTab)} />}
      {tab === 'grades' && <BenefitsGradesPage lang={lang} canEdit={canEdit} />}
      {tab === 'components' && <BenefitsComponentsPage lang={lang} />}
      {tab === 'rate-cards' && <BenefitsRateCardsPage lang={lang} canEdit={canEdit} />}
      {tab === 'packages' && <BenefitsPackagesPage lang={lang} canEdit={canEdit} onError={onError} />}
      {tab === 'approvals' && <BenefitsApprovalsPage lang={lang} canPropose={canPropose} canExecApprove={isExec} onError={onError} />}
      {tab === 'bonuses' && <BenefitsBonusesPage lang={lang} canApprove={isExec || isHrMgr} />}
      {tab === 'social' && <BenefitsSocialInsurancePage lang={lang} onError={onError} />}
      {tab === 'medical' && <BenefitsMedicalPage lang={lang} onError={onError} />}
      {tab === 'plans' && <BenefitsOvertimeAndPlansPage lang={lang} mode="plans" />}
      {tab === 'overtime' && <BenefitsOvertimeAndPlansPage lang={lang} mode="overtime" />}
      {tab === 'statement' && <BenefitsStatementPage lang={lang} defaultEmpId={myEmpId} canSalary={canSalary} onError={onError} />}
      {tab === 'budgets' && <BenefitsBudgetsPage lang={lang} />}
      {tab === 'reports' && <BenefitsReportsPage lang={lang} canSalary={canSalary} />}
      {tab === 'settings' && <BenefitsSettingsPage lang={lang} onError={onError} />}
    </div>
  );
}
