import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2, Send, Power, X } from 'lucide-react';
import type { WebhookConfig, WebhookEvent } from '../types.ts';
import { t, type Lang } from '../i18n.ts';
import { apiFetch } from '../lib/api.ts';

interface WebhooksViewProps {
  lang: Lang;
  canEdit: boolean;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const ALL_EVENTS: WebhookEvent[] = ['employee.created', 'employee.updated', 'employee.terminated'];

export function WebhooksView({ lang, canEdit, onError, onNotice }: WebhooksViewProps) {
  const [hooks, setHooks] = useState<WebhookConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<WebhookEvent[]>(['employee.created', 'employee.updated', 'employee.terminated']);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ webhooks: WebhookConfig[] }>('/api/webhooks');
      setHooks(res.webhooks || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load webhooks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/webhooks', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), url: url.trim(), events, active: true }),
      });
      setShowAdd(false);
      setName('');
      setUrl('');
      await load();
      onNotice('Webhook added.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add webhook.');
    }
  };

  const handleToggle = async (h: WebhookConfig) => {
    try {
      await apiFetch(`/api/webhooks/${h.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !h.active }),
      });
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/webhooks/${id}`, { method: 'DELETE' });
      setHooks((prev) => prev.filter((h) => h.id !== id));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleTest = async (id: string) => {
    try {
      await apiFetch(`/api/webhooks/${id}/test`, { method: 'POST' });
      await load();
      onNotice('Test event dispatched with HMAC-SHA256 signature.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Test dispatch failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
            {t(lang, 'webhooksTitle')}
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {lang === 'ar'
              ? 'إرسال أحداث الموظفين الموقعة بـ HMAC-SHA256 مع 3 محاولات إعادة إرسال'
              : 'POST signed HMAC-SHA256 payloads (3 retries) on employee lifecycle events.'}
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F766E] text-white text-xs font-medium rounded-lg hover:bg-[#0D9488]"
          >
            <Plus className="w-4 h-4" />
            {t(lang, 'addWebhook')}
          </button>
        )}
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />)}
          </div>
        ) : hooks.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#64748B]">{t(lang, 'noResults')}</div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {hooks.map((h) => (
              <div key={h.id} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F8FAFC]">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm text-[#0F172A]">{h.name}</span>
                    <span className={`text-xs font-medium ${h.active ? 'text-[#16A34A]' : 'text-[#D97706]'}`}>
                      · {h.active ? t(lang, 'statusActive') : 'Paused'}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-[#64748B] truncate max-w-lg">{h.url}</div>
                  <div className="text-xs text-[#64748B]">
                    {h.events.join(' · ')}
                    {h.lastDeliveredAt && ` · Last HTTP ${h.lastStatus || 0}`}
                  </div>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-1">
                    <button onClick={() => handleTest(h.id)} title={t(lang, 'testWebhooks')} className="p-2 text-[#64748B] hover:text-[#0F766E] rounded-lg hover:bg-slate-100">
                      <Send className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleToggle(h)} title={h.active ? t(lang, 'deactivate') : t(lang, 'activate')} className="p-2 text-[#64748B] hover:text-[#0F766E] rounded-lg hover:bg-slate-100">
                      <Power className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleDelete(h.id)} title={t(lang, 'delete')} className="p-2 text-[#64748B] hover:text-[#DC2626] rounded-lg hover:bg-red-50">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={handleAdd} className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0F172A]">{t(lang, 'addWebhook')}</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-[#64748B]"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#0F172A]">Name</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#0F172A]">Endpoint URL</label>
              <input type="url" required placeholder="https://..." value={url} onChange={(e) => setUrl(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#0F172A]">Events</label>
              <div className="space-y-1">
                {ALL_EVENTS.map((ev) => (
                  <label key={ev} className="flex items-center gap-2 text-xs text-[#0F172A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={events.includes(ev)}
                      onChange={() =>
                        setEvents((prev) =>
                          prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]
                        )
                      }
                      className="accent-[#0F766E]"
                    />
                    <span className="font-mono">{ev}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg">{t(lang, 'cancel')}</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg">{t(lang, 'save')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
