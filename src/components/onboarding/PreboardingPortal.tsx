import { useEffect, useState, useCallback, type FormEvent } from 'react';
import {
  CheckCircle2,
  Camera,
  FileText,
  Calendar,
  Package,
  AlertCircle,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type {
  Employee,
  OnboardingCase,
  OnboardingDoc,
  OnboardingDocType,
  OnboardingPolicy,
  OnboardingAck,
  OnboardingContract,
  OnboardingAsset,
  OnboardingScheduleItem,
} from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';
import { DOC_STATUS_LABELS, labelOf, uploadOnboardingFile } from './helpers.ts';

interface PortalPayload {
  caseData: OnboardingCase | null;
  employee: Employee | null;
  personalPrivate?: {
    nationalId: string;
    bankName: string;
    bankAccount: string;
    iban: string;
    address: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    dependents: string;
  };
  docs: OnboardingDoc[];
  docTypes: OnboardingDocType[];
  policies: OnboardingPolicy[];
  acks: OnboardingAck[];
  contracts: OnboardingContract[];
  assets: OnboardingAsset[];
  schedule: OnboardingScheduleItem[];
}

interface PreboardingPortalProps {
  lang: Lang;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function PreboardingPortal({ lang, onError, onNotice }: PreboardingPortalProps) {
  const [data, setData] = useState<PortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [uploadingDocId, setUploadingDocId] = useState('');
  const [contractName, setContractName] = useState('');
  const [contractChecked, setContractChecked] = useState(false);
  const [personalForm, setPersonalForm] = useState({
    phone: '',
    birthDate: '',
    gender: '' as '' | 'MALE' | 'FEMALE' | 'OTHER',
    address: '',
    nationalId: '',
    bankName: '',
    bankAccount: '',
    iban: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    dependents: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<PortalPayload>('/api/onboarding/me');
      setData(res);
      setPersonalForm({
        phone: res.employee?.phone || '',
        birthDate: res.employee?.birthDate || '',
        gender: res.employee?.gender || '',
        address: res.personalPrivate?.address || '',
        nationalId: res.personalPrivate?.nationalId || '',
        bankName: res.personalPrivate?.bankName || '',
        bankAccount: res.personalPrivate?.bankAccount || '',
        iban: res.personalPrivate?.iban || '',
        emergencyContactName: res.personalPrivate?.emergencyContactName || '',
        emergencyContactPhone: res.personalPrivate?.emergencyContactPhone || '',
        dependents: res.personalPrivate?.dependents || '',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load your onboarding portal.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSavePersonal = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPersonal(true);
    try {
      await apiFetch('/api/onboarding/me/personal', {
        method: 'PUT',
        body: JSON.stringify(personalForm),
      });
      onNotice(lang === 'ar' ? 'تم حفظ بياناتك بنجاح.' : 'Your details have been saved.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save details.');
    } finally {
      setSavingPersonal(false);
    }
  };

  const handleUpload = async (doc: OnboardingDoc, file: File | null, expiryDate = '') => {
    if (!file || !data?.caseData) return;
    setUploadingDocId(doc.id);
    try {
      const { fileUrl, fileName } = await uploadOnboardingFile(data.caseData.id, file);
      await apiFetch('/api/onboarding/me/upload', {
        method: 'POST',
        body: JSON.stringify({
          docId: doc.id,
          fileUrl,
          fileName,
          expiryDate,
          submittedData: {
            ...(personalForm.nationalId ? { nationalId: personalForm.nationalId } : {}),
            ...(personalForm.bankName ? { bankName: personalForm.bankName } : {}),
            ...(personalForm.bankAccount ? { bankAccount: personalForm.bankAccount } : {}),
            ...(personalForm.iban ? { iban: personalForm.iban } : {}),
          },
        }),
      });
      onNotice(lang === 'ar' ? 'تم رفع المستند بنجاح.' : 'Document uploaded.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingDocId('');
    }
  };

  const handleAckPolicy = async (policyId: string) => {
    if (!data?.caseData) return;
    try {
      await apiFetch('/api/onboarding/me/ack', {
        method: 'POST',
        body: JSON.stringify({
          caseId: data.caseData.id,
          policyId,
          acknowledgedName: data.employee?.nameAr || data.employee?.nameEn || '',
        }),
      });
      onNotice(lang === 'ar' ? 'تم تسجيل إقرارك.' : 'Policy acknowledged.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not acknowledge policy.');
    }
  };

  const handleAckContract = async (contractId: string) => {
    try {
      await apiFetch(`/api/onboarding/contracts/${contractId}/acknowledge`, {
        method: 'POST',
        body: JSON.stringify({ acknowledgedName: contractName, accepted: contractChecked }),
      });
      setContractName('');
      setContractChecked(false);
      onNotice(lang === 'ar' ? 'تم توقيع العقد بنجاح.' : 'Contract acknowledged.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not acknowledge contract.');
    }
  };

  const handleConfirmAsset = async (assetId: string) => {
    try {
      await apiFetch(`/api/onboarding/assets/${assetId}/handover`, {
        method: 'POST',
        body: JSON.stringify({ employeeConfirm: true }),
      });
      onNotice(lang === 'ar' ? 'تم تأكيد استلام العهدة.' : 'Asset handover confirmed.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not confirm asset.');
    }
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="h-28 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />
        <div className="h-64 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (!data?.caseData) {
    return (
      <div className="max-w-xl mx-auto bg-white border border-[#E2E8F0] rounded-2xl p-8 text-center space-y-3 my-6">
        <ShieldCheck className="w-10 h-10 text-[#0F766E] mx-auto" />
        <h2 className="text-lg font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'مرحباً بك في بوابة التهيئة' : 'Welcome to your Pre-boarding Portal'}
        </h2>
        <p className="text-sm text-[#64748B]">
          {lang === 'ar'
            ? 'لا توجد حالة تهيئة نشطة مرتبطة بحسابك حالياً. يرجى التواصل مع قسم الموارد البشرية.'
            : 'There is no active onboarding case linked to your account yet. Please contact HR.'}
        </p>
      </div>
    );
  }

  const docTypeMap = Object.fromEntries(data.docTypes.map((dt) => [dt.id, dt]));
  const ackedPolicyIds = new Set(data.acks.map((a) => a.policyId));
  const missingDocs = data.docs.filter((d) => docTypeMap[d.docTypeId]?.required && (d.status === 'MISSING' || d.status === 'REJECTED'));
  const missingPolicies = data.policies.filter((p) => p.mandatory && !ackedPolicyIds.has(p.id));
  const unsignedContracts = data.contracts.filter((c) => c.status !== 'ACKNOWLEDGED');
  const totalChecklist = data.docTypes.filter((dt) => dt.required).length + data.policies.filter((p) => p.mandatory).length + (data.contracts.length > 0 ? 1 : 0);
  const remainingChecklist = missingDocs.length + missingPolicies.length + (unsignedContracts.length > 0 ? 1 : 0);
  const progressPct = totalChecklist > 0 ? Math.round(((totalChecklist - remainingChecklist) / totalChecklist) * 100) : data.caseData.progressPct;

  return (
    <div className="max-w-2xl mx-auto space-y-5 pb-8">
      {/* Header & Progress */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">
            {lang === 'ar' ? `أهلاً بك، ${data.caseData.empNameAr || data.caseData.empNameEn}` : `Welcome, ${data.caseData.empNameEn}`}
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {data.caseData.projectOrSite} · {lang === 'ar' ? 'تاريخ المباشرة: ' : 'Start Date: '}
            <span className="tabular-nums font-medium">{data.caseData.startDate}</span>
          </p>
        </div>
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-medium">
            <span className="text-[#64748B]">{lang === 'ar' ? 'نسبة الإنجاز' : 'Completion progress'}</span>
            <span className="text-[#0F766E] tabular-nums">{progressPct}%</span>
          </div>
          <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-[#0F766E] rounded-full transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        {remainingChecklist > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800 space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{lang === 'ar' ? 'المطلوب لاستكمال ملفك:' : 'Missing items to complete:'}</span>
            </div>
            <ul className="list-disc ps-5 space-y-0.5">
              {missingDocs.map((d) => (
                <li key={d.id}>
                  {lang === 'ar' ? docTypeMap[d.docTypeId]?.nameAr : docTypeMap[d.docTypeId]?.nameEn}
                  {d.status === 'REJECTED' && d.rejectReason ? ` (${d.rejectReason})` : ''}
                </li>
              ))}
              {missingPolicies.map((p) => (
                <li key={p.id}>{lang === 'ar' ? p.titleAr : p.titleEn}</li>
              ))}
              {unsignedContracts.length > 0 && (
                <li>{lang === 'ar' ? 'توقيع عقد العمل' : 'Acknowledge employment contract'}</li>
              )}
            </ul>
          </div>
        )}
      </div>

      {/* Your First Day Card */}
      {data.schedule.length > 0 && (
        <div className="bg-teal-50 border border-teal-200 rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#115E59] flex items-center gap-2">
            <Calendar className="w-4 h-4" />
            <span>{lang === 'ar' ? 'يومك الأول' : 'Your first day'}</span>
          </h2>
          <div className="space-y-2">
            {data.schedule.map((s) => (
              <div key={s.id} className="bg-white border border-teal-100 rounded-xl p-3 text-xs space-y-0.5">
                <div className="font-semibold text-[#0F172A]">{lang === 'ar' ? s.titleAr : s.titleEn}</div>
                <div className="text-[#64748B]">{s.date} · {s.time} · {s.placeOrSite} · {s.host}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Personal, Bank, Emergency & Dependents */}
      <form onSubmit={handleSavePersonal} className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'البيانات الشخصية والبنكية والطوارئ' : 'Personal, Bank & Emergency Details'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input value={personalForm.phone} onChange={(e) => setPersonalForm((p) => ({ ...p, phone: e.target.value }))} placeholder={lang === 'ar' ? 'رقم الهاتف' : 'Phone'} className="px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          <input value={personalForm.nationalId} onChange={(e) => setPersonalForm((p) => ({ ...p, nationalId: e.target.value }))} placeholder={lang === 'ar' ? 'الرقم القومي' : 'National ID'} className="px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          <input type="date" value={personalForm.birthDate} onChange={(e) => setPersonalForm((p) => ({ ...p, birthDate: e.target.value }))} className="px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          <select value={personalForm.gender} onChange={(e) => setPersonalForm((p) => ({ ...p, gender: e.target.value as '' | 'MALE' | 'FEMALE' | 'OTHER' }))} className="px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]">
            <option value="">{lang === 'ar' ? 'النوع' : 'Gender'}</option>
            <option value="MALE">{lang === 'ar' ? 'ذكر' : 'Male'}</option>
            <option value="FEMALE">{lang === 'ar' ? 'أنثى' : 'Female'}</option>
          </select>
          <input value={personalForm.address} onChange={(e) => setPersonalForm((p) => ({ ...p, address: e.target.value }))} placeholder={lang === 'ar' ? 'عنوان السكن' : 'Home address'} className="sm:col-span-2 px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          <input value={personalForm.bankName} onChange={(e) => setPersonalForm((p) => ({ ...p, bankName: e.target.value }))} placeholder={lang === 'ar' ? 'اسم البنك' : 'Bank name'} className="px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          <input value={personalForm.bankAccount} onChange={(e) => setPersonalForm((p) => ({ ...p, bankAccount: e.target.value }))} placeholder={lang === 'ar' ? 'رقم الحساب البنكي' : 'Bank account'} className="px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          <input value={personalForm.iban} onChange={(e) => setPersonalForm((p) => ({ ...p, iban: e.target.value }))} placeholder="IBAN" className="sm:col-span-2 px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          <input value={personalForm.emergencyContactName} onChange={(e) => setPersonalForm((p) => ({ ...p, emergencyContactName: e.target.value }))} placeholder={lang === 'ar' ? 'جهة اتصال الطوارئ' : 'Emergency contact name'} className="px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          <input value={personalForm.emergencyContactPhone} onChange={(e) => setPersonalForm((p) => ({ ...p, emergencyContactPhone: e.target.value }))} placeholder={lang === 'ar' ? 'هاتف الطوارئ' : 'Emergency contact phone'} className="px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
          <input value={personalForm.dependents} onChange={(e) => setPersonalForm((p) => ({ ...p, dependents: e.target.value }))} placeholder={lang === 'ar' ? 'المعالون / أفراد الأسرة (اختياري)' : 'Dependents (optional)'} className="sm:col-span-2 px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]" />
        </div>
        <button type="submit" disabled={savingPersonal} className="w-full sm:w-auto px-5 py-2.5 text-sm font-medium bg-[#0F766E] text-white rounded-lg min-h-[44px] disabled:opacity-60">
          {savingPersonal ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : (lang === 'ar' ? 'حفظ البيانات' : 'Save Details')}
        </button>
      </form>

      {/* Documents Upload */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#0F766E]" />
          <span>{lang === 'ar' ? 'المستندات المطلوبة (بحد أقصى 5 ميجابايت)' : 'Documents Upload (Max 5 MB)'}</span>
        </h2>
        <div className="divide-y divide-[#E2E8F0]">
          {data.docs.map((doc) => {
            const dt = docTypeMap[doc.docTypeId];
            const dm = DOC_STATUS_LABELS[doc.status] || DOC_STATUS_LABELS.MISSING;
            const isUploading = uploadingDocId === doc.id;
            return (
              <div key={doc.id} className="py-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-[#0F172A]">
                      {dt ? (lang === 'ar' ? dt.nameAr : dt.nameEn) : doc.docTypeId}
                      {dt?.required && <span className="text-[#DC2626] ms-1">*</span>}
                    </div>
                    {doc.rejectReason && <div className="text-xs text-[#DC2626]">{doc.rejectReason}</div>}
                  </div>
                  <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${dm.cls}`}>
                    {labelOf(lang, dm)}
                  </span>
                </div>
                {doc.status !== 'VERIFIED' && (
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-[#E2E8F0] rounded-lg hover:bg-[#F8FAFC] cursor-pointer min-h-[44px]">
                    {isUploading ? <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" /> : <Camera className="w-4 h-4 text-[#0F766E]" />}
                    <span>{lang === 'ar' ? 'التقاط صورة أو رفع ملف' : 'Take photo or upload file'}</span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      capture="environment"
                      className="sr-only"
                      disabled={isUploading}
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        void handleUpload(doc, f, doc.expiryDate || '');
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Policies */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'الإقرار بالسياسات العامة' : 'Policy Acknowledgments'}
        </h2>
        <div className="space-y-3">
          {data.policies.map((pol) => {
            const acked = ackedPolicyIds.has(pol.id);
            return (
              <div key={pol.id} className="border border-[#E2E8F0] rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? pol.titleAr : pol.titleEn}</div>
                  {acked && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" />
                      {lang === 'ar' ? 'تم الإقرار' : 'Accepted'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#64748B] leading-relaxed">{lang === 'ar' ? pol.bodyAr : pol.bodyEn}</p>
                {!acked && (
                  <button
                    type="button"
                    onClick={() => handleAckPolicy(pol.id)}
                    className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[44px]"
                  >
                    {lang === 'ar' ? 'قرأت وأوافق' : 'Read & Accept'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Contracts */}
      {data.contracts.length > 0 && (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'عقد العمل' : 'Employment Contract'}
          </h2>
          {data.contracts.map((ct) => (
            <div key={ct.id} className="border border-[#E2E8F0] rounded-xl p-4 space-y-3">
              <div className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? ct.titleAr : ct.titleEn}</div>
              <p className="text-xs text-[#0F172A] leading-relaxed whitespace-pre-wrap">
                {lang === 'ar' ? ct.renderedAr : ct.renderedEn}
              </p>
              {ct.status === 'ACKNOWLEDGED' ? (
                <div className="text-xs text-emerald-700 font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{lang === 'ar' ? `تم التوقيع باسم ${ct.acknowledgedName}` : `Acknowledged by ${ct.acknowledgedName}`}</span>
                </div>
              ) : (
                <div className="space-y-2.5 pt-2 border-t border-[#E2E8F0]">
                  <input
                    value={contractName}
                    onChange={(e) => setContractName(e.target.value)}
                    placeholder={lang === 'ar' ? 'اكتب اسمك الكامل للتوقيع' : 'Type your full name to sign'}
                    className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]"
                  />
                  <label className="flex items-center gap-2 text-xs text-[#0F172A] min-h-[36px]">
                    <input
                      type="checkbox"
                      checked={contractChecked}
                      onChange={(e) => setContractChecked(e.target.checked)}
                      className="w-4 h-4 accent-[#0F766E]"
                    />
                    <span>{lang === 'ar' ? 'أقر بأنني قرأت ووافقت على بنود هذا العقد.' : 'I have read and agree to the terms of this contract.'}</span>
                  </label>
                  <button
                    type="button"
                    disabled={!contractChecked || !contractName.trim()}
                    onClick={() => handleAckContract(ct.id)}
                    className="px-4 py-2.5 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[44px] disabled:opacity-50"
                  >
                    {lang === 'ar' ? 'تأكيد وتوقيع العقد' : 'Acknowledge Contract'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Assets Handover Confirmation */}
      {data.assets.length > 0 && (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
            <Package className="w-4 h-4 text-[#0F766E]" />
            <span>{lang === 'ar' ? 'استلام العهد والمعدات' : 'Assigned Assets'}</span>
          </h2>
          {data.assets.map((a) => (
            <div key={a.id} className="border border-[#E2E8F0] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-[#0F172A]">{a.itemName}</div>
                <div className="text-xs text-[#64748B]">{a.serialNo ? `SN: ${a.serialNo}` : ''}</div>
              </div>
              {a.employeeConfirmed ? (
                <span className="text-xs text-emerald-700 font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" />
                  {lang === 'ar' ? 'تم تأكيد الاستلام' : 'Confirmed'}
                </span>
              ) : a.status === 'HANDED_OVER' || a.status === 'READY' ? (
                <button
                  type="button"
                  onClick={() => handleConfirmAsset(a.id)}
                  className="px-3.5 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[44px]"
                >
                  {lang === 'ar' ? 'تأكيد الاستلام' : 'Confirm receipt'}
                </button>
              ) : (
                <span className="text-xs text-[#64748B]">{a.status}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
