import { useState, useEffect, useCallback } from 'react';
import { MapPin, Plus, RefreshCw, Users, Clock, AlertTriangle, CheckCircle2, Pencil, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type {
  AttendanceDay,
  AttendanceSchedule,
  AttendanceSite,
  Employee,
} from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';

// =========================================================================
// 1. DASHBOARD
// =========================================================================
export function AttendanceDashboard({
  lang,
  sites,
  onNavigate,
}: {
  lang: Lang;
  sites: AttendanceSite[];
  onNavigate: (tab: string) => void;
}) {
  const ar = lang === 'ar';
  const [siteFilter, setSiteFilter] = useState('');
  const [data, setData] = useState<{
    date: string;
    totalPresent: number;
    totalLate: number;
    totalAbsent: number;
    notPunched: number;
    pendingReviews: number;
    missingPunches: number;
    pendingOvertime: number;
    bySite: Array<{ siteId: string; present: number; late: number; absent: number }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = siteFilter ? `?siteId=${encodeURIComponent(siteFilter)}` : '';
      const res = await apiFetch<NonNullable<typeof data>>(`/api/attendance/dashboard${q}`);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [siteFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const kpis = [
    { labelEn: 'Present Today', labelAr: 'الحضور اليوم', val: data?.totalPresent ?? 0, tone: 'text-emerald-700', bg: 'bg-emerald-50', icon: CheckCircle2 },
    { labelEn: 'Late', labelAr: 'متأخر', val: data?.totalLate ?? 0, tone: 'text-amber-700', bg: 'bg-amber-50', icon: Clock },
    { labelEn: 'Absent', labelAr: 'غائب', val: data?.totalAbsent ?? 0, tone: 'text-red-700', bg: 'bg-red-50', icon: Users },
    { labelEn: 'Review Queue', labelAr: 'قائمة المراجعة', val: data?.pendingReviews ?? 0, tone: 'text-[#0F766E]', bg: 'bg-teal-50', icon: AlertTriangle, tab: 'review' },
    { labelEn: 'Missing Punches', labelAr: 'بصمات ناقصة', val: data?.missingPunches ?? 0, tone: 'text-slate-800', bg: 'bg-slate-100', icon: Clock, tab: 'review' },
    { labelEn: 'Pending Overtime', labelAr: 'إضافي معلق', val: data?.pendingOvertime ?? 0, tone: 'text-indigo-700', bg: 'bg-indigo-50', icon: Clock, tab: 'overtime' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {ar ? 'لوحة الحضور والانصراف المباشرة' : 'Live Attendance Dashboard'}
          </h2>
          <p className="text-xs text-slate-500">{data?.date || new Date().toISOString().slice(0, 10)}</p>
        </div>
        <div className="flex items-center gap-2">
          <div>
            <label className="sr-only">{ar ? 'تصفية حسب الموقع' : 'Filter by Site'}</label>
            <select
              value={siteFilter}
              onChange={(e) => setSiteFilter(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="">{ar ? 'كل المواقع' : 'All Sites'}</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {ar ? s.nameAr : s.nameEn}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={load}
            className="min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <button
              key={k.labelEn}
              type="button"
              onClick={() => k.tab && onNavigate(k.tab)}
              className={`text-start bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0F766E]/50 transition ${k.tab ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <div className={`w-8 h-8 rounded-lg ${k.bg} ${k.tone} flex items-center justify-center mb-2`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="text-2xl font-bold text-slate-900">{k.val}</div>
              <div className="text-xs text-slate-500 mt-0.5">{ar ? k.labelAr : k.labelEn}</div>
            </button>
          );
        })}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            {ar ? 'الحضور حسب الموقع' : 'Headcount by Site'}
          </h3>
          <span className="text-xs text-slate-500">{ar ? 'لم يسجل بعد' : 'Not yet punched'}: {data?.notPunched ?? 0}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-start px-4 py-2.5">{ar ? 'الموقع' : 'Site'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'حاضر' : 'Present'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'متأخر' : 'Late'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'غائب' : 'Absent'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.bySite || []).map((row) => {
                const s = sites.find((x) => x.id === row.siteId);
                return (
                  <tr key={row.siteId}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {s ? `${s.code} — ${ar ? s.nameAr : s.nameEn}` : row.siteId}
                    </td>
                    <td className="px-4 py-2.5 text-emerald-700 font-semibold">{row.present}</td>
                    <td className="px-4 py-2.5 text-amber-700 font-semibold">{row.late}</td>
                    <td className="px-4 py-2.5 text-red-700 font-semibold">{row.absent}</td>
                  </tr>
                );
              })}
              {!data?.bySite?.length && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                    {ar ? 'لا توجد بيانات حضور لليوم بعد.' : 'No attendance records recorded for today yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 2. REGISTER
// =========================================================================
export function AttendanceRegisterPage({
  lang,
  sites,
  employees,
  timezone = 'Africa/Cairo',
}: {
  lang: Lang;
  sites: AttendanceSite[];
  employees: Employee[];
  timezone?: string;
}) {
  const ar = lang === 'ar';
  const formatTime = (iso?: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(11, 16);
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(d);
    } catch {
      return iso.slice(11, 16);
    }
  };
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [siteId, setSiteId] = useState('');
  const [days, setDays] = useState<AttendanceDay[]>([]);
  const [loading, setLoading] = useState(false);
  const [mapModal, setMapModal] = useState<{
    title: string;
    subtitle: string;
    lat: number;
    lng: number;
    accuracy?: number;
    distanceMeters?: number;
    source: 'PUNCH' | 'SITE';
  } | null>(null);
  const [zoom, setZoom] = useState(16);

  const buildOsmEmbedUrl = (lat: number, lng: number, z: number) => {
    const clampedZ = Math.max(11, Math.min(19, z));
    const delta = 0.002 * Math.pow(2, 16 - clampedZ);
    const bbox = [lng - delta, lat - delta * 0.7, lng + delta, lat + delta * 0.7]
      .map((n) => n.toFixed(6))
      .join('%2C');
    return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat.toFixed(6)}%2C${lng.toFixed(6)}`;
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (date) qs.set('date', date);
      if (siteId) qs.set('siteId', siteId);
      const res = await apiFetch<{ days: AttendanceDay[] }>(`/api/attendance/days?${qs.toString()}`);
      setDays(res.days || []);
    } catch {
      setDays([]);
    } finally {
      setLoading(false);
    }
  }, [date, siteId]);

  useEffect(() => {
    void load();
  }, [load]);

  const statusTone = (status: string) => {
    if (status === 'PRESENT') return 'bg-emerald-50 text-emerald-700';
    if (status === 'LATE' || status === 'EARLY_LEAVE') return 'bg-amber-50 text-amber-700';
    if (status === 'ABSENT') return 'bg-red-50 text-red-700';
    return 'bg-slate-100 text-slate-700';
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            {ar ? 'التاريخ' : 'Date'}
          </label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-200 px-3 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            {ar ? 'الموقع' : 'Site'}
          </label>
          <select
            value={siteId}
            onChange={(e) => setSiteId(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="">{ar ? 'كل المواقع' : 'All Sites'}</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {ar ? s.nameAr : s.nameEn}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={load}
          className="min-h-[40px] px-3 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {ar ? 'تحديث' : 'Refresh'}
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-start px-4 py-2.5">{ar ? 'الموظف' : 'Employee'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الموقع' : 'Site'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الحالة' : 'Status'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الدخول' : 'Check In'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الخروج' : 'Check Out'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الساعات' : 'Hours'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'تأخير (د)' : 'Late (m)'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الوحدات' : 'Day Units'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الموقع الجغرافي' : 'Location'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {days.flatMap((d) => {
                const emp = employees.find((e) => e.id === d.empId);
                const site = sites.find((s) => s.id === d.siteId);
                const empLabel = ar ? d.empNameAr || emp?.nameAr || d.empNameEn : d.empNameEn || emp?.nameEn || d.empId;
                const siteLabel = site ? (ar ? site.nameAr : site.nameEn) : d.siteId;

                const sessions =
                  d.sessions && d.sessions.length > 0
                    ? d.sessions
                    : [
                        {
                          in: d.firstIn || '',
                          out: d.lastOut,
                          minutes: Math.round((d.hours || 0) * 60),
                          lat: d.lat,
                          lng: d.lng,
                          accuracy: d.accuracy,
                          distanceMeters: d.distanceMeters,
                        },
                      ];

                return sessions.map((sess, idx) => {
                  const hasSessionCoords = typeof sess.lat === 'number' && typeof sess.lng === 'number';
                  const hasDayCoords = typeof d.lat === 'number' && typeof d.lng === 'number';
                  const lat = hasSessionCoords ? sess.lat! : hasDayCoords ? d.lat! : site?.lat;
                  const lng = hasSessionCoords ? sess.lng! : hasDayCoords ? d.lng! : site?.lng;
                  const isPunchCoord = hasSessionCoords || hasDayCoords;
                  const accuracy = hasSessionCoords ? sess.accuracy : hasDayCoords ? d.accuracy : undefined;
                  const distanceMeters = hasSessionCoords
                    ? sess.distanceMeters
                    : hasDayCoords
                      ? d.distanceMeters
                      : undefined;
                  const rowHours =
                    sessions.length > 1 ? sess.minutes / 60 : (d.hours ?? sess.minutes / 60);

                  return (
                    <tr key={`${d.id}_s${idx}`} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        <div>{empLabel}</div>
                        {sessions.length > 1 && (
                          <div className="text-[10px] text-[#0F766E] font-medium mt-0.5">
                            {ar ? `جلسة ${idx + 1} من ${sessions.length}` : `Session ${idx + 1} of ${sessions.length}`}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{siteLabel}</td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${statusTone(d.status)}`}>
                          {d.status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{formatTime(sess.in)}</td>
                      <td className="px-4 py-2.5 text-slate-600">{formatTime(sess.out)}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{rowHours.toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-slate-600">{idx === 0 ? (d.lateMin ?? 0) : '—'}</td>
                      <td className="px-4 py-2.5 text-slate-600">{idx === 0 ? (d.dayUnits ?? 0) : '—'}</td>
                      <td className="px-4 py-2.5">
                        {typeof lat === 'number' && typeof lng === 'number' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setZoom(16);
                              setMapModal({
                                title:
                                  sessions.length > 1
                                    ? `${String(empLabel)} — ${ar ? `جلسة ${idx + 1}` : `Session ${idx + 1}`}`
                                    : String(empLabel),
                                subtitle: `${d.date} • ${siteLabel} • ${formatTime(sess.in)} → ${formatTime(sess.out)}`,
                                lat,
                                lng,
                                accuracy,
                                distanceMeters,
                                source: isPunchCoord ? 'PUNCH' : 'SITE',
                              });
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            {ar ? 'عرض الخريطة' : 'View Map'}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                });
              })}
              {!days.length && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    {ar ? 'لا توجد سجلات لهذا التاريخ.' : 'No attendance records found for this date.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {mapModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setMapModal(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#0F766E]" />
                  {mapModal.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{mapModal.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setMapModal(null)}
                className="min-h-[34px] min-w-[34px] rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  {mapModal.lat.toFixed(6)}, {mapModal.lng.toFixed(6)}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-teal-50 text-[#0F766E] font-medium">
                  {mapModal.source === 'PUNCH'
                    ? ar
                      ? 'موقع البصمة'
                      : 'Punch Location'
                    : ar
                      ? 'موقع الفرع'
                      : 'Site Location'}
                </span>
                {typeof mapModal.accuracy === 'number' && <span>±{mapModal.accuracy}m</span>}
                {typeof mapModal.distanceMeters === 'number' && (
                  <span>
                    {ar ? `المسافة: ${mapModal.distanceMeters}م` : `Distance: ${mapModal.distanceMeters}m`}
                  </span>
                )}
              </div>

              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(11, z - 1))}
                  className="min-h-[32px] min-w-[32px] rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100"
                  title={ar ? 'تصغير' : 'Zoom Out'}
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-medium text-slate-600 min-w-[38px] text-center">
                  {zoom}×
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(19, z + 1))}
                  className="min-h-[32px] min-w-[32px] rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100"
                  title={ar ? 'تكبير' : 'Zoom In'}
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="w-full h-[380px] bg-slate-100">
              <iframe
                key={`${mapModal.lat}_${mapModal.lng}_${zoom}`}
                title="Attendance Location Map"
                src={buildOsmEmbedUrl(mapModal.lat, mapModal.lng, zoom)}
                className="w-full h-full border-0"
                loading="lazy"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 3. SITES & GEOFENCES
// =========================================================================
export function AttendanceSitesPage({
  lang,
  sites,
  canEdit,
  onRefresh,
  onError,
  onNotice,
}: {
  lang: Lang;
  sites: AttendanceSite[];
  canEdit: boolean;
  onRefresh: () => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}) {
  const ar = lang === 'ar';
  const [form, setForm] = useState({
    code: '',
    nameEn: '',
    nameAr: '',
    lat: 30.0444,
    lng: 31.2357,
    radiusMeters: 150,
    outsideRule: 'FLAG' as 'FLAG' | 'REJECT',
    foremanPin: '',
  });
  const [mapUrl, setMapUrl] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const parseLatLngFromMapUrl = (raw: string): { lat: number; lng: number } | null => {
    const text = decodeURIComponent(raw.trim());
    if (!text) return null;

    const valid = (lat: number, lng: number) =>
      Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;

    // 1. Google Maps @lat,lng
    const atMatch = text.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
    if (atMatch) {
      const lat = Number(atMatch[1]);
      const lng = Number(atMatch[2]);
      if (valid(lat, lng)) return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }

    // 2. Google Maps !3dlat!4dlng
    const bangMatch = text.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    if (bangMatch) {
      const lat = Number(bangMatch[1]);
      const lng = Number(bangMatch[2]);
      if (valid(lat, lng)) return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }

    // 3. Query params: q=, ll=, query=, center=, destination=
    const qMatch = text.match(/[?&](?:q|ll|query|center|destination)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
    if (qMatch) {
      const lat = Number(qMatch[1]);
      const lng = Number(qMatch[2]);
      if (valid(lat, lng)) return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }

    // 4. OpenStreetMap #map=zoom/lat/lng
    const osmMatch = text.match(/#map=\d+\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/);
    if (osmMatch) {
      const lat = Number(osmMatch[1]);
      const lng = Number(osmMatch[2]);
      if (valid(lat, lng)) return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }

    // 5. Plain "lat, lng"
    const plainMatch = text.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (plainMatch) {
      const lat = Number(plainMatch[1]);
      const lng = Number(plainMatch[2]);
      if (valid(lat, lng)) return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }

    return null;
  };

  const handleDetectFromUrl = (inputUrl?: string) => {
    const value = (inputUrl ?? mapUrl).trim();
    if (!value) {
      onError(ar ? 'الرجاء لصق رابط الخريطة أولاً.' : 'Please paste a map URL first.');
      return;
    }
    const coords = parseLatLngFromMapUrl(value);
    if (coords) {
      setForm((prev) => ({ ...prev, lat: coords.lat, lng: coords.lng }));
      onNotice(
        ar
          ? `تم استخراج الإحداثيات: ${coords.lat}, ${coords.lng}`
          : `Detected coordinates: ${coords.lat}, ${coords.lng}`
      );
      return;
    }
    if (/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(value)) {
      onError(
        ar
          ? 'هذا رابط مختصر. افتحه في المتصفح ثم انسخ الرابط الكامل من شريط العنوان لاستخراج الإحداثيات.'
          : 'This is a shortened link. Open it in your browser and paste the full URL from the address bar.'
      );
      return;
    }
    onError(
      ar
        ? 'لم يتم العثور على إحداثيات في الرابط. جرّب رابط Google Maps يحتوي على @lat,lng أو أدخل الإحداثيات مباشرة.'
        : 'Could not detect coordinates from that URL. Paste a Google Maps / OpenStreetMap URL containing lat,lng.'
    );
  };

  const resetForm = () => {
    setForm({ code: '', nameEn: '', nameAr: '', lat: 30.0444, lng: 31.2357, radiusMeters: 150, outsideRule: 'FLAG', foremanPin: '' });
    setMapUrl('');
    setEditingId(null);
  };

  const handleEdit = (s: AttendanceSite) => {
    setEditingId(s.id);
    setForm({
      code: s.code || '',
      nameEn: s.nameEn || '',
      nameAr: s.nameAr || '',
      lat: Number(s.lat ?? 30.0444),
      lng: Number(s.lng ?? 31.2357),
      radiusMeters: Number(s.radiusMeters ?? 150),
      outsideRule: s.outsideRule === 'REJECT' ? 'REJECT' : 'FLAG',
      foremanPin: s.foremanPin || '',
    });
    setMapUrl('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/attendance/sites/${id}`, { method: 'DELETE' });
      onNotice(ar ? 'تم حذف الموقع.' : 'Site deleted.');
      if (editingId === id) resetForm();
      setConfirmDeleteId(null);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete site');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.code || !form.nameEn) return;
    setSaving(true);
    try {
      if (editingId) {
        await apiFetch(`/api/attendance/sites/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
        onNotice(ar ? 'تم تحديث الموقع.' : 'Site updated.');
      } else {
        await apiFetch('/api/attendance/sites', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        onNotice(ar ? 'تمت إضافة الموقع.' : 'Site added.');
      }
      resetForm();
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save site');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {canEdit && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              {editingId ? (
                <Pencil className="w-4 h-4 text-[#0F766E]" />
              ) : (
                <Plus className="w-4 h-4 text-[#0F766E]" />
              )}
              {editingId
                ? ar
                  ? 'تعديل الموقع والنطاق الجغرافي'
                  : 'Edit Site & Geofence'
                : ar
                  ? 'إضافة موقع ونطاق جغرافي'
                  : 'Add Site & Geofence'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-slate-500 hover:text-slate-800 underline"
              >
                {ar ? 'إلغاء التعديل' : 'Cancel Edit'}
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {ar ? 'رابط الخريطة (Google Maps / OpenStreetMap)' : 'Map URL (Google Maps / OpenStreetMap)'}
              </label>
              <input
                type="text"
                value={mapUrl}
                onChange={(e) => {
                  const val = e.target.value;
                  setMapUrl(val);
                  const auto = parseLatLngFromMapUrl(val);
                  if (auto) {
                    setForm((prev) => ({ ...prev, lat: auto.lat, lng: auto.lng }));
                  }
                }}
                placeholder={ar ? 'الصق رابط الخريطة هنا لاستخراج خط العرض والطول تلقائياً...' : 'Paste map link here to auto-fill latitude & longitude...'}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => handleDetectFromUrl()}
              className="min-h-[42px] px-4 rounded-lg border border-[#0F766E] text-[#0F766E] text-sm font-medium inline-flex items-center justify-center gap-1.5 hover:bg-teal-50 whitespace-nowrap"
            >
              <MapPin className="w-4 h-4" />
              {ar ? 'استخراج الإحداثيات' : 'Detect Lat / Lng'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {ar ? 'كود الموقع' : 'Site Code'}
              </label>
              <input
                required
                placeholder={ar ? 'مثال: SITE-03' : 'e.g. SITE-03'}
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {ar ? 'اسم الموقع (إنجليزي)' : 'Site Name (English)'}
              </label>
              <input
                required
                placeholder={ar ? 'الاسم بالإنجليزية' : 'Name (EN)'}
                value={form.nameEn}
                onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {ar ? 'اسم الموقع (عربي)' : 'Site Name (Arabic)'}
              </label>
              <input
                placeholder={ar ? 'الاسم بالعربية' : 'Name (AR)'}
                value={form.nameAr}
                onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {ar ? 'خط العرض (Latitude)' : 'Latitude'}
              </label>
              <input
                type="number"
                step="0.0001"
                placeholder="30.0444"
                value={form.lat}
                onChange={(e) => setForm({ ...form, lat: Number(e.target.value) })}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {ar ? 'خط الطول (Longitude)' : 'Longitude'}
              </label>
              <input
                type="number"
                step="0.0001"
                placeholder="31.2357"
                value={form.lng}
                onChange={(e) => setForm({ ...form, lng: Number(e.target.value) })}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {ar ? 'نصف قطر النطاق (متر)' : 'Geofence Radius (meters)'}
              </label>
              <input
                type="number"
                placeholder="150"
                value={form.radiusMeters}
                onChange={(e) => setForm({ ...form, radiusMeters: Number(e.target.value) })}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {ar ? 'قاعدة خارج النطاق' : 'Outside Geofence Rule'}
              </label>
              <select
                value={form.outsideRule}
                onChange={(e) => setForm({ ...form, outsideRule: e.target.value as 'FLAG' | 'REJECT' })}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="FLAG">{ar ? 'تعليم للمراجعة خارج النطاق' : 'Flag for review'}</option>
                <option value="REJECT">{ar ? 'رفض خارج النطاق' : 'Reject punch'}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {ar ? 'رمز المشرف (PIN)' : 'Foreman PIN'}
              </label>
              <input
                type="text"
                placeholder={ar ? 'رمز سري للمشرف' : 'Optional PIN'}
                value={form.foremanPin}
                onChange={(e) => setForm({ ...form, foremanPin: e.target.value })}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59] disabled:opacity-50"
            >
              {saving
                ? ar
                  ? 'جاري الحفظ...'
                  : 'Saving...'
                : editingId
                  ? ar
                    ? 'تحديث الموقع'
                    : 'Update Site'
                  : ar
                    ? 'حفظ الموقع'
                    : 'Save Site'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[42px] px-4 rounded-lg border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50"
              >
                {ar ? 'إلغاء' : 'Cancel'}
              </button>
            )}
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {sites.map((s) => (
          <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-mono text-[#0F766E]">{s.code}</div>
                <div className="font-semibold text-slate-900">{ar ? s.nameAr : s.nameEn}</div>
              </div>
              <span className={`px-2 py-0.5 rounded text-xs font-medium ${s.outsideRule === 'REJECT' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>
                {s.outsideRule}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <MapPin className="w-3.5 h-3.5" />
              <span>
                {s.lat?.toFixed(4)}, {s.lng?.toFixed(4)} • {s.radiusMeters}m
              </span>
            </div>
            {canEdit && (
              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                {confirmDeleteId === s.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleDelete(s.id)}
                      className="min-h-[34px] px-3 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700"
                    >
                      {ar ? 'تأكيد الحذف' : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-slate-600 text-xs hover:bg-slate-50"
                    >
                      {ar ? 'إلغاء' : 'Cancel'}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleEdit(s)}
                      className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-slate-700 text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-50"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      {ar ? 'تعديل' : 'Edit'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(s.id)}
                      className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-red-600 text-xs font-medium inline-flex items-center gap-1 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {ar ? 'حذف' : 'Delete'}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// =========================================================================
// 4. SCHEDULES
// =========================================================================
export function AttendanceSchedulesPage({
  lang,
  schedules,
  canEdit,
  onRefresh,
  onError,
  onNotice,
}: {
  lang: Lang;
  schedules: AttendanceSchedule[];
  canEdit: boolean;
  onRefresh: () => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}) {
  const ar = lang === 'ar';
  const [form, setForm] = useState({
    nameEn: '',
    nameAr: '',
    pattern: 'DAY' as 'DAY' | 'NIGHT' | 'ROTATING',
    startTime: '08:00',
    endTime: '16:30',
    breakMinutes: 30,
    graceMinutes: 15,
    fullDayHours: 8,
    halfDayHours: 4,
    weekendDays: [5],
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nameEn) return;
    try {
      await apiFetch('/api/attendance/schedules', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      onNotice(ar ? 'تمت إضافة جدول العمل.' : 'Schedule added.');
      setForm({ ...form, nameEn: '', nameAr: '' });
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create schedule');
    }
  };

  return (
    <div className="space-y-5">
      {canEdit && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            {ar ? 'إضافة جدول ورديات' : 'Add Shift Schedule'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {ar ? 'اسم الوردية (إنجليزي)' : 'Schedule Name (English)'}
              </label>
              <input
                required
                placeholder={ar ? 'الاسم بالإنجليزية' : 'Name (EN)'}
                value={form.nameEn}
                onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {ar ? 'اسم الوردية (عربي)' : 'Schedule Name (Arabic)'}
              </label>
              <input
                placeholder={ar ? 'الاسم بالعربية' : 'Name (AR)'}
                value={form.nameAr}
                onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {ar ? 'نمط الوردية' : 'Shift Pattern'}
              </label>
              <select
                value={form.pattern}
                onChange={(e) => setForm({ ...form, pattern: e.target.value as 'DAY' | 'NIGHT' | 'ROTATING' })}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="DAY">{ar ? 'نهاري' : 'Day'}</option>
                <option value="NIGHT">{ar ? 'ليلي' : 'Night'}</option>
                <option value="ROTATING">{ar ? 'متناوب' : 'Rotating'}</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {ar ? 'بداية' : 'Start Time'}
                </label>
                <input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 px-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {ar ? 'نهاية' : 'End Time'}
                </label>
                <input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 px-2 text-sm"
                />
              </div>
            </div>
          </div>
          <button
            type="submit"
            className="min-h-[42px] px-5 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59]"
          >
            {ar ? 'حفظ الجدول' : 'Save Schedule'}
          </button>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-start px-4 py-2.5">{ar ? 'الاسم' : 'Name'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'النمط' : 'Pattern'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الوقت' : 'Shift'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'السماح' : 'Grace'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'الاستراحة' : 'Break'}</th>
                <th className="text-start px-4 py-2.5">{ar ? 'يوم كامل' : 'Full Day'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {schedules.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{ar ? s.nameAr : s.nameEn}</td>
                  <td className="px-4 py-2.5 text-slate-600">{s.pattern}</td>
                  <td className="px-4 py-2.5 text-slate-700">{s.startTime} – {s.endTime}</td>
                  <td className="px-4 py-2.5 text-slate-600">{s.graceMinutes}m</td>
                  <td className="px-4 py-2.5 text-slate-600">{s.breakMinutes}m</td>
                  <td className="px-4 py-2.5 text-slate-600">{s.fullDayHours}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
