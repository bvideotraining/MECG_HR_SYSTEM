import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Loader2,
  Lock,
  Printer,
  Send,
  ShieldAlert,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';

type AnyDoc = Record<string, any>;

function SimpleQrSvg({ value }: { value: string }) {
  // Deterministic compact matrix SVG representing verification code/URL visually
  const size = 21;
  const cells: React.ReactElement[] = [];
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const isFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      let dark = false;
      if (isFinder(r, c)) {
        const lr = r >= size - 7 ? r - (size - 7) : r;
        const lc = c >= size - 7 ? c - (size - 7) : c;
        dark = lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
      } else {
        const bit = ((hash ^ (r * 31 + c * 17)) >>> ((r + c) % 16)) & 1;
        dark = bit === 1;
      }
      if (dark) {
        cells.push(<rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0F172A" />);
      }
    }
  }
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-24 h-24 border border-slate-200 bg-white p-1 rounded">
      {cells}
    </svg>
  );
}

export function HelpdeskAgentQueue({
  lang,
  filterKind,
  canEdit,
  canApprove,
  onError,
}: {
  lang: Lang;
  filterKind?: string;
  canEdit: boolean;
  canApprove: boolean;
  onError: (msg: string) => void;
}) {
  const [rows, setRows] = useState<AnyDoc[]>([]);
  const [canned, setCanned] = useState<AnyDoc[]>([]);
  const [selected, setSelected] = useState<AnyDoc | null>(null);
  const [messages, setMessages] = useState<AnyDoc[]>([]);
  const [emp360, setEmp360] = useState<AnyDoc | null>(null);
  const [reply, setReply] = useState('');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'INTERNAL'>('PUBLIC');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (filterKind) params.set('kind', filterKind);
    if (statusFilter) params.set('status', statusFilter);
    if (search.trim()) params.set('q', search.trim());
    Promise.all([
      apiFetch<AnyDoc[]>(`/api/help/requests?${params.toString()}`),
      apiFetch<AnyDoc[]>('/api/help/canned').catch(() => []),
    ])
      .then(([r, c]) => {
        setRows(r);
        setCanned(c);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(load, [filterKind, statusFilter]);

  const openTicket = async (id: string) => {
    try {
      const res = await apiFetch<{ request: AnyDoc; messages: AnyDoc[] }>(`/api/help/requests/${id}`);
      setSelected(res.request);
      setMessages(res.messages);
      setEmp360(null);
      if (res.request.requesterEmpId && !res.request.isAnonymous) {
        apiFetch<AnyDoc>(`/api/help/emp360/${res.request.requesterEmpId}`)
          .then(setEmp360)
          .catch(() => {});
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to open ticket.');
    }
  };

  const sendMsg = async () => {
    if (!selected || !reply.trim()) return;
    try {
      const m = await apiFetch<AnyDoc>(`/api/help/requests/${selected.id}/message`, {
        method: 'POST',
        body: JSON.stringify({ body: reply.trim(), visibility }),
      });
      setMessages((prev) => [...prev, m]);
      setReply('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to send message.');
    }
  };

  const changeStatus = async (status: string) => {
    if (!selected) return;
    try {
      await apiFetch(`/api/help/requests/${selected.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      setSelected({ ...selected, status });
      load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const extendAutoClose = async () => {
    if (!selected) return;
    try {
      const res = await apiFetch<{ autoCloseAt: string }>(`/api/help/requests/${selected.id}/extend-autoclose`, {
        method: 'PATCH',
        body: JSON.stringify({ extraDays: 10 }),
      });
      setSelected({ ...selected, autoCloseAt: res.autoCloseAt });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to extend auto-close.');
    }
  };

  const applyDataChange = async () => {
    if (!selected) return;
    try {
      await apiFetch(`/api/help/data-changes/${selected.id}/apply`, { method: 'POST' });
      setSelected({ ...selected, status: 'RESOLVED' });
      load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to apply data change.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && load()}
          placeholder={lang === 'ar' ? 'بحث برقم التذكرة أو الموضوع...' : 'Search ref no or subject...'}
          className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white flex-1 min-w-[200px]"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
        >
          <option value="">{lang === 'ar' ? 'كل الحالات' : 'All Statuses'}</option>
          <option value="NEW">NEW</option>
          <option value="ASSIGNED">ASSIGNED</option>
          <option value="IN_PROGRESS">IN_PROGRESS</option>
          <option value="WAITING_EMPLOYEE">WAITING_EMPLOYEE</option>
          <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
          <option value="RESOLVED">RESOLVED</option>
          <option value="CLOSED">CLOSED</option>
        </select>
        <button type="button" onClick={load} className="min-h-[44px] px-4 py-2 bg-[#0F766E] text-white text-sm rounded-lg">
          {lang === 'ar' ? 'تحديث' : 'Refresh'}
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 text-xs font-semibold text-[#64748B] flex items-center justify-between">
            <span>{lang === 'ar' ? 'قائمة الطلبات' : 'Queue'}</span>
            <span>{rows.length}</span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
            {loading ? (
              <div className="p-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-[#0F766E]" /></div>
            ) : rows.length === 0 ? (
              <div className="p-6 text-xs text-[#64748B] text-center">
                {lang === 'ar' ? 'لا توجد طلبات مطابقة.' : 'No matching requests.'}
              </div>
            ) : (
              rows.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => openTicket(r.id)}
                  className={`w-full text-start p-3.5 hover:bg-slate-50 transition-colors ${
                    selected?.id === r.id ? 'bg-teal-50/60' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#0F766E] flex items-center gap-1">
                      {r.isAnonymous && <Lock className="w-3 h-3 text-amber-600" />}
                      {r.refNo}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-medium">{r.status}</span>
                  </div>
                  <div className="text-sm font-medium text-[#0F172A] truncate mt-1">{r.subject}</div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">
                    {r.isAnonymous ? (lang === 'ar' ? 'مجهول' : 'Anonymous') : r.requesterName} · {r.priority}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="xl:col-span-2 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
            {!selected ? (
              <div className="py-12 text-center text-xs text-[#64748B]">
                {lang === 'ar' ? 'اختر تذكرة من القائمة للعمل عليها.' : 'Select a ticket from the queue to inspect and reply.'}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <div className="font-mono text-xs font-semibold text-[#0F766E]">
                      {selected.refNo} · {selected.kind}
                    </div>
                    <h3 className="text-base font-semibold text-[#0F172A]">{selected.subject}</h3>
                  </div>
                  {canEdit && (
                    <select
                      value={selected.status}
                      onChange={(e) => changeStatus(e.target.value)}
                      className="min-h-[38px] px-2.5 py-1 text-xs font-medium border border-[#E2E8F0] rounded-lg bg-white"
                    >
                      <option value="NEW">NEW</option>
                      <option value="ASSIGNED">ASSIGNED</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="WAITING_EMPLOYEE">WAITING_EMPLOYEE</option>
                      <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
                      <option value="RESOLVED">RESOLVED</option>
                      <option value="CLOSED">CLOSED</option>
                      <option value="CANCELLED">CANCELLED</option>
                    </select>
                  )}
                </div>

                <p className="text-sm text-[#334155] whitespace-pre-wrap">{selected.description}</p>

                {selected.kind === 'DATA_CHANGE' && selected.payload?.field && (
                  <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <strong className="text-purple-900">{lang === 'ar' ? 'تعديل مطلوب:' : 'Requested Change:'}</strong>{' '}
                      <span className="font-mono">{selected.payload.field}</span> → <strong>{selected.payload.newValue}</strong>
                    </div>
                    {canApprove && selected.status !== 'RESOLVED' && (
                      <button
                        type="button"
                        onClick={applyDataChange}
                        className="px-3 py-1.5 bg-[#0F766E] text-white rounded-lg font-medium"
                      >
                        {lang === 'ar' ? 'اعتماد وتطبيق' : 'Approve & Apply'}
                      </button>
                    )}
                  </div>
                )}

                {selected.status === 'RESOLVED' && canEdit && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-emerald-900">
                      {lang === 'ar' ? 'الإغلاق التلقائي في:' : 'Auto-close scheduled:'}{' '}
                      <strong className="font-mono">{String(selected.autoCloseAt || '').slice(0, 10) || '-'}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={extendAutoClose}
                      className="px-3 py-1.5 bg-white border border-emerald-300 text-emerald-800 rounded-lg font-medium"
                    >
                      {lang === 'ar' ? 'تمديد +10 أيام' : 'Extend +10 days'}
                    </button>
                  </div>
                )}

                <div className="space-y-2 max-h-64 overflow-y-auto py-1">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-lg p-2.5 text-xs border ${
                        m.visibility === 'INTERNAL'
                          ? 'bg-amber-50 border-amber-200'
                          : 'bg-[#F8FAFC] border-[#E2E8F0]'
                      }`}
                    >
                      <div className="flex justify-between text-[11px] text-[#64748B] mb-1">
                        <span className="font-semibold text-[#0F172A]">
                          {m.senderName} {m.visibility === 'INTERNAL' ? '(Internal Note)' : ''}
                        </span>
                        <span>{String(m.createdAt || '').slice(0, 16).replace('T', ' ')}</span>
                      </div>
                      <p className="whitespace-pre-wrap text-[#0F172A]">{m.body}</p>
                    </div>
                  ))}
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVisibility('PUBLIC')}
                      className={`px-2.5 py-1 text-xs rounded-lg border ${visibility === 'PUBLIC' ? 'bg-[#0F766E] text-white border-[#0F766E]' : 'bg-white border-[#E2E8F0]'}`}
                    >
                      {lang === 'ar' ? 'رد للموظف' : 'Public Reply'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibility('INTERNAL')}
                      className={`px-2.5 py-1 text-xs rounded-lg border ${visibility === 'INTERNAL' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white border-[#E2E8F0]'}`}
                    >
                      {lang === 'ar' ? 'ملاحظة داخلية' : 'Internal Note'}
                    </button>
                    {canned.length > 0 && (
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const c = canned.find((x) => x.id === e.target.value);
                          if (c) {
                            const txt = (lang === 'ar' ? c.bodyAr : c.bodyEn)
                              .replace('{{employeeName}}', selected.requesterName || '')
                              .replace('{{refNo}}', selected.refNo || '');
                            setReply(txt);
                          }
                        }}
                        className="px-2 py-1 text-xs border border-[#E2E8F0] rounded-lg bg-white"
                      >
                        <option value="">{lang === 'ar' ? 'رد جاهز...' : 'Canned reply...'}</option>
                        {canned.map((c) => (
                          <option key={c.id} value={c.id}>{lang === 'ar' ? c.titleAr : c.titleEn}</option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <textarea
                      rows={2}
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      placeholder={lang === 'ar' ? 'اكتب رسالتك...' : 'Write your message...'}
                      className="flex-1 px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={sendMsg}
                      className="px-4 py-2 bg-[#0F766E] text-white rounded-lg text-sm font-medium"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Employee 360 Side Panel */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
              <User className="w-4 h-4 text-[#0F766E]" />
              <span>{lang === 'ar' ? 'ملف الموظف 360' : 'Employee 360'}</span>
            </div>
            {!emp360 ? (
              <p className="text-xs text-[#64748B]">
                {selected?.isAnonymous
                  ? (lang === 'ar' ? 'حالة مجهولة — لا توجد بيانات هوية.' : 'Anonymous case — identity hidden.')
                  : (lang === 'ar' ? 'اختر تذكرة لعرض ملخص الموظف.' : 'Select a non-anonymous ticket to inspect summary.')}
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <div className="font-semibold text-sm text-[#0F172A]">{emp360.employee.nameEn}</div>
                  <div className="text-[#64748B]">{emp360.employee.nameAr}</div>
                  <div className="font-mono text-[#0F766E]">{emp360.employee.empNo}</div>
                  <div className="text-[#64748B]">{emp360.employee.jobTitle}</div>
                  <div className="text-[#64748B]">{emp360.employee.workEmail}</div>
                </div>
                <div className="border-t border-slate-100 pt-2">
                  <div className="font-semibold text-[#0F172A] mb-1">{lang === 'ar' ? 'أرصدة الإجازات' : 'Leave Balances'}</div>
                  {emp360.leaveSummary.length === 0 ? (
                    <span className="text-[#64748B]">—</span>
                  ) : (
                    emp360.leaveSummary.map((b: AnyDoc) => (
                      <div key={b.id} className="flex justify-between py-0.5">
                        <span className="text-[#64748B]">{b.typeCode || b.typeId}</span>
                        <span className="font-semibold tabular-nums">{b.remaining ?? b.balance ?? 0}</span>
                      </div>
                    ))
                  )}
                </div>
                <div className="border-t border-slate-100 pt-2">
                  <div className="font-semibold text-[#0F172A] mb-1">{lang === 'ar' ? 'آخر سجلات الحضور' : 'Recent Attendance'}</div>
                  <div className="text-[#64748B]">{emp360.recentAttendance.length} records loaded</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function HelpdeskLettersPage({
  lang,
  canApprove,
  canSalary,
  onError,
}: {
  lang: Lang;
  canApprove: boolean;
  canSalary: boolean;
  onError: (msg: string) => void;
}) {
  const [letters, setLetters] = useState<AnyDoc[]>([]);
  const [types, setTypes] = useState<AnyDoc[]>([]);
  const [templates, setTemplates] = useState<AnyDoc[]>([]);
  const [settings, setSettings] = useState<AnyDoc>({});
  const [letterTypeId, setLetterTypeId] = useState('ltr_emp_verify');
  const [templateId, setTemplateId] = useState('ltpl_emp_verify_ar');
  const [addressee, setAddressee] = useState('');
  const [salaryAmount, setSalaryAmount] = useState('');
  const [preview, setPreview] = useState<AnyDoc | null>(null);

  const load = () => {
    Promise.all([
      apiFetch<AnyDoc[]>('/api/help/letters').catch(() => []),
      apiFetch<AnyDoc[]>('/api/help/letter-types').catch(() => []),
      apiFetch<AnyDoc[]>('/api/help/letter-templates').catch(() => []),
      apiFetch<AnyDoc>('/api/help/settings').catch(() => ({})),
    ]).then(([l, ty, tp, s]) => {
      setLetters(l);
      setTypes(ty);
      setTemplates(tp);
      setSettings(s);
    });
  };

  useEffect(load, []);

  const selectedType = types.find((t) => t.id === letterTypeId);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch<AnyDoc>('/api/help/letters', {
        method: 'POST',
        body: JSON.stringify({
          letterTypeId,
          templateId,
          addressee: addressee.trim() || 'إلى من يهمه الأمر / To Whom It May Concern',
          salaryAmount: selectedType?.includesSalary && canSalary ? salaryAmount : '',
        }),
      });
      setAddressee('');
      setSalaryAmount('');
      load();
      if (created.status === 'ISSUED') setPreview(created);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to request letter.');
    }
  };

  const handleIssue = async (id: string) => {
    await apiFetch(`/api/help/letters/${id}/issue`, { method: 'POST' });
    load();
  };

  const handleRevoke = async (id: string) => {
    await apiFetch(`/api/help/letters/${id}/revoke`, { method: 'POST', body: JSON.stringify({ reason: 'Revoked by HR' }) });
    load();
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleRequest} className="bg-white border border-[#E2E8F0] rounded-xl p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#0F766E]" />
          <span>{lang === 'ar' ? 'طلب خطاب رسمي جديد' : 'Request Official Letter'}</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={letterTypeId}
            onChange={(e) => setLetterTypeId(e.target.value)}
            className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
          >
            {types.map((t) => (
              <option key={t.id} value={t.id}>{lang === 'ar' ? t.nameAr : t.nameEn}</option>
            ))}
          </select>
          <select
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
          >
            {templates.map((tp) => (
              <option key={tp.id} value={tp.id}>{lang === 'ar' ? tp.titleAr : tp.titleEn}</option>
            ))}
          </select>
          <input
            type="text"
            value={addressee}
            onChange={(e) => setAddressee(e.target.value)}
            placeholder={lang === 'ar' ? 'موجه إلى (مثال: بنك مصر)' : 'Addressed to (e.g. CIB Bank)'}
            className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
          />
        </div>
        {selectedType?.includesSalary && canSalary && (
          <input
            type="text"
            value={salaryAmount}
            onChange={(e) => setSalaryAmount(e.target.value)}
            placeholder={lang === 'ar' ? 'الراتب الإجمالي (مرئي فقط لصلاحية salary)' : 'Gross salary (helpdesk.salary only)'}
            className="min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg w-full sm:w-72"
          />
        )}
        <button type="submit" className="min-h-[44px] px-5 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg">
          {lang === 'ar' ? 'إصدار / طلب الخطاب' : 'Generate / Request Letter'}
        </button>
      </form>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-[#64748B]">
            <tr>
              <th className="text-start px-4 py-3">Ref</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'النوع' : 'Type'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'الموظف' : 'Employee'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
              <th className="text-end px-4 py-3">{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {letters.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0F766E]">{l.refNo}</td>
                <td className="px-4 py-3">{lang === 'ar' ? l.letterTypeNameAr : l.letterTypeNameEn}</td>
                <td className="px-4 py-3">{lang === 'ar' ? l.employeeNameAr : l.employeeNameEn}</td>
                <td className="px-4 py-3 text-xs font-medium">{l.status}</td>
                <td className="px-4 py-3 text-end space-x-2 rtl:space-x-reverse">
                  <button
                    type="button"
                    onClick={() => setPreview(l)}
                    className="px-2.5 py-1 text-xs border border-[#E2E8F0] rounded-lg hover:bg-slate-50"
                  >
                    <Printer className="w-3.5 h-3.5 inline me-1" />
                    {lang === 'ar' ? 'طباعة' : 'Print'}
                  </button>
                  {canApprove && l.status === 'PENDING_APPROVAL' && (
                    <button type="button" onClick={() => handleIssue(l.id)} className="px-2.5 py-1 text-xs bg-[#0F766E] text-white rounded-lg">
                      {lang === 'ar' ? 'اعتماد وإصدار' : 'Issue'}
                    </button>
                  )}
                  {canApprove && l.status === 'ISSUED' && (
                    <button type="button" onClick={() => handleRevoke(l.id)} className="px-2.5 py-1 text-xs bg-rose-50 text-rose-700 border border-rose-200 rounded-lg">
                      {lang === 'ar' ? 'إلغاء' : 'Revoke'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Native Arabic HTML-to-Print Preview Modal */}
      {preview && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-3xl p-6 sm:p-10 space-y-6 shadow-xl print:border-0 print:shadow-none print:max-w-none" style={{ fontFamily: "'IBM Plex Sans Arabic', Inter, sans-serif" }}>
            <div className="flex items-center justify-between print:hidden">
              <div className="text-xs font-mono text-[#64748B]">{preview.refNo}</div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-[#0F766E] text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>{lang === 'ar' ? 'طباعة / حفظ PDF' : 'Print / Save PDF'}</span>
                </button>
                <button type="button" onClick={() => setPreview(null)} className="p-2 text-[#64748B]">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="border-b-2 border-[#0F766E] pb-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-xl font-bold text-[#0F172A]">{settings.companyNameAr || 'مجموعة البناء للمقاولات'}</div>
                <div className="text-sm text-[#64748B]">{settings.companyNameEn || 'Al-Binaa Construction Group'}</div>
              </div>
              <div className="text-end text-xs text-[#64748B] font-mono space-y-0.5">
                <div>Ref: {preview.refNo}</div>
                <div>Date: {String(preview.issuedAt || preview.createdAt || '').slice(0, 10)}</div>
              </div>
            </div>

            <div
              dir={preview.lang === 'AR' ? 'rtl' : 'auto'}
              className="py-6 text-[15px] leading-9 text-[#0F172A] whitespace-pre-wrap min-h-[220px]"
            >
              {preview.renderedBody}
            </div>

            <div className="pt-6 border-t border-slate-200 flex flex-wrap items-end justify-between gap-6">
              <div className="flex items-center gap-3">
                <SimpleQrSvg value={`${window.location.origin}/verify/${preview.refNo}/${preview.verifyCode}`} />
                <div className="text-[11px] text-[#64748B] space-y-0.5">
                  <div className="font-semibold text-[#0F172A]">Verify Online / التحقق الإلكتروني</div>
                  <div className="font-mono">/verify/{preview.refNo}/{preview.verifyCode}</div>
                </div>
              </div>

              <div className="text-center space-y-2 min-w-[180px]">
                <div className="flex items-center justify-center gap-3">
                  {settings.signatureDataUrl ? (
                    <img src={settings.signatureDataUrl} alt="Signature" className="h-12 object-contain" />
                  ) : (
                    <div className="text-xs italic text-[#0F766E] font-serif border-b border-[#0F766E]/40 px-4 py-1">
                      Authorized Signature
                    </div>
                  )}
                  {settings.stampDataUrl ? (
                    <img src={settings.stampDataUrl} alt="Company Stamp" className="h-16 w-16 object-contain" />
                  ) : (
                    <div className="w-16 h-16 rounded-full border-2 border-dashed border-[#0F766E] flex flex-col items-center justify-center text-[9px] font-bold text-[#0F766E] leading-tight">
                      <span>OFFICIAL</span>
                      <span>HR SEAL</span>
                    </div>
                  )}
                </div>
                <div className="text-xs font-semibold text-[#0F172A]">{settings.signatoryNameAr || 'مدير الموارد البشرية'}</div>
                <div className="text-[11px] text-[#64748B]">{settings.signatoryTitleEn || 'Human Resources Department'}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function HelpdeskServicesPage({
  lang,
  onCreated,
  onError,
}: {
  lang: Lang;
  onCreated: () => void;
  onError: (msg: string) => void;
}) {
  const [services, setServices] = useState<AnyDoc[]>([]);
  const [submitting, setSubmitting] = useState('');

  useEffect(() => {
    apiFetch<AnyDoc[]>('/api/help/services').then(setServices).catch(() => {});
  }, []);

  const requestService = async (srv: AnyDoc) => {
    setSubmitting(srv.id);
    try {
      await apiFetch('/api/help/requests', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'SERVICE',
          categoryId: 'cat_service',
          queueId: srv.queueId || 'q_services',
          subject: lang === 'ar' ? srv.nameAr : srv.nameEn,
          description: `Internal service request: ${srv.nameEn} (${srv.code})`,
          payload: { serviceId: srv.id, serviceCode: srv.code },
        }),
      });
      onCreated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to submit service request.');
    } finally {
      setSubmitting('');
    }
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {services.map((srv) => (
        <div key={srv.id} className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3 flex flex-col justify-between">
          <div className="space-y-1.5">
            <div className="w-10 h-10 rounded-lg bg-cyan-50 text-[#0E7490] flex items-center justify-center">
              <Wrench className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-semibold text-[#0F172A]">{lang === 'ar' ? srv.nameAr : srv.nameEn}</h3>
            <p className="text-xs text-[#64748B]">
              {lang === 'ar' ? `الوقت المتوقع: ${srv.slaDays} أيام` : `Target SLA: ${srv.slaDays} days`}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting === srv.id}
            onClick={() => requestService(srv)}
            className="min-h-[44px] w-full px-4 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg hover:bg-[#0D9488] disabled:opacity-60"
          >
            {submitting === srv.id ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : (lang === 'ar' ? 'تقديم طلب' : 'Request Service')}
          </button>
        </div>
      ))}
    </div>
  );
}
