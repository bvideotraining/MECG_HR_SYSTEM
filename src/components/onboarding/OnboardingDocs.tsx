import { useState, useEffect, useCallback } from 'react';
import { CheckCircle2, XCircle, Eye, AlertTriangle, X } from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type { OnboardingDoc, OnboardingDocType, OnboardingCase } from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';
import { DOC_STATUS_LABELS, isExpiringSoon, labelOf } from './helpers.ts';

interface DocRow extends OnboardingDoc {
  docType?: OnboardingDocType | null;
  caseSummary?: Partial<OnboardingCase> | null;
}

interface OnboardingDocsProps {
  lang: Lang;
  canApprove: boolean;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function OnboardingDocs({ lang, canApprove, onError, onNotice }: OnboardingDocsProps) {
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('UPLOADED');
  const [previewDoc, setPreviewDoc] = useState<DocRow | null>(null);
  const [rejectDoc, setRejectDoc] = useState<DocRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const res = await apiFetch<{ docs: DocRow[] }>(`/api/onboarding/docs${q}`);
      setDocs(res.docs || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load documents.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleVerify = async (doc: DocRow) => {
    try {
      await apiFetch(`/api/onboarding/docs/${doc.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ expiryDate: doc.expiryDate || '' }),
      });
      onNotice(lang === 'ar' ? 'تم اعتماد المستند.' : 'Document verified.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not verify document.');
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectDoc || !rejectReason.trim()) return;
    try {
      await apiFetch(`/api/onboarding/docs/${rejectDoc.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      setRejectDoc(null);
      setRejectReason('');
      onNotice(lang === 'ar' ? 'تم رفض المستند وإشعار الموظف.' : 'Document rejected and employee notified.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not reject document.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-wrap items-center gap-2">
        {(['UPLOADED', 'REJECTED', 'VERIFIED', 'MISSING', ''] as const).map((st) => {
          const active = statusFilter === st;
          const label = st ? labelOf(lang, DOC_STATUS_LABELS[st]) : lang === 'ar' ? 'الكل' : 'All';
          return (
            <button
              key={st || 'all'}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border min-h-[38px] ${
                active
                  ? 'bg-[#0F766E] text-white border-[#0F766E]'
                  : 'bg-white text-[#64748B] border-[#E2E8F0] hover:bg-[#F8FAFC]'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#64748B]">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>
        ) : docs.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            {lang === 'ar' ? 'لا توجد مستندات مطابقة.' : 'No documents match this filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F8FAFC] text-[#64748B] text-xs">
                <tr>
                  <th className="text-start font-medium px-5 py-3">{lang === 'ar' ? 'الموظف' : 'Employee'}</th>
                  <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'نوع المستند' : 'Document Type'}</th>
                  <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'تاريخ الانتهاء' : 'Expiry'}</th>
                  <th className="text-start font-medium px-4 py-3">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                  <th className="text-end font-medium px-5 py-3">{lang === 'ar' ? 'الإجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {docs.map((d) => {
                  const meta = DOC_STATUS_LABELS[d.status] || DOC_STATUS_LABELS.MISSING;
                  const expiring = isExpiringSoon(d.expiryDate, 30);
                  return (
                    <tr key={d.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3">
                        <div className="font-medium text-[#0F172A]">
                          {lang === 'ar'
                            ? d.caseSummary?.empNameAr || d.caseSummary?.empNameEn || d.caseId
                            : d.caseSummary?.empNameEn || d.caseId}
                        </div>
                        <div className="text-xs text-[#64748B]">{d.caseSummary?.empNo}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#0F172A]">
                        {d.docType ? (lang === 'ar' ? d.docType.nameAr : d.docType.nameEn) : d.docTypeId}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        {d.expiryDate ? (
                          <span className={`inline-flex items-center gap-1 ${expiring ? 'text-amber-700 font-medium' : 'text-[#64748B]'}`}>
                            {expiring && <AlertTriangle className="w-3.5 h-3.5" />}
                            {d.expiryDate}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded-md border ${meta.cls}`}>
                          {labelOf(lang, meta)}
                        </span>
                        {d.rejectReason && (
                          <div className="text-[11px] text-[#DC2626] mt-0.5 max-w-[200px] truncate">{d.rejectReason}</div>
                        )}
                      </td>
                      <td className="px-5 py-3 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          {d.fileUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(d)}
                              className="p-2 text-[#64748B] hover:text-[#0F766E] rounded-lg hover:bg-slate-100"
                              title={lang === 'ar' ? 'معاينة' : 'Preview'}
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          )}
                          {canApprove && d.status === 'UPLOADED' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleVerify(d)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-emerald-600 text-white rounded-lg min-h-[36px]"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{lang === 'ar' ? 'اعتماد' : 'Verify'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectDoc(d);
                                  setRejectReason('');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-red-50 text-[#DC2626] border border-red-200 rounded-lg min-h-[36px]"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>{lang === 'ar' ? 'رفض' : 'Reject'}</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0F172A]">
                {previewDoc.docType ? (lang === 'ar' ? previewDoc.docType.nameAr : previewDoc.docType.nameEn) : previewDoc.fileName}
              </h3>
              <button type="button" onClick={() => setPreviewDoc(null)} className="p-1 text-[#64748B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            {previewDoc.fileUrl.startsWith('data:image') || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(previewDoc.fileUrl) ? (
              <img src={previewDoc.fileUrl} alt={previewDoc.fileName || 'Document'} className="max-h-[65vh] mx-auto rounded-xl border border-[#E2E8F0]" />
            ) : (
              <div className="p-6 bg-[#F8FAFC] rounded-xl text-center space-y-3">
                <p className="text-xs text-[#64748B]">{previewDoc.fileName || 'Document file'}</p>
                <a
                  href={previewDoc.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg"
                >
                  {lang === 'ar' ? 'فتح الملف' : 'Open File'}
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {rejectDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={handleReject} className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0F172A]">
                {lang === 'ar' ? 'رفض المستند' : 'Reject Document'}
              </h3>
              <button type="button" onClick={() => setRejectDoc(null)} className="p-1 text-[#64748B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <textarea
              required
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={lang === 'ar' ? 'اذكر سبب الرفض ليتمكن الموظف من إعادة الرفع...' : 'Enter rejection reason (required)...'}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejectDoc(null)} className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]">
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#DC2626] text-white rounded-lg min-h-[40px]">
                {lang === 'ar' ? 'تأكيد الرفض' : 'Confirm Reject'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
