import { useEffect, useState, useCallback } from 'react';
import { Printer, CheckCircle2, FileSignature } from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type { OnboardingContract, OnboardingContractTemplate, OnboardingPolicy } from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';

interface OnboardingContractsPoliciesProps {
  lang: Lang;
  policies: OnboardingPolicy[];
  onError: (msg: string) => void;
}

export function OnboardingContractsPolicies({ lang, policies, onError }: OnboardingContractsPoliciesProps) {
  const [contracts, setContracts] = useState<OnboardingContract[]>([]);
  const [templates, setTemplates] = useState<OnboardingContractTemplate[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ contracts: OnboardingContract[]; templates: OnboardingContractTemplate[] }>(
        '/api/onboarding/contracts'
      );
      setContracts(res.contracts || []);
      setTemplates(res.templates || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load contracts.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <div className="h-56 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      {/* Generated Contracts */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
            <FileSignature className="w-4 h-4 text-[#0F766E]" />
            <span>{lang === 'ar' ? 'العقود المُصدرة' : 'Issued Contracts'}</span>
          </h3>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg hover:bg-[#F8FAFC] min-h-[36px]"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'طباعة / PDF' : 'Print / PDF'}</span>
          </button>
        </div>

        {contracts.length === 0 ? (
          <p className="text-xs text-[#64748B] py-4">
            {lang === 'ar' ? 'لم يتم إصدار عقود بعد. أنشئ عقداً من داخل تفاصيل أي حالة.' : 'No contracts issued yet. Generate one from any Case Detail > Contract tab.'}
          </p>
        ) : (
          <div className="space-y-3">
            {contracts.map((c) => (
              <div key={c.id} className="border border-[#E2E8F0] rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[#0F172A]">
                      {lang === 'ar' ? c.titleAr : c.titleEn}
                    </div>
                    <div className="text-[11px] text-[#64748B]">Case: {c.caseId}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {c.isFixedTerm && (
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200">
                        {lang === 'ar' ? 'محدد المدة / مشروع' : 'Fixed-Term Project'}
                      </span>
                    )}
                    <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                      c.status === 'ACKNOWLEDGED'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      {c.status === 'ACKNOWLEDGED' && <CheckCircle2 className="w-3 h-3" />}
                      {c.status}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-[#0F172A] leading-relaxed whitespace-pre-wrap">
                  {lang === 'ar' ? c.renderedAr : c.renderedEn}
                </p>
                {c.acknowledgedName && (
                  <div className="text-[11px] text-emerald-700">
                    {lang === 'ar' ? 'موقّع باسم: ' : 'Acknowledged by: '}{c.acknowledgedName} · {c.acknowledgedAt?.slice(0, 16)}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Contract Templates Preview */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'قوالب العقود (حقول الدمج)' : 'Contract Templates (Merge Fields)'}
        </h3>
        <p className="text-xs text-[#64748B] font-mono">
          {'{{nameAr}} {{nameEn}} {{title}} {{startDate}} {{probationMonths}} {{jobType}}'}
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {templates.map((t) => (
            <div key={t.id} className="border border-[#E2E8F0] rounded-xl p-4 space-y-1.5">
              <div className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? t.nameAr : t.nameEn}</div>
              <div className="text-[11px] text-[#64748B]">
                {t.isFixedTerm ? (lang === 'ar' ? 'عقد مشروع محدد المدة' : 'Fixed-term project clause') : (lang === 'ar' ? 'عقد دائم قياسي' : 'Standard contract')} · {t.probationMonths} {lang === 'ar' ? 'أشهر تجربة' : 'mo probation'}
              </div>
              <p className="text-xs text-[#0F172A] line-clamp-3">{lang === 'ar' ? t.bodyAr : t.bodyEn}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Policies List */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'السياسات العامة (قراءة وإقرار)' : 'Company Policies (Read & Accept)'}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {policies.map((p) => (
            <div key={p.id} className="border border-[#E2E8F0] rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? p.titleAr : p.titleEn}</span>
                <span className="text-[11px] text-[#64748B]">v{p.version}</span>
              </div>
              <p className="text-xs text-[#64748B] leading-relaxed">{lang === 'ar' ? p.bodyAr : p.bodyEn}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
