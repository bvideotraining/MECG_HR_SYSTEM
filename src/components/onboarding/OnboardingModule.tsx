import { useState, useEffect, useCallback } from 'react';
import type { Lang } from '../../i18n.ts';
import type {
  Employee,
  OnboardingDocType,
  OnboardingPolicy,
  OnboardingAssetCategory,
  OnboardingContractTemplate,
  OnboardingSettings,
  OnboardingTemplate,
  UserClaims,
} from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';
import { OnboardingDashboard } from './OnboardingDashboard.tsx';
import { OnboardingCases } from './OnboardingCases.tsx';
import { OnboardingTemplates } from './OnboardingTemplates.tsx';
import { OnboardingDocs } from './OnboardingDocs.tsx';
import { OnboardingContractsPolicies } from './OnboardingContractsPolicies.tsx';
import {
  OnboardingAssetsView,
  OnboardingHandoffsView,
  OnboardingOrientationView,
} from './OnboardingAssetsHandoffsOrientation.tsx';
import {
  OnboardingProbationView,
  OnboardingSettingsView,
} from './OnboardingProbationSettings.tsx';
import { PreboardingPortal } from './PreboardingPortal.tsx';

type SubTab =
  | 'dashboard'
  | 'cases'
  | 'templates'
  | 'docs'
  | 'contracts'
  | 'assets'
  | 'handoffs'
  | 'orientation'
  | 'probation'
  | 'settings'
  | 'portal';

interface OnboardingModuleProps {
  lang: Lang;
  claims: UserClaims;
  isPortalOnly?: boolean;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function OnboardingModule({
  lang,
  claims,
  isPortalOnly = false,
  onError,
  onNotice,
}: OnboardingModuleProps) {
  const isSuperAdmin = claims.roleIds?.includes('super_admin');
  const obPerm = claims.perms?.onboarding;
  const scope = isSuperAdmin ? 'all' : obPerm?.scope || 'own';
  const canCreate = isSuperAdmin || Boolean(obPerm?.create);
  const canEdit = isSuperAdmin || Boolean(obPerm?.edit);
  const canApprove = isSuperAdmin || Boolean(obPerm?.approve);
  const isStaff = isSuperAdmin || scope === 'all' || scope === 'dept' || scope === 'team';

  const [activeTab, setActiveTab] = useState<SubTab>(isPortalOnly || !isStaff ? 'portal' : 'dashboard');
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [templates, setTemplates] = useState<OnboardingTemplate[]>([]);
  const [docTypes, setDocTypes] = useState<OnboardingDocType[]>([]);
  const [policies, setPolicies] = useState<OnboardingPolicy[]>([]);
  const [assetCategories, setAssetCategories] = useState<OnboardingAssetCategory[]>([]);
  const [contractTemplates, setContractTemplates] = useState<OnboardingContractTemplate[]>([]);
  const [settings, setSettings] = useState<OnboardingSettings>({
    probationDays: [30, 60, 90],
    taskDueReminderDays: 2,
    licenceExpiryReminderDays: 30,
    autoActivateOnStartDate: true,
  });

  const loadMetadata = useCallback(async () => {
    if (isPortalOnly || !isStaff) return;
    try {
      const [settingsRes, tplRes, empRes] = await Promise.all([
        apiFetch<{
          settings: OnboardingSettings;
          docTypes: OnboardingDocType[];
          policies: OnboardingPolicy[];
          assetCategories: OnboardingAssetCategory[];
          contractTemplates: OnboardingContractTemplate[];
        }>('/api/onboarding/settings'),
        apiFetch<{ templates: OnboardingTemplate[] }>('/api/onboarding/templates'),
        apiFetch<{ employees: Employee[] }>('/api/employees').catch(() => ({ employees: [] })),
      ]);
      if (settingsRes.settings) setSettings(settingsRes.settings);
      setDocTypes(settingsRes.docTypes || []);
      setPolicies(settingsRes.policies || []);
      setAssetCategories(settingsRes.assetCategories || []);
      setContractTemplates(settingsRes.contractTemplates || []);
      setTemplates(tplRes.templates || []);
      setEmployees(empRes.employees || []);
    } catch {
      // Non-fatal; individual tabs surface specific errors
    }
  }, [isPortalOnly, isStaff]);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  if (isPortalOnly || !isStaff) {
    return <PreboardingPortal lang={lang} onError={onError} onNotice={onNotice} />;
  }

  const tabs: Array<{ key: SubTab; en: string; ar: string }> = [
    { key: 'dashboard', en: 'Dashboard', ar: 'لوحة التحكم' },
    { key: 'cases', en: 'Cases', ar: 'الحالات' },
    { key: 'templates', en: 'Templates', ar: 'القوالب' },
    { key: 'docs', en: 'Documents', ar: 'المستندات' },
    { key: 'contracts', en: 'Contracts & Policies', ar: 'العقود والسياسات' },
    { key: 'assets', en: 'Assets', ar: 'العهد' },
    { key: 'handoffs', en: 'Handoffs', ar: 'التسليم للوحدات' },
    { key: 'orientation', en: 'Orientation', ar: 'التعريف' },
    { key: 'probation', en: 'Probation', ar: 'فترة التجربة' },
    { key: 'settings', en: 'Settings', ar: 'الإعدادات' },
    { key: 'portal', en: 'My Portal', ar: 'بوابتي' },
  ];

  const openCase = (caseId: string) => {
    setSelectedCaseId(caseId);
    setActiveTab('cases');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
          {lang === 'ar' ? 'التهيئة الوظيفية (Onboarding)' : 'Onboarding'}
        </h1>
        <p className="text-sm text-[#64748B] mt-0.5">
          {lang === 'ar'
            ? 'إدارة رحلة الموظف الجديد من التعاقد حتى اجتياز فترة التجربة.'
            : 'Manage new hire checklists, documents, contracts, assets, orientation, and probation.'}
        </p>
      </div>

      <div className="border-b border-[#E2E8F0]">
        <div className="flex flex-wrap gap-1">
          {tabs.map((tb) => {
            const active = activeTab === tb.key;
            return (
              <button
                key={tb.key}
                type="button"
                onClick={() => setActiveTab(tb.key)}
                className={`px-3.5 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap min-h-[44px] ${
                  active
                    ? 'border-[#0F766E] text-[#0F766E]'
                    : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {lang === 'ar' ? tb.ar : tb.en}
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === 'dashboard' && (
        <OnboardingDashboard
          lang={lang}
          employees={employees}
          onOpenCase={openCase}
          onError={onError}
        />
      )}
      {activeTab === 'cases' && (
        <OnboardingCases
          lang={lang}
          canCreate={canCreate}
          canEdit={canEdit}
          canApprove={canApprove}
          employees={employees}
          templates={templates}
          docTypes={docTypes}
          contractTemplates={contractTemplates}
          assetCategories={assetCategories}
          selectedCaseId={selectedCaseId}
          onSelectCase={setSelectedCaseId}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'templates' && (
        <OnboardingTemplates
          lang={lang}
          canEdit={canEdit}
          docTypes={docTypes}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'docs' && (
        <OnboardingDocs
          lang={lang}
          canApprove={canApprove}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'contracts' && (
        <OnboardingContractsPolicies
          lang={lang}
          policies={policies}
          onError={onError}
        />
      )}
      {activeTab === 'assets' && (
        <OnboardingAssetsView
          lang={lang}
          canEdit={canEdit}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'handoffs' && (
        <OnboardingHandoffsView
          lang={lang}
          canEdit={canEdit}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'orientation' && (
        <OnboardingOrientationView lang={lang} onError={onError} />
      )}
      {activeTab === 'probation' && (
        <OnboardingProbationView
          lang={lang}
          canApprove={canApprove}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'settings' && (
        <OnboardingSettingsView
          lang={lang}
          canEdit={canEdit}
          settings={settings}
          docTypes={docTypes}
          policies={policies}
          assetCategories={assetCategories}
          contractTemplates={contractTemplates}
          onReload={loadMetadata}
          onError={onError}
          onNotice={onNotice}
        />
      )}
      {activeTab === 'portal' && (
        <PreboardingPortal lang={lang} onError={onError} onNotice={onNotice} />
      )}
    </div>
  );
}
