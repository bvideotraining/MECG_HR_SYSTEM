import { useState, useEffect, useCallback, type FormEvent } from 'react';
import {
  Plus,
  ArrowLeft,
  CheckCircle2,
  Circle,
  ShieldAlert,
  PauseCircle,
  XCircle,
  ArrowRight,
  FileSignature,
  Printer,
  X,
} from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type {
  Employee,
  OnboardingCase,
  OnboardingTask,
  OnboardingDoc,
  OnboardingDocType,
  OnboardingContract,
  OnboardingContractTemplate,
  OnboardingAsset,
  OnboardingAssetCategory,
  OnboardingScheduleItem,
  OnboardingCheckin,
  OnboardingTemplate,
  OnboardingLocation,
  OnboardingCaseStatus,
} from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';
import { STAGE_LABELS, DOC_STATUS_LABELS, ASSET_STATUS_LABELS, NEXT_STAGE_MAP, labelOf } from './helpers.ts';

interface CaseDetailPayload {
  caseData: OnboardingCase;
  employee: Employee | null;
  tasks: OnboardingTask[];
  docs: OnboardingDoc[];
  contracts: OnboardingContract[];
  assets: OnboardingAsset[];
  schedule: OnboardingScheduleItem[];
  checkins: OnboardingCheckin[];
}

interface OnboardingCasesProps {
  lang: Lang;
  canCreate: boolean;
  canEdit: boolean;
  canApprove: boolean;
  employees: Employee[];
  templates: OnboardingTemplate[];
  docTypes: OnboardingDocType[];
  contractTemplates: OnboardingContractTemplate[];
  assetCategories: OnboardingAssetCategory[];
  selectedCaseId: string;
  onSelectCase: (id: string) => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

type DetailTab = 'overview' | 'tasks' | 'docs' | 'contract' | 'assets' | 'orientation' | 'probation';

export function OnboardingCases({
  lang,
  canCreate,
  canEdit,
  canApprove,
  employees,
  templates,
  docTypes,
  contractTemplates,
  assetCategories,
  selectedCaseId,
  onSelectCase,
  onError,
  onNotice,
}: OnboardingCasesProps) {
  const [cases, setCases] = useState<OnboardingCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<CaseDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [tab, setTab] = useState<DetailTab>('overview');
  const [showNew, setShowNew] = useState(false);
  const [newForm, setNewForm] = useState({
    empId: '',
    startDate: new Date().toISOString().slice(0, 10),
    location: 'OFFICE' as OnboardingLocation,
    projectOrSite: 'Head Office',
    templateId: '',
    buddyId: '',
  });
  const [reasonModal, setReasonModal] = useState<{ status: 'ON_HOLD' | 'CANCELLED' } | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [newAsset, setNewAsset] = useState({ categoryId: '', itemName: '', serialNo: '', condition: 'New', size: '' });
  const [newSched, setNewSched] = useState({ titleEn: '', titleAr: '', date: '', time: '09:00', placeOrSite: '', host: '', mandatory: true });

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ cases: OnboardingCase[] }>('/api/onboarding/cases');
      setCases(res.cases || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load onboarding cases.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    try {
      const res = await apiFetch<CaseDetailPayload>(`/api/onboarding/cases/${id}`);
      setDetail(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load case detail.');
    } finally {
      setDetailLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (selectedCaseId) void loadDetail(selectedCaseId);
    else setDetail(null);
  }, [selectedCaseId, loadDetail]);

  const handleCreateCase = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch<OnboardingCase>('/api/onboarding/cases', {
        method: 'POST',
        body: JSON.stringify(newForm),
      });
      setShowNew(false);
      onNotice(lang === 'ar' ? 'تم إنشاء حالة التهيئة.' : 'Onboarding case created.');
      await loadList();
      onSelectCase(created.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create case.');
    }
  };

  const handleStageChange = async (status: OnboardingCaseStatus, reason = '') => {
    if (!detail) return;
    try {
      await apiFetch(`/api/onboarding/cases/${detail.caseData.id}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reason }),
      });
      setReasonModal(null);
      setReasonText('');
      onNotice(lang === 'ar' ? 'تم تحديث المرحلة.' : `Stage updated to ${status}.`);
      await Promise.all([loadList(), loadDetail(detail.caseData.id)]);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Stage transition blocked.');
    }
  };

  const handleToggleTask = async (task: OnboardingTask) => {
    if (!detail) return;
    try {
      await apiFetch(`/api/onboarding/tasks/${task.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ status: task.status === 'DONE' ? 'PENDING' : 'DONE' }),
      });
      await Promise.all([loadList(), loadDetail(detail.caseData.id)]);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update task.');
    }
  };

  const handleGenerateContract = async (templateId = '') => {
    if (!detail) return;
    try {
      await apiFetch(`/api/onboarding/contracts/${detail.caseData.id}/generate`, {
        method: 'POST',
        body: JSON.stringify({ templateId }),
      });
      onNotice(lang === 'ar' ? 'تم إنشاء العقد وإرساله للموظف.' : 'Contract generated and sent.');
      await loadDetail(detail.caseData.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to generate contract.');
    }
  };

  const handleAddAsset = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    try {
      await apiFetch('/api/onboarding/assets', {
        method: 'POST',
        body: JSON.stringify({ ...newAsset, caseId: detail.caseData.id }),
      });
      setNewAsset({ categoryId: '', itemName: '', serialNo: '', condition: 'New', size: '' });
      await loadDetail(detail.caseData.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to request asset.');
    }
  };

  const handleAddSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    try {
      await apiFetch('/api/onboarding/schedule', {
        method: 'POST',
        body: JSON.stringify({ ...newSched, caseId: detail.caseData.id }),
      });
      setNewSched({ titleEn: '', titleAr: '', date: '', time: '09:00', placeOrSite: '', host: '', mandatory: true });
      await loadDetail(detail.caseData.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add orientation item.');
    }
  };

  const docTypeMap = Object.fromEntries(docTypes.map((d) => [d.id, d]));

  if (selectedCaseId && detail) {
    const c = detail.caseData;
    const meta = STAGE_LABELS[c.status] || STAGE_LABELS.PRE_BOARDING;
    const nextStage = NEXT_STAGE_MAP[c.status];
    const tabs: Array<{ key: DetailTab; en: string; ar: string }> = [
      { key: 'overview', en: 'Overview', ar: 'نظرة عامة' },
      { key: 'tasks', en: 'Tasks', ar: 'المهام' },
      { key: 'docs', en: 'Documents', ar: 'المستندات' },
      { key: 'contract', en: 'Contract', ar: 'العقد' },
      { key: 'assets', en: 'Assets', ar: 'العهد' },
      { key: 'orientation', en: 'Orientation', ar: 'التعريف' },
      { key: 'probation', en: 'Probation', ar: 'فترة التجربة' },
    ];

    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => onSelectCase('')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#0F766E] min-h-[36px]"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{lang === 'ar' ? 'العودة إلى القائمة' : 'Back to cases'}</span>
        </button>

        {/* Case Header */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-semibold text-[#0F172A]">
                  {lang === 'ar' ? c.empNameAr || c.empNameEn : c.empNameEn}
                </h2>
                <span className={`inline-flex px-2.5 py-0.5 text-xs font-medium rounded-md border ${meta.cls}`}>
                  {labelOf(lang, meta)}
                </span>
              </div>
              <div className="text-xs text-[#64748B] flex flex-wrap gap-3">
                <span>{c.empNo}</span>
                <span>{c.projectOrSite}</span>
                <span className="tabular-nums">{lang === 'ar' ? 'المباشرة:' : 'Start:'} {c.startDate}</span>
              </div>
            </div>

            {canApprove && c.status !== 'CANCELLED' && c.status !== 'COMPLETED' && (
              <div className="flex flex-wrap items-center gap-2">
                {nextStage && (
                  <button
                    type="button"
                    onClick={() => handleStageChange(nextStage)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[40px]"
                  >
                    <span>
                      {lang === 'ar'
                        ? `نقل إلى ${STAGE_LABELS[nextStage].ar}`
                        : `Move to ${STAGE_LABELS[nextStage].en}`}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setReasonModal({ status: 'ON_HOLD' })}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg text-[#0F172A] min-h-[40px]"
                >
                  <PauseCircle className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'تعليق' : 'Hold'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReasonModal({ status: 'CANCELLED' })}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs border border-red-200 bg-red-50 rounded-lg text-[#DC2626] min-h-[40px]"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-[#0F766E] rounded-full transition-all" style={{ width: `${c.progressPct || 0}%` }} />
            </div>
            <span className="text-xs font-semibold tabular-nums text-[#0F172A]">{c.progressPct || 0}%</span>
          </div>

          {c.holdReason && (
            <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-700">
              {lang === 'ar' ? 'سبب التعليق: ' : 'Hold reason: '}{c.holdReason}
            </div>
          )}
          {c.outstandingAssets && c.outstandingAssets.length > 0 && (
            <div className="text-xs bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-amber-800">
              {lang === 'ar' ? 'عهد لم يتم إرجاعها: ' : 'Outstanding assets: '}{c.outstandingAssets.join(', ')}
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="border-b border-[#E2E8F0]">
          <div className="flex flex-wrap gap-1">
            {tabs.map((tb) => {
              const active = tab === tb.key;
              return (
                <button
                  key={tb.key}
                  type="button"
                  onClick={() => setTab(tb.key)}
                  className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap min-h-[44px] ${
                    active ? 'border-[#0F766E] text-[#0F766E]' : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {lang === 'ar' ? tb.ar : tb.en}
                </button>
              );
            })}
          </div>
        </div>

        {detailLoading ? (
          <div className="h-40 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5">
            {tab === 'overview' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
                <div className="border border-[#E2E8F0] rounded-xl p-4">
                  <div className="text-xs text-[#64748B]">{lang === 'ar' ? 'البريد الإلكتروني' : 'Email'}</div>
                  <div className="font-medium text-[#0F172A] mt-1">{c.empEmail || '—'}</div>
                </div>
                <div className="border border-[#E2E8F0] rounded-xl p-4">
                  <div className="text-xs text-[#64748B]">{lang === 'ar' ? 'الموقع' : 'Location'}</div>
                  <div className="font-medium text-[#0F172A] mt-1">{c.location || 'OFFICE'} · {c.projectOrSite}</div>
                </div>
                <div className="border border-[#E2E8F0] rounded-xl p-4">
                  <div className="text-xs text-[#64748B]">{lang === 'ar' ? 'مصدر الحالة' : 'Created From'}</div>
                  <div className="font-medium text-[#0F172A] mt-1">{c.createdFrom || 'MANUAL'}</div>
                </div>
                <div className="border border-[#E2E8F0] rounded-xl p-4">
                  <div className="text-xs text-[#64748B]">{lang === 'ar' ? 'المهام المكتملة' : 'Tasks Done'}</div>
                  <div className="font-semibold text-[#0F172A] mt-1 tabular-nums">
                    {detail.tasks.filter((t) => t.status === 'DONE').length} / {detail.tasks.length}
                  </div>
                </div>
                <div className="border border-[#E2E8F0] rounded-xl p-4">
                  <div className="text-xs text-[#64748B]">{lang === 'ar' ? 'المستندات المعتمدة' : 'Docs Verified'}</div>
                  <div className="font-semibold text-[#0F172A] mt-1 tabular-nums">
                    {detail.docs.filter((d) => d.status === 'VERIFIED').length} / {detail.docs.length}
                  </div>
                </div>
                <div className="border border-[#E2E8F0] rounded-xl p-4">
                  <div className="text-xs text-[#64748B]">{lang === 'ar' ? 'العقود الموقعة' : 'Contracts Signed'}</div>
                  <div className="font-semibold text-[#0F172A] mt-1 tabular-nums">
                    {detail.contracts.filter((x) => x.status === 'ACKNOWLEDGED').length} / {detail.contracts.length}
                  </div>
                </div>
              </div>
            )}

            {tab === 'tasks' && (
              <div className="space-y-2.5">
                {detail.tasks.map((tk) => (
                  <div key={tk.id} className="border border-[#E2E8F0] rounded-xl p-3.5 flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleTask(tk)}
                      className="mt-0.5 text-[#0F766E] shrink-0"
                    >
                      {tk.status === 'DONE' ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : (
                        <Circle className="w-5 h-5 text-slate-300" />
                      )}
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-sm font-medium ${tk.status === 'DONE' ? 'line-through text-[#64748B]' : 'text-[#0F172A]'}`}>
                          {lang === 'ar' ? tk.titleAr : tk.titleEn}
                        </span>
                        {tk.blocksStart && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-red-50 text-[#DC2626] border border-red-200">
                            <ShieldAlert className="w-3 h-3" />
                            {lang === 'ar' ? 'شرط للمباشرة' : 'Blocks start'}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#64748B] mt-0.5 flex flex-wrap gap-3">
                        <span>{tk.section}</span>
                        <span>{tk.ownerRole}</span>
                        <span className="tabular-nums">{tk.dueDate}</span>
                        {tk.targetModule && <span className="text-sky-700">→ {tk.targetModule}</span>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === 'docs' && (
              <div className="divide-y divide-[#E2E8F0]">
                {detail.docs.map((d) => {
                  const dt = docTypeMap[d.docTypeId];
                  const dm = DOC_STATUS_LABELS[d.status] || DOC_STATUS_LABELS.MISSING;
                  return (
                    <div key={d.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-[#0F172A]">
                          {dt ? (lang === 'ar' ? dt.nameAr : dt.nameEn) : d.docTypeId}
                        </div>
                        <div className="text-xs text-[#64748B]">
                          {d.fileName || (lang === 'ar' ? 'لم يتم الرفع بعد' : 'Not uploaded yet')}
                          {d.expiryDate ? ` · Exp: ${d.expiryDate}` : ''}
                        </div>
                      </div>
                      <span className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded-md border ${dm.cls}`}>
                        {labelOf(lang, dm)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'contract' && (
              <div className="space-y-4">
                {canCreate && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleGenerateContract('')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[40px]"
                    >
                      <FileSignature className="w-4 h-4" />
                      <span>{lang === 'ar' ? 'إنشاء عقد تلقائي' : 'Generate Auto Contract'}</span>
                    </button>
                    {contractTemplates.map((ct) => (
                      <button
                        key={ct.id}
                        type="button"
                        onClick={() => handleGenerateContract(ct.id)}
                        className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg hover:bg-[#F8FAFC] min-h-[40px]"
                      >
                        + {lang === 'ar' ? ct.nameAr : ct.nameEn}
                      </button>
                    ))}
                  </div>
                )}
                {detail.contracts.map((ct) => (
                  <div key={ct.id} className="border border-[#E2E8F0] rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-[#0F172A]">
                        {lang === 'ar' ? ct.titleAr : ct.titleEn}
                      </h4>
                      <div className="flex items-center gap-2">
                        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${ct.status === 'ACKNOWLEDGED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                          {ct.status}
                        </span>
                        <button type="button" onClick={() => window.print()} className="p-1.5 text-[#64748B] hover:text-[#0F766E]">
                          <Printer className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[#0F172A] leading-relaxed whitespace-pre-wrap">
                      {lang === 'ar' ? ct.renderedAr : ct.renderedEn}
                    </p>
                    {ct.acknowledgedName && (
                      <div className="text-[11px] text-emerald-700">
                        {lang === 'ar' ? 'موقّع باسم: ' : 'Acknowledged by: '}{ct.acknowledgedName} · {ct.acknowledgedAt?.slice(0, 16)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {tab === 'assets' && (
              <div className="space-y-4">
                {detail.assets.map((a) => {
                  const am = ASSET_STATUS_LABELS[a.status] || ASSET_STATUS_LABELS.REQUESTED;
                  return (
                    <div key={a.id} className="border border-[#E2E8F0] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-[#0F172A]">{a.itemName}</div>
                        <div className="text-xs text-[#64748B]">
                          {a.serialNo ? `SN: ${a.serialNo} · ` : ''}{a.condition || ''} {a.size ? `· Size: ${a.size}` : ''}
                        </div>
                      </div>
                      <span className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded-md border ${am.cls}`}>
                        {labelOf(lang, am)}
                      </span>
                    </div>
                  );
                })}
                {canEdit && (
                  <form onSubmit={handleAddAsset} className="border-t border-[#E2E8F0] pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                    <select
                      required
                      value={newAsset.categoryId}
                      onChange={(e) => setNewAsset((p) => ({ ...p, categoryId: e.target.value }))}
                      className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white min-h-[40px]"
                    >
                      <option value="">{lang === 'ar' ? 'الفئة...' : 'Category...'}</option>
                      {assetCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>{lang === 'ar' ? cat.nameAr : cat.nameEn}</option>
                      ))}
                    </select>
                    <input
                      required
                      value={newAsset.itemName}
                      onChange={(e) => setNewAsset((p) => ({ ...p, itemName: e.target.value }))}
                      placeholder={lang === 'ar' ? 'اسم العهدة' : 'Item name'}
                      className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]"
                    />
                    <input
                      value={newAsset.serialNo}
                      onChange={(e) => setNewAsset((p) => ({ ...p, serialNo: e.target.value }))}
                      placeholder="Serial No"
                      className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]"
                    />
                    <input
                      value={newAsset.size}
                      onChange={(e) => setNewAsset((p) => ({ ...p, size: e.target.value }))}
                      placeholder="Size (opt)"
                      className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]"
                    />
                    <button type="submit" className="px-3 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[40px]">
                      {lang === 'ar' ? '+ طلب عهدة' : '+ Request'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {tab === 'orientation' && (
              <div className="space-y-4">
                {detail.schedule.map((s) => (
                  <div key={s.id} className="border border-[#E2E8F0] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium text-[#0F172A]">{lang === 'ar' ? s.titleAr : s.titleEn}</div>
                      <div className="text-xs text-[#64748B]">{s.date} · {s.time} · {s.placeOrSite} · {s.host}</div>
                    </div>
                    {s.mandatory && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-teal-50 text-[#115E59] border border-teal-200">
                        {lang === 'ar' ? 'إلزامي' : 'Mandatory'}
                      </span>
                    )}
                  </div>
                ))}
                {canCreate && (
                  <form onSubmit={handleAddSchedule} className="border-t border-[#E2E8F0] pt-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input required value={newSched.titleEn} onChange={(e) => setNewSched((p) => ({ ...p, titleEn: e.target.value }))} placeholder="Session title (EN)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]" />
                    <input required value={newSched.titleAr} onChange={(e) => setNewSched((p) => ({ ...p, titleAr: e.target.value }))} placeholder="عنوان الجلسة (عربي)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]" />
                    <input required type="date" value={newSched.date} onChange={(e) => setNewSched((p) => ({ ...p, date: e.target.value }))} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]" />
                    <input required type="time" value={newSched.time} onChange={(e) => setNewSched((p) => ({ ...p, time: e.target.value }))} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]" />
                    <input required value={newSched.placeOrSite} onChange={(e) => setNewSched((p) => ({ ...p, placeOrSite: e.target.value }))} placeholder="Place / Site" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]" />
                    <input required value={newSched.host} onChange={(e) => setNewSched((p) => ({ ...p, host: e.target.value }))} placeholder="Host" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]" />
                    <button type="submit" className="sm:col-span-3 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[40px]">
                      {lang === 'ar' ? '+ إضافة جلسة تعريفية' : '+ Add Orientation Item'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {tab === 'probation' && (
              <div className="space-y-3">
                {detail.checkins.map((ck) => (
                  <div key={ck.id} className="border border-[#E2E8F0] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium text-[#0F172A]">
                        {lang === 'ar' ? `متابعة يوم ${ck.dayNumber}` : `Day ${ck.dayNumber} Check-in`}
                      </div>
                      <div className="text-xs text-[#64748B] tabular-nums">{ck.dueDate}</div>
                      {ck.comments && <div className="text-xs text-[#0F172A] mt-1">{ck.comments}</div>}
                    </div>
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${ck.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                      {ck.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {reasonModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleStageChange(reasonModal.status, reasonText);
              }}
              className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[#0F172A]">
                  {reasonModal.status === 'ON_HOLD'
                    ? lang === 'ar' ? 'تعليق الحالة' : 'Put Case On Hold'
                    : lang === 'ar' ? 'إلغاء الحالة' : 'Cancel Case'}
                </h3>
                <button type="button" onClick={() => setReasonModal(null)}><X className="w-5 h-5 text-[#64748B]" /></button>
              </div>
              <textarea
                required
                rows={3}
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder={lang === 'ar' ? 'السبب...' : 'Reason...'}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReasonModal(null)} className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]">
                  {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[40px]">
                  {lang === 'ar' ? 'تأكيد' : 'Confirm'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-[#64748B]">
          {cases.length} {lang === 'ar' ? 'حالة تهيئة' : 'onboarding cases'}
        </p>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[40px]"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'ar' ? 'حالة تهيئة جديدة' : 'New Case'}</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#64748B]">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>
        ) : cases.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            {lang === 'ar' ? 'لا توجد حالات تهيئة بعد. أنشئ حالة جديدة لموظف حالي.' : 'No onboarding cases yet. Create one for an existing employee.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F8FAFC] text-[#64748B] text-xs">
                <tr>
                  <th className="text-start font-medium px-5 py-3">{lang === 'ar' ? 'الموظف' : 'Employee'}</th>
                  <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'الموقع / المشروع' : 'Project / Site'}</th>
                  <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'المباشرة' : 'Start'}</th>
                  <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'المرحلة' : 'Stage'}</th>
                  <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'التقدم' : 'Progress'}</th>
                  <th className="text-end font-medium px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {cases.map((c) => {
                  const meta = STAGE_LABELS[c.status] || STAGE_LABELS.PRE_BOARDING;
                  return (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-[#0F172A]">{lang === 'ar' ? c.empNameAr || c.empNameEn : c.empNameEn}</div>
                        <div className="text-xs text-[#64748B]">{c.empNo || c.empEmail}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#0F172A]">{c.projectOrSite}</td>
                      <td className="px-4 py-3.5 text-xs tabular-nums">{c.startDate}</td>
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded-md border ${meta.cls}`}>
                          {labelOf(lang, meta)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2 min-w-[96px]">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full bg-[#0F766E] rounded-full" style={{ width: `${c.progressPct || 0}%` }} />
                          </div>
                          <span className="text-xs tabular-nums text-[#64748B]">{c.progressPct || 0}%</span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-end">
                        <button
                          type="button"
                          onClick={() => onSelectCase(c.id)}
                          className="text-xs font-medium text-[#0F766E] hover:underline min-h-[36px]"
                        >
                          {lang === 'ar' ? 'فتح' : 'Open'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showNew && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={handleCreateCase} className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0F172A]">
                {lang === 'ar' ? 'إنشاء حالة تهيئة' : 'Create Onboarding Case'}
              </h3>
              <button type="button" onClick={() => setShowNew(false)}><X className="w-5 h-5 text-[#64748B]" /></button>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'الموظف' : 'Employee'}</label>
              <select
                required
                value={newForm.empId}
                onChange={(e) => setNewForm((p) => ({ ...p, empId: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]"
              >
                <option value="">{lang === 'ar' ? 'اختر موظفاً...' : 'Select employee...'}</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.empNo} · {lang === 'ar' ? emp.nameAr : emp.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'تاريخ المباشرة' : 'Start Date'}</label>
                <input
                  required
                  type="date"
                  value={newForm.startDate}
                  onChange={(e) => setNewForm((p) => ({ ...p, startDate: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'نوع الموقع' : 'Location'}</label>
                <select
                  value={newForm.location}
                  onChange={(e) => setNewForm((p) => ({ ...p, location: e.target.value as OnboardingLocation }))}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]"
                >
                  <option value="OFFICE">OFFICE</option>
                  <option value="SITE">SITE</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'المشروع / الموقع' : 'Project or Site'}</label>
              <input
                required
                value={newForm.projectOrSite}
                onChange={(e) => setNewForm((p) => ({ ...p, projectOrSite: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'القالب (اختياري)' : 'Template (auto-matched if empty)'}</label>
              <select
                value={newForm.templateId}
                onChange={(e) => setNewForm((p) => ({ ...p, templateId: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]"
              >
                <option value="">{lang === 'ar' ? 'تلقائي (الأكثر مطابقة)' : 'Auto-select best match'}</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{lang === 'ar' ? t.nameAr : t.nameEn}</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]">
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[40px]">
                {lang === 'ar' ? 'إنشاء' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
