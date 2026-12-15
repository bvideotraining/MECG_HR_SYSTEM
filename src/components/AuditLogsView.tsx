import { useEffect, useState } from 'react';
import type { AuditLog } from '../types.ts';
import { t, type Lang } from '../i18n.ts';
import { apiFetch } from '../lib/api.ts';

interface AuditLogsViewProps {
  lang: Lang;
  onError: (msg: string) => void;
}

export function AuditLogsView({ lang, onError }: AuditLogsViewProps) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ logs: AuditLog[] }>('/api/audit-logs')
      .then((res) => setLogs(res.logs || []))
      .catch((err) => onError(err instanceof Error ? err.message : 'Failed to load audit logs.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
          {t(lang, 'auditTitle')}
        </h1>
        <p className="text-sm text-[#64748B] mt-0.5">
          {lang === 'ar'
            ? 'سجل غير قابل للتعديل لجميع التغييرات مع مقارنة قبل وبعد'
            : 'Immutable server-written trail of before/after mutations.'}
        </p>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />)}
          </div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#64748B]">{t(lang, 'noResults')}</div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {logs.map((log) => {
              const expanded = expandedId === log.id;
              return (
                <div key={log.id} className="p-4 space-y-2 hover:bg-[#F8FAFC]">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : log.id)}
                    className="w-full text-start flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-sm font-medium text-[#0F172A]">
                        <span className="font-mono text-xs text-[#0F766E] me-2">{log.action}</span>
                        <span>{log.entityType}</span>
                        <span className="text-xs text-[#64748B] font-mono ms-2">{log.entityId}</span>
                      </div>
                      <div className="text-xs text-[#64748B]">{log.actorEmail}</div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[#64748B]">
                      {new Date(log.timestamp).toLocaleString()}
                    </span>
                  </button>
                  {expanded && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 text-[11px] font-mono">
                      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3 overflow-x-auto">
                        <div className="text-[#64748B] font-sans font-medium mb-1">Before</div>
                        <pre className="whitespace-pre-wrap break-all text-[#0F172A]">
                          {JSON.stringify(log.before, null, 2)}
                        </pre>
                      </div>
                      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3 overflow-x-auto">
                        <div className="text-[#64748B] font-sans font-medium mb-1">After</div>
                        <pre className="whitespace-pre-wrap break-all text-[#0F172A]">
                          {JSON.stringify(log.after, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
