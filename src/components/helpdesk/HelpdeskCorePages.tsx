import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Headphones,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  Send,
  ShieldAlert,
  Star,
  BookOpen,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';

type AnyDoc = Record<string, any>;

const STATUS_STYLE: Record<string, string> = {
  NEW: 'bg-sky-50 text-sky-700 border-sky-200',
  ASSIGNED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  IN_PROGRESS: 'bg-amber-50 text-amber-700 border-amber-200',
  WAITING_EMPLOYEE: 'bg-orange-50 text-orange-700 border-orange-200',
  PENDING_APPROVAL: 'bg-purple-50 text-purple-700 border-purple-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-600 border-slate-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
  REOPENED: 'bg-cyan-50 text-cyan-700 border-cyan-200',
};

export function HelpdeskDashboard({
  lang,
  onOpenTab,
}: {
  lang: Lang;
  onOpenTab: (tab: string) => void;
}) {
  const [data, setData] = useState<AnyDoc | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<AnyDoc>('/api/help/dashboard')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-[#64748B]">
        <Loader2 className="w-6 h-6 animate-spin text-[#0F766E]" />
      </div>
    );
  }

  const k = data?.kpis || {};
  const cards = [
    { label: lang === 'ar' ? 'الطلبات المفتوحة' : 'Open Requests', value: k.openCount ?? 0, color: 'text-[#0E7490]', icon: Headphones },
    { label: lang === 'ar' ? 'SLA في خطر' : 'SLA At Risk', value: k.slaAtRisk ?? 0, color: 'text-amber-600', icon: Clock },
    { label: lang === 'ar' ? 'تجاوز SLA' : 'SLA Breached', value: k.slaBreached ?? 0, color: 'text-rose-600', icon: AlertTriangle },
    { label: lang === 'ar' ? 'بانتظار الموظف' : 'Waiting on Employee', value: k.waitingEmployee ?? 0, color: 'text-orange-600', icon: MessageSquare },
    { label: lang === 'ar' ? 'بانتظار الموافقة' : 'Pending Approval', value: k.pendingApproval ?? 0, color: 'text-purple-600', icon: ShieldAlert },
    { label: lang === 'ar' ? 'معدل الرضا' : 'Satisfaction (CSAT)', value: k.csatCount ? `${k.csatAvg} / 5` : '—', color: 'text-emerald-600', icon: Star },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'لوحة مكتب خدمة الموارد البشرية' : 'HR Helpdesk Dashboard'}
          </h2>
          <p className="text-xs text-[#64748B]">
            {lang === 'ar'
              ? `ساعات العمل: السبت–الخميس 09:00–17:00 · الإغلاق التلقائي بعد ${data?.autoCloseDays ?? 10} أيام`
              : `Business hours: Sat–Thu 09:00–17:00 · Auto-close after ${data?.autoCloseDays ?? 10} days`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onOpenTab('new')}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg hover:bg-[#0D9488]"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'ar' ? 'طلب جديد' : 'New Request'}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenTab('letters')}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 border border-[#E2E8F0] bg-white text-[#0F172A] text-sm font-medium rounded-lg hover:bg-slate-50"
          >
            <span>{lang === 'ar' ? 'الخطابات الرسمية' : 'HR Letters'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#64748B]">
                <span>{c.label}</span>
                <Icon className={`w-4 h-4 ${c.color}`} />
              </div>
              <div className={`text-2xl font-bold tabular-nums ${c.color}`}>{c.value}</div>
            </div>
          );
        })}
      </div>

      {(data?.patternAlerts || []).length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-800">
            <AlertTriangle className="w-4 h-4" />
            <span>{lang === 'ar' ? 'تنبيه نمط متكرر بالمواقع' : 'Site Pattern Alert'}</span>
          </div>
          {((data?.patternAlerts || []) as AnyDoc[]).map((p, idx) => (
            <p key={idx} className="text-xs text-amber-700">
              {lang === 'ar'
                ? `تم رصد ${p.count} طلبات متشابهة من الموقع (${p.siteId}) في التصنيف (${p.categoryId}).`
                : `${p.count} similar requests detected from site (${p.siteId}) under category (${p.categoryId}).`}
            </p>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'التذاكر المفتوحة حسب الصف' : 'Open by Queue'}
          </h3>
          <div className="space-y-2">
            {(data?.byQueue || []).map((q: AnyDoc) => (
              <div key={q.id} className="flex items-center justify-between text-sm py-1.5 border-b border-slate-100 last:border-0">
                <span className="text-[#0F172A]">{lang === 'ar' ? q.nameAr : q.nameEn}</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-xs font-semibold tabular-nums">{q.count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'أبرز القضايا' : 'Top Issues'}
          </h3>
          <div className="space-y-2">
            {(data?.topIssues || []).length === 0 ? (
              <p className="text-xs text-[#64748B]">{lang === 'ar' ? 'لا توجد بيانات بعد.' : 'No requests logged yet.'}</p>
            ) : (
              ((data?.topIssues || []) as AnyDoc[]).map((item) => (
                <div key={item.name} className="flex items-center justify-between text-sm py-1.5 border-b border-slate-100 last:border-0">
                  <span className="text-[#0F172A]">{item.name}</span>
                  <span className="text-xs font-semibold text-[#0F766E] tabular-nums">{item.count}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function HelpdeskNewRequest({
  lang,
  onCreated,
  onError,
}: {
  lang: Lang;
  onCreated: () => void;
  onError: (msg: string) => void;
}) {
  const [categories, setCategories] = useState<AnyDoc[]>([]);
  const [articles, setArticles] = useState<AnyDoc[]>([]);
  const [categoryId, setCategoryId] = useState('cat_general');
  const [priority, setPriority] = useState('NORMAL');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [siteId, setSiteId] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [anonReceipt, setAnonReceipt] = useState<{ refNo: string; pin: string } | null>(null);
  const [dataChangeField, setDataChangeField] = useState('phone');
  const [dataChangeValue, setDataChangeValue] = useState('');

  useEffect(() => {
    Promise.all([
      apiFetch<AnyDoc[]>('/api/help/categories').catch(() => []),
      apiFetch<AnyDoc[]>('/api/help/articles').catch(() => []),
    ]).then(([cats, arts]) => {
      setCategories(cats);
      setArticles(arts);
    });
  }, []);

  const selectedCat = categories.find((c) => c.id === categoryId);
  const suggested = useMemo(() => {
    const q = subject.trim().toLowerCase();
    if (q.length < 3) return [];
    return articles
      .filter((a) => {
        const hay = `${a.titleEn || ''} ${a.titleAr || ''} ${(a.tags || []).join(' ')}`.toLowerCase();
        return q.split(/\s+/).some((w) => w.length >= 2 && hay.includes(w));
      })
      .slice(0, 3);
  }, [subject, articles]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return;
    setSubmitting(true);
    try {
      if (isAnonymous && selectedCat?.kind === 'GRIEVANCE') {
        const res = await fetch('/api/help/grievances/anonymous', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subject, description, siteId, categoryTopic: selectedCat?.nameEn }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to submit anonymous grievance.');
        setAnonReceipt({ refNo: data.refNo, pin: data.pin });
        return;
      }

      await apiFetch('/api/help/requests', {
        method: 'POST',
        body: JSON.stringify({
          kind: selectedCat?.kind || 'TICKET',
          categoryId,
          priority,
          subject,
          description,
          siteId,
          payload:
            selectedCat?.kind === 'DATA_CHANGE'
              ? {
                  field: dataChangeField,
                  newValue: dataChangeValue,
                  targetCollection: ['nationalId', 'bankAccount', 'iban'].includes(dataChangeField)
                    ? 'employeesPrivate'
                    : 'employees',
                }
              : {},
        }),
      });
      onCreated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (anonReceipt) {
    return (
      <div className="bg-white border border-emerald-200 rounded-2xl p-6 max-w-lg mx-auto space-y-4 text-center">
        <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
        <h2 className="text-lg font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'تم استلام الشكوى المجهولة بسرية تامة' : 'Anonymous Grievance Submitted'}
        </h2>
        <p className="text-xs text-[#64748B]">
          {lang === 'ar'
            ? 'لم يتم حفظ أي بيانات تدل على هويتك. احفظ رقم الإيصال والرمز السري للمتابعة والرد.'
            : 'Zero identity information was stored. Save this receipt number and private PIN to track status and reply.'}
        </p>
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4 space-y-2">
          <div className="text-xs text-[#64748B]">{lang === 'ar' ? 'رقم الإيصال' : 'Receipt Number'}</div>
          <div className="text-xl font-mono font-bold text-[#0F172A]">{anonReceipt.refNo}</div>
          <div className="text-xs text-[#64748B] pt-2">{lang === 'ar' ? 'الرمز السري الخاص (PIN)' : 'Private Tracking PIN'}</div>
          <div className="text-2xl font-mono font-bold text-[#0F766E] tracking-widest">{anonReceipt.pin}</div>
        </div>
        <button
          type="button"
          onClick={onCreated}
          className="min-h-[44px] px-5 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg"
        >
          {lang === 'ar' ? 'الذهاب إلى طلباتي' : 'Go to My Requests'}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-6 max-w-2xl space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[#0F172A]">
          {lang === 'ar' ? 'إنشاء طلب جديد' : 'Submit a New HR Request'}
        </h2>
        <p className="text-xs text-[#64748B]">
          {lang === 'ar' ? 'اختر التصنيف واكتب تفاصيل طلبك' : 'Pick a category and describe your request'}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'التصنيف' : 'Category'}</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {lang === 'ar' ? c.nameAr : c.nameEn}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'الأولوية' : 'Priority'}</label>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
          >
            <option value="LOW">{lang === 'ar' ? 'منخفضة' : 'Low'}</option>
            <option value="NORMAL">{lang === 'ar' ? 'عادية' : 'Normal'}</option>
            <option value="HIGH">{lang === 'ar' ? 'عالية' : 'High'}</option>
            <option value="URGENT">{lang === 'ar' ? 'عاجلة' : 'Urgent'}</option>
          </select>
        </div>
      </div>

      {selectedCat?.kind === 'GRIEVANCE' && (
        <label className="flex items-start gap-3 p-3 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer">
          <input
            type="checkbox"
            checked={isAnonymous}
            onChange={(e) => setIsAnonymous(e.target.checked)}
            className="mt-1 w-4 h-4 accent-[#0F766E]"
          />
          <span className="text-xs text-amber-900">
            <strong className="inline-flex items-center gap-1">
              <Lock className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'إرسال بشكل مجهول تماماً' : 'Submit completely anonymously'}
            </strong>
            <br />
            {lang === 'ar'
              ? 'لا يتم تخزين اسمك أو حسابك. ستتلقى رقم إيصال ورمز PIN لمتابعة الرد.'
              : 'Zero identity is stored. You will receive a receipt number and PIN to track follow-ups.'}
          </span>
        </label>
      )}

      {selectedCat?.kind === 'DATA_CHANGE' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-[#E2E8F0]">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'الحقل المطلوب تعديله' : 'Field to Update'}</label>
            <select
              value={dataChangeField}
              onChange={(e) => setDataChangeField(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
            >
              <option value="phone">{lang === 'ar' ? 'رقم الهاتف' : 'Phone Number'}</option>
              <option value="personalEmail">{lang === 'ar' ? 'البريد الشخصي' : 'Personal Email'}</option>
              <option value="address">{lang === 'ar' ? 'العنوان' : 'Address'}</option>
              <option value="emergencyContactPhone">{lang === 'ar' ? 'هاتف الطوارئ' : 'Emergency Contact Phone'}</option>
              <option value="bankAccount">{lang === 'ar' ? 'رقم الحساب البنكي' : 'Bank Account'}</option>
              <option value="iban">{lang === 'ar' ? 'رقم الآيبان (IBAN)' : 'IBAN'}</option>
              <option value="nationalId">{lang === 'ar' ? 'الرقم القومي' : 'National ID'}</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'القيمة الجديدة' : 'New Value'}</label>
            <input
              type="text"
              required
              value={dataChangeValue}
              onChange={(e) => setDataChangeValue(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
            />
          </div>
        </div>
      )}

      <div className="space-y-1">
        <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'الموضوع' : 'Subject'}</label>
        <input
          type="text"
          required
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder={lang === 'ar' ? 'مثال: استفسار عن ساعات إضافي شهر مارس' : 'e.g. Question about March overtime'}
          className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
        />
      </div>

      {suggested.length > 0 && (
        <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F766E]">
            <BookOpen className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'مقالات قد تساعدك فوراً:' : 'Helpful articles before you submit:'}</span>
          </div>
          {suggested.map((a) => (
            <div key={a.id} className="bg-white border border-teal-100 rounded-lg p-2.5 text-xs space-y-1">
              <div className="font-semibold text-[#0F172A]">{lang === 'ar' ? a.titleAr : a.titleEn}</div>
              <p className="text-[#64748B]">{lang === 'ar' ? a.bodyAr : a.bodyEn}</p>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1">
        <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'التفاصيل' : 'Description'}</label>
        <textarea
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
        />
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'الموقع / المشروع (اختياري)' : 'Site / Project (optional)'}</label>
        <input
          type="text"
          value={siteId}
          onChange={(e) => setSiteId(e.target.value)}
          placeholder="HQ / NAC-LOT-B"
          className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F766E] text-white text-sm font-medium rounded-lg hover:bg-[#0D9488] disabled:opacity-60"
      >
        {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        <span>{lang === 'ar' ? 'إرسال الطلب' : 'Submit Request'}</span>
      </button>
    </form>
  );
}

export function HelpdeskMyRequests({
  lang,
  onError,
}: {
  lang: Lang;
  onError: (msg: string) => void;
}) {
  const [rows, setRows] = useState<AnyDoc[]>([]);
  const [selected, setSelected] = useState<AnyDoc | null>(null);
  const [messages, setMessages] = useState<AnyDoc[]>([]);
  const [reply, setReply] = useState('');
  const [loading, setLoading] = useState(true);
  // Anonymous tracker
  const [trackRef, setTrackRef] = useState('');
  const [trackPin, setTrackPin] = useState('');
  const [tracked, setTracked] = useState<{ request: AnyDoc; messages: AnyDoc[] } | null>(null);
  const [trackReply, setTrackReply] = useState('');

  const load = () => {
    setLoading(true);
    apiFetch<AnyDoc[]>('/api/help/requests?scope=my')
      .then(setRows)
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const openDetail = async (id: string) => {
    try {
      const res = await apiFetch<{ request: AnyDoc; messages: AnyDoc[] }>(`/api/help/requests/${id}`);
      setSelected(res.request);
      setMessages(res.messages);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to open request.');
    }
  };

  const sendReply = async () => {
    if (!selected || !reply.trim()) return;
    try {
      const m = await apiFetch<AnyDoc>(`/api/help/requests/${selected.id}/message`, {
        method: 'POST',
        body: JSON.stringify({ body: reply.trim(), visibility: 'PUBLIC' }),
      });
      setMessages((prev) => [...prev, m]);
      setReply('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to send reply.');
    }
  };

  const rateCsat = async (rating: number) => {
    if (!selected) return;
    await apiFetch('/api/help/csat', {
      method: 'POST',
      body: JSON.stringify({ requestId: selected.id, rating }),
    });
    setSelected({ ...selected, csatRating: rating });
    load();
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/help/grievances/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refNo: trackRef.trim(), pin: trackPin.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Not found');
      setTracked(data);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tracking failed.');
    }
  };

  const handleTrackReply = async () => {
    if (!tracked || !trackReply.trim()) return;
    const res = await fetch('/api/help/grievances/track-reply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refNo: trackRef.trim(), pin: trackPin.trim(), body: trackReply.trim() }),
    });
    const m = await res.json();
    if (res.ok) {
      setTracked({ ...tracked, messages: [...tracked.messages, m] });
      setTrackReply('');
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'طلباتي' : 'My Requests'}
          </h3>
          {loading ? (
            <Loader2 className="w-5 h-5 animate-spin text-[#0F766E]" />
          ) : rows.length === 0 ? (
            <p className="text-xs text-[#64748B]">{lang === 'ar' ? 'لا توجد طلبات حتى الآن.' : 'No requests yet.'}</p>
          ) : (
            <div className="space-y-2">
              {rows.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => openDetail(r.id)}
                  className={`w-full text-start p-3 rounded-xl border transition-colors ${
                    selected?.id === r.id ? 'border-[#0F766E] bg-teal-50/40' : 'border-[#E2E8F0] hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0F766E]">{r.refNo}</span>
                    <span className={`px-2 py-0.5 text-[11px] font-medium rounded-full border ${STATUS_STYLE[r.status] || 'bg-slate-100'}`}>
                      {r.status}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-[#0F172A] mt-1">{r.subject}</div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">{String(r.createdAt || '').slice(0, 10)}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
          {!selected ? (
            <p className="text-xs text-[#64748B] py-8 text-center">
              {lang === 'ar' ? 'اختر طلباً لعرض المحادثة والتفاصيل.' : 'Select a request to view timeline and chat.'}
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div>
                  <div className="font-mono text-xs font-semibold text-[#0F766E]">{selected.refNo}</div>
                  <h4 className="text-sm font-semibold text-[#0F172A]">{selected.subject}</h4>
                </div>
                <span className={`px-2 py-0.5 text-[11px] font-medium rounded-full border ${STATUS_STYLE[selected.status] || ''}`}>
                  {selected.status}
                </span>
              </div>
              <p className="text-xs text-[#64748B] whitespace-pre-wrap">{selected.description}</p>

              <div className="space-y-2 max-h-60 overflow-y-auto py-1">
                {messages.map((m) => (
                  <div key={m.id} className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-2.5 text-xs">
                    <div className="flex justify-between text-[11px] text-[#64748B] mb-1">
                      <span className="font-semibold text-[#0F172A]">{m.senderName}</span>
                      <span>{String(m.createdAt || '').slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <p className="text-[#0F172A] whitespace-pre-wrap">{m.body}</p>
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder={lang === 'ar' ? 'اكتب ردك...' : 'Write a reply...'}
                  className="flex-1 min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                />
                <button
                  type="button"
                  onClick={sendReply}
                  className="min-h-[44px] px-4 py-2 bg-[#0F766E] text-white rounded-lg text-sm font-medium"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>

              {['RESOLVED', 'CLOSED'].includes(selected.status) && (
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-xs text-[#64748B]">{lang === 'ar' ? 'قيّم الخدمة:' : 'Rate this resolution:'}</span>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => rateCsat(n)}
                        className={`p-1.5 rounded ${Number(selected.csatRating || 0) >= n ? 'text-amber-500' : 'text-slate-300'}`}
                      >
                        <Star className="w-5 h-5 fill-current" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Anonymous Grievance Tracker */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
          <Lock className="w-4 h-4 text-[#0F766E]" />
          <span>{lang === 'ar' ? 'تتبع شكوى مجهولة برقم الإيصال والرمز السري' : 'Track Anonymous Grievance by Receipt & PIN'}</span>
        </div>
        <form onSubmit={handleTrack} className="flex flex-wrap gap-2">
          <input
            type="text"
            value={trackRef}
            onChange={(e) => setTrackRef(e.target.value)}
            placeholder="HD-2026-000001"
            className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono"
          />
          <input
            type="text"
            value={trackPin}
            onChange={(e) => setTrackPin(e.target.value)}
            placeholder="PIN (6 digits)"
            className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono w-36"
          />
          <button type="submit" className="min-h-[44px] px-4 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg">
            {lang === 'ar' ? 'تحقق' : 'Check Status'}
          </button>
        </form>
        {tracked && (
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-semibold">{tracked.request.refNo}</span>
              <span className="px-2 py-0.5 rounded-full bg-white border text-[11px]">{tracked.request.status}</span>
            </div>
            <div className="text-sm font-medium">{tracked.request.subject}</div>
            <div className="space-y-1.5">
              {tracked.messages.map((m) => (
                <div key={m.id} className="text-xs bg-white border border-[#E2E8F0] rounded-lg p-2">
                  <span className="font-semibold">{m.senderName}: </span>
                  {m.body}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={trackReply}
                onChange={(e) => setTrackReply(e.target.value)}
                placeholder={lang === 'ar' ? 'رد متابعة مجهول...' : 'Anonymous follow-up reply...'}
                className="flex-1 min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
              />
              <button type="button" onClick={handleTrackReply} className="min-h-[44px] px-4 py-2 bg-[#0F766E] text-white text-sm rounded-lg">
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
