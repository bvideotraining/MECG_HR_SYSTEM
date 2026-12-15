import { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, Loader2, ShieldCheck } from 'lucide-react';

interface VerifyResult {
  valid: boolean;
  status?: string;
  refNo?: string;
  employeeName?: string;
  employeeNameAr?: string;
  issueDate?: string;
  error?: string;
}

export function PublicLetterVerifyPage({ refNo, code }: { refNo: string; code: string }) {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<VerifyResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/help/verify/${encodeURIComponent(refNo)}/${encodeURIComponent(code)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setResult(data);
      })
      .catch(() => {
        if (!cancelled) setResult({ valid: false, error: 'Unable to verify right now.' });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refNo, code]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4" style={{ fontFamily: "'IBM Plex Sans Arabic', Inter, sans-serif" }}>
      <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 sm:p-8 text-center space-y-5 shadow-sm">
        <div className="inline-flex items-center gap-2 text-[#0F766E] font-semibold text-sm">
          <ShieldCheck className="w-5 h-5" />
          <span>HR Letter Verification · التحقق من صحة الخطاب</span>
        </div>

        {loading ? (
          <div className="py-10 flex flex-col items-center gap-3 text-[#64748B]">
            <Loader2 className="w-7 h-7 animate-spin text-[#0F766E]" />
            <p className="text-sm">Verifying reference {refNo}…</p>
          </div>
        ) : result?.valid ? (
          <div className="space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#0F172A]">Valid Document · مستند صحيح</h1>
              <p className="text-sm text-[#64748B] mt-1">This official letter is active and verified.</p>
            </div>
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4 text-start space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Ref No</span>
                <span className="font-mono font-semibold text-[#0F172A]">{result.refNo || refNo}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Employee</span>
                <span className="font-medium text-[#0F172A] text-end">
                  {result.employeeName}
                  {result.employeeNameAr && result.employeeNameAr !== result.employeeName ? ` / ${result.employeeNameAr}` : ''}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Issue Date</span>
                <span className="font-medium text-[#0F172A]">
                  {result.issueDate ? result.issueDate.slice(0, 10) : '-'}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="w-16 h-16 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <XCircle className="w-9 h-9" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#0F172A]">Invalid or Revoked · غير صالح</h1>
              <p className="text-sm text-[#64748B] mt-1">
                {result?.error || `Reference ${refNo} could not be verified or has been revoked.`}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
