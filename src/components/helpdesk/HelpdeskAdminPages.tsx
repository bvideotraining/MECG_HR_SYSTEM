import { useEffect, useState } from 'react';
import {
  BookOpen,
  Download,
  Loader2,
  Megaphone,
  Printer,
  Settings as SettingsIcon,
  ThumbsUp,
  UserPlus,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';

type AnyDoc = Record<string, any>;

export function HelpdeskKbPage({ lang }: { lang: Lang }) {
  const [articles, setArticles] = useState<AnyDoc[]>([]);
  const [announcements, setAnnouncements] = useState<AnyDoc[]>([]);
  const [q, setQ] = useState('');

  const load = () => {
    Promise.all([
      apiFetch<AnyDoc[]>('/api/help/articles').catch(() => []),
      apiFetch<AnyDoc[]>('/api/help/announcements').catch(() => []),
    ]).then(([a, ann]) => {
      setArticles(a);
      setAnnouncements(ann);
    });
  };
  useEffect(load, []);

  const filtered = articles.filter((a) => {
    const term = q.trim().toLowerCase();
    if (!term) return true;
    return `${a.titleEn} ${a.titleAr} ${a.bodyEn} ${a.bodyAr}`.toLowerCase().includes(term);
  });

  const vote = async (id: string, helpful: boolean) => {
    await apiFetch(`/api/help/articles/${id}/vote`, { method: 'POST', body: JSON.stringify({ helpful }) });
    load();
  };

  const markRead = async (id: string) => {
    await apiFetch(`/api/help/announcements/${id}/read`, { method: 'POST' });
    load();
  };

  return (
    <div className="space-y-5">
      {announcements.length > 0 && (
        <div className="space-y-2">
          {announcements.map((ann) => (
            <div key={ann.id} className="bg-teal-50/70 border border-teal-200 rounded-xl p-4 flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0F766E]">
                  <Megaphone className="w-4 h-4" />
                  <span>{lang === 'ar' ? ann.titleAr : ann.titleEn}</span>
                </div>
                <p className="text-xs text-[#334155]">{lang === 'ar' ? ann.bodyAr : ann.bodyEn}</p>
              </div>
              <button
                type="button"
                onClick={() => markRead(ann.id)}
                className="px-3 py-1.5 bg-white border border-teal-200 text-[#0F766E] text-xs font-medium rounded-lg"
              >
                {lang === 'ar' ? 'تمت القراءة' : 'Mark Read'} ({(ann.readBy || []).length})
              </button>
            </div>
          ))}
        </div>
      )}

      <input
        type="text"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={lang === 'ar' ? 'ابحث في قاعدة المعرفة...' : 'Search knowledge base...'}
        className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((a) => (
          <div key={a.id} className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
              <BookOpen className="w-4 h-4 text-[#0F766E]" />
              <span>{lang === 'ar' ? a.titleAr : a.titleEn}</span>
            </div>
            <p className="text-xs text-[#475569] leading-relaxed">{lang === 'ar' ? a.bodyAr : a.bodyEn}</p>
            <div className="pt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => vote(a.id, true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#E2E8F0] rounded-lg hover:bg-slate-50"
              >
                <ThumbsUp className="w-3.5 h-3.5 text-emerald-600" />
                <span>{a.helpfulYes || 0}</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HelpdeskSiteDeskPage({
  lang,
  onError,
}: {
  lang: Lang;
  onError: (msg: string) => void;
}) {
  const [workerName, setWorkerName] = useState('');
  const [siteId, setSiteId] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [receipt, setReceipt] = useState<AnyDoc | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await apiFetch<AnyDoc>('/api/help/requests', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'TICKET',
          categoryId: 'cat_general',
          subject,
          description,
          siteId,
          onBehalfWorkerName: workerName,
        }),
      });
      setReceipt(created);
      setWorkerName('');
      setSubject('');
      setDescription('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to log site request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-xl space-y-4">
      <form onSubmit={handleSubmit} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-base font-semibold text-[#0F172A]">
          <UserPlus className="w-5 h-5 text-[#0F766E]" />
          <span>{lang === 'ar' ? 'مكتب موارد بشرية الموقع (نيابة عن عامل)' : 'Site HR Desk (On-Behalf-Of Walk-In)'}</span>
        </div>
        <input
          type="text"
          required
          value={workerName}
          onChange={(e) => setWorkerName(e.target.value)}
          placeholder={lang === 'ar' ? 'اسم العامل' : 'Worker full name'}
          className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
        />
        <input
          type="text"
          value={siteId}
          onChange={(e) => setSiteId(e.target.value)}
          placeholder={lang === 'ar' ? 'اسم / كود الموقع' : 'Site / Project code'}
          className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
        />
        <input
          type="text"
          required
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder={lang === 'ar' ? 'موضوع الطلب' : 'Request subject'}
          className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
        />
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={lang === 'ar' ? 'تفاصيل إضافية...' : 'Details...'}
          className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
        />
        <button type="submit" disabled={submitting} className="min-h-[44px] px-5 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg">
          {submitting ? <Loader2 className="w-4 h-4 animate-spin inline" /> : (lang === 'ar' ? 'تسجيل وإصدار إيصال' : 'Log & Issue Receipt')}
        </button>
      </form>

      {receipt && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-600" />
            <div>
              <div className="text-xs text-emerald-800">{lang === 'ar' ? 'رقم الإيصال' : 'Receipt Number'}</div>
              <div className="font-mono text-lg font-bold text-emerald-950">{receipt.refNo}</div>
            </div>
          </div>
          <button type="button" onClick={() => window.print()} className="px-3 py-2 bg-white border border-emerald-300 rounded-lg text-xs font-medium inline-flex items-center gap-1">
            <Printer className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'طباعة' : 'Print'}</span>
          </button>
        </div>
      )}
    </div>
  );
}

export function HelpdeskReportsPage({ lang }: { lang: Lang }) {
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 max-w-xl space-y-4">
      <h3 className="text-base font-semibold text-[#0F172A]">
        {lang === 'ar' ? 'تقارير مكتب الخدمة' : 'Helpdesk Reports & Export'}
      </h3>
      <p className="text-xs text-[#64748B]">
        {lang === 'ar'
          ? 'قم بتصدير سجل التذاكر بصيغة CSV متوافقة مع Excel (مع دعم اللغة العربية).'
          : 'Export the full helpdesk ticket register as UTF-8 CSV for Excel analysis or print the current view.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <a
          href="/api/help/export"
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg"
        >
          <Download className="w-4 h-4" />
          <span>{lang === 'ar' ? 'تصدير CSV' : 'Export CSV'}</span>
        </a>
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 border border-[#E2E8F0] text-[#0F172A] text-sm font-medium rounded-lg"
        >
          <Printer className="w-4 h-4" />
          <span>{lang === 'ar' ? 'طباعة التقرير' : 'Print / PDF'}</span>
        </button>
      </div>
    </div>
  );
}

export function HelpdeskSettingsPage({
  lang,
  onError,
}: {
  lang: Lang;
  onError: (msg: string) => void;
}) {
  const [settings, setSettings] = useState<AnyDoc>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    apiFetch<AnyDoc>('/api/help/settings').then(setSettings).catch(() => {});
  }, []);

  const handleFile = (field: 'signatureDataUrl' | 'stampDataUrl', file?: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSettings((prev) => ({ ...prev, [field]: reader.result }));
      }
    };
    reader.readAsDataURL(file);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      const updated = await apiFetch<AnyDoc>('/api/help/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      setSettings(updated);
      setMsg(lang === 'ar' ? 'تم حفظ الإعدادات بنجاح.' : 'Settings saved.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const runJob = async (path: string) => {
    try {
      const res = await apiFetch<AnyDoc>(path, { method: 'POST' });
      setMsg(JSON.stringify(res));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Job failed.');
    }
  };

  return (
    <form onSubmit={save} className="bg-white border border-[#E2E8F0] rounded-xl p-5 max-w-2xl space-y-4">
      <div className="flex items-center gap-2 text-base font-semibold text-[#0F172A]">
        <SettingsIcon className="w-5 h-5 text-[#0F766E]" />
        <span>{lang === 'ar' ? 'إعدادات SLA والخطابات والأختام' : 'SLA, Auto-Close & Letter Seal Settings'}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <label className="text-xs font-medium">{lang === 'ar' ? 'بداية الدوام' : 'Work Start'}</label>
          <input
            type="time"
            value={settings.workStart || '09:00'}
            onChange={(e) => setSettings({ ...settings, workStart: e.target.value })}
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">{lang === 'ar' ? 'نهاية الدوام' : 'Work End'}</label>
          <input
            type="time"
            value={settings.workEnd || '17:00'}
            onChange={(e) => setSettings({ ...settings, workEnd: e.target.value })}
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">{lang === 'ar' ? 'أيام الإغلاق التلقائي' : 'Auto-Close Days'}</label>
          <input
            type="number"
            min={1}
            max={90}
            value={settings.autoCloseDays ?? 10}
            onChange={(e) => setSettings({ ...settings, autoCloseDays: Number(e.target.value) })}
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-xs font-medium">{lang === 'ar' ? 'اسم الشركة (عربي)' : 'Company Name (AR)'}</label>
          <input
            type="text"
            value={settings.companyNameAr || ''}
            onChange={(e) => setSettings({ ...settings, companyNameAr: e.target.value })}
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">{lang === 'ar' ? 'اسم الشركة (إنجليزي)' : 'Company Name (EN)'}</label>
          <input
            type="text"
            value={settings.companyNameEn || ''}
            onChange={(e) => setSettings({ ...settings, companyNameEn: e.target.value })}
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
        <div className="space-y-2">
          <label className="text-xs font-medium block">{lang === 'ar' ? 'صورة التوقيع (اختياري)' : 'Signature Image (optional)'}</label>
          <input type="file" accept="image/*" onChange={(e) => handleFile('signatureDataUrl', e.target.files?.[0])} className="text-xs" />
          {settings.signatureDataUrl && <img src={settings.signatureDataUrl} alt="Signature preview" className="h-12 object-contain border rounded p-1" />}
        </div>
        <div className="space-y-2">
          <label className="text-xs font-medium block">{lang === 'ar' ? 'صورة ختم الشركة (مع ختم افتراضي بديل)' : 'Company Stamp Image (clean fallback seal)'}</label>
          <input type="file" accept="image/*" onChange={(e) => handleFile('stampDataUrl', e.target.files?.[0])} className="text-xs" />
          {settings.stampDataUrl && <img src={settings.stampDataUrl} alt="Stamp preview" className="h-14 w-14 object-contain border rounded p-1" />}
        </div>
      </div>

      {msg && <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">{msg}</div>}

      <div className="flex flex-wrap gap-2 pt-2">
        <button type="submit" disabled={saving} className="min-h-[44px] px-5 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg">
          {saving ? <Loader2 className="w-4 h-4 animate-spin inline" /> : (lang === 'ar' ? 'حفظ الإعدادات' : 'Save Settings')}
        </button>
        <button type="button" onClick={() => runJob('/api/help/jobs/sla-check')} className="min-h-[44px] px-4 py-2 border border-[#E2E8F0] text-xs font-medium rounded-lg">
          Run SLA Check
        </button>
        <button type="button" onClick={() => runJob('/api/help/jobs/auto-close')} className="min-h-[44px] px-4 py-2 border border-[#E2E8F0] text-xs font-medium rounded-lg">
          Run Auto-Close Job
        </button>
      </div>
    </form>
  );
}
