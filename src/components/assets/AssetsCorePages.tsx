import { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  ArrowLeftRight,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  PackagePlus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Upload,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Lang } from '../../i18n.ts';
import {
  compressPhotoToDataUrl,
  printCustodyReceipt,
  printLabelSheet,
  QrImage,
  QrScannerModal,
  SignaturePad,
} from './AssetsTools.tsx';

type AnyDoc = Record<string, any>;

const STATUS_BADGE: Record<string, string> = {
  IN_STOCK: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ASSIGNED: 'bg-sky-50 text-sky-700 border-sky-200',
  IN_REPAIR: 'bg-amber-50 text-amber-800 border-amber-200',
  LOST: 'bg-red-50 text-red-700 border-red-200',
  RETIRED: 'bg-slate-100 text-slate-600 border-slate-200',
  DISPOSED: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function AssetsDashboard({
  lang,
  bootstrap,
  siteId,
  onSiteChange,
  onOpenTab,
  onRefresh,
  canSeed,
  onError,
}: {
  lang: Lang;
  bootstrap: AnyDoc | null;
  siteId: string;
  onSiteChange: (s: string) => void;
  onOpenTab: (t: string) => void;
  onRefresh: () => void;
  canSeed: boolean;
  onError: (m: string) => void;
}) {
  const [seeding, setSeeding] = useState(false);
  const k = bootstrap?.kpis || {};
  const locations: AnyDoc[] = bootstrap?.locations || [];
  const sites = Array.from(new Set(locations.map((l) => l.siteId).filter(Boolean)));
  const isAr = lang === 'ar';

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await apiFetch('/api/assets/seed', { method: 'POST' });
      onRefresh();
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Seed failed');
    } finally {
      setSeeding(false);
    }
  };

  const cards = [
    { label: isAr ? 'إجمالي الأصول' : 'Total Assets', value: k.totalItems ?? 0, tone: 'text-[#0F172A]', tab: 'register' },
    { label: isAr ? 'عهد متأخرة' : 'Overdue Returns', value: k.overdueReturns ?? 0, tone: (k.overdueReturns || 0) > 0 ? 'text-[#DC2626]' : 'text-[#0F172A]', tab: 'custody' },
    { label: isAr ? 'طلبات مفتوحة' : 'Open Requests', value: k.openRequests ?? 0, tone: 'text-[#0369A1]', tab: 'requests' },
    { label: isAr ? 'إخلاء طرف معلق' : 'Pending Clearances', value: k.pendingClearances ?? 0, tone: (k.pendingClearances || 0) > 0 ? 'text-[#B45309]' : 'text-[#0F172A]', tab: 'clearance' },
    { label: isAr ? 'نقص مخزون' : 'Low Stock SKUs', value: k.lowStock ?? 0, tone: (k.lowStock || 0) > 0 ? 'text-[#DC2626]' : 'text-[#0F172A]', tab: 'stores' },
    { label: isAr ? 'معايرة مستحقة' : 'Calibration Due', value: k.calibrationDue ?? 0, tone: (k.calibrationDue || 0) > 0 ? 'text-[#B45309]' : 'text-[#0F172A]', tab: 'maintenance' },
    { label: isAr ? 'ضمان ينتهي قريباً' : 'Warranty Due (30d)', value: k.warrantyDue ?? 0, tone: 'text-[#0F172A]', tab: 'maintenance' },
    { label: isAr ? 'مفقود/تالف هذا الشهر' : 'Lost/Damaged (Month)', value: k.lostDamagedThisMonth ?? 0, tone: (k.lostDamagedThisMonth || 0) > 0 ? 'text-[#DC2626]' : 'text-[#0F172A]', tab: 'incidents' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-[#64748B]">{isAr ? 'الموقع:' : 'Site:'}</label>
          <select
            value={siteId}
            onChange={(e) => onSiteChange(e.target.value)}
            className="min-h-[40px] px-3 text-xs border border-[#E2E8F0] rounded-lg bg-white"
          >
            <option value="">{isAr ? 'جميع المواقع' : 'All Sites'}</option>
            {sites.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onOpenTab('crib')}
            className="min-h-[44px] px-4 rounded-xl bg-[#B45309] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#92400E]"
          >
            <Wrench className="w-4 h-4" />
            {isAr ? 'وضع كشك الأدوات' : 'Tool Crib Mode'}
          </button>
          {canSeed && (
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="min-h-[44px] px-3.5 rounded-xl border border-[#E2E8F0] bg-white text-xs font-medium hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${seeding ? 'animate-spin' : ''}`} />
              {isAr ? 'تحميل بيانات تجريبية' : 'Seed Sample Data'}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {cards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => onOpenTab(c.tab)}
            className="text-start bg-white border border-[#E2E8F0] rounded-2xl p-4 hover:border-[#0F766E]/40 transition-colors"
          >
            <div className="text-xs text-[#64748B]">{c.label}</div>
            <div className={`text-2xl font-bold mt-1 tabular-nums ${c.tone}`}>{c.value}</div>
          </button>
        ))}
      </div>

      {k.totalValue !== undefined && (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-[#64748B]">{isAr ? 'إجمالي قيمة الأصول المسجلة' : 'Total Registered Asset Value'}</div>
            <div className="text-2xl font-bold text-[#0F766E] tabular-nums">
              {Number(k.totalValue || 0).toLocaleString()} EGP
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('reports')}
            className="min-h-[40px] px-4 rounded-lg border border-[#E2E8F0] text-xs font-medium hover:bg-slate-50"
          >
            {isAr ? 'عرض تقرير الإهلاك' : 'View Depreciation Report'}
          </button>
        </div>
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-3">
        <div className="text-sm font-semibold text-[#0F172A]">{isAr ? 'توزيع الأصول حسب الحالة' : 'Items by Status'}</div>
        <div className="flex flex-wrap gap-2">
          {Object.entries(k.byStatus || {}).length === 0 ? (
            <span className="text-xs text-[#64748B]">{isAr ? 'لا توجد بيانات بعد. اضغط تحميل بيانات تجريبية.' : 'No items yet. Click Seed Sample Data to load placeholders.'}</span>
          ) : (
            Object.entries(k.byStatus || {}).map(([st, cnt]) => (
              <div key={st} className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${STATUS_BADGE[st] || 'bg-slate-50 border-slate-200'}`}>
                {st}: <span className="font-bold tabular-nums">{String(cnt)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function AssetsRegisterPage({
  lang,
  bootstrap,
  categoryFilter = '',
  titleEn,
  titleAr,
  onError,
}: {
  lang: Lang;
  bootstrap: AnyDoc | null;
  categoryFilter?: string;
  titleEn?: string;
  titleAr?: string;
  onError: (m: string) => void;
}) {
  const isAr = lang === 'ar';
  const [items, setItems] = useState<AnyDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState(categoryFilter);
  const [status, setStatus] = useState('');
  const [showScan, setShowScan] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [selected, setSelected] = useState<AnyDoc | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<AnyDoc | null>(null);
  const [form, setForm] = useState<AnyDoc>({
    categoryId: categoryFilter || 'cat_tool',
    name: '',
    brand: '',
    model: '',
    serial: '',
    imei: '',
    cost: '',
    locationId: 'loc_hq',
    calibrationDue: '',
    warrantyEnd: '',
    photos: [],
    customFields: {},
  });

  const categories: AnyDoc[] = bootstrap?.categories || [];
  const locations: AnyDoc[] = bootstrap?.locations || [];
  const canValue = Boolean(bootstrap?.flags?.canValue);
  const canCreate = Boolean(bootstrap?.flags?.canCreate);

  useEffect(() => {
    setCat(categoryFilter);
    setForm((f) => ({ ...f, categoryId: categoryFilter || f.categoryId }));
  }, [categoryFilter]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (cat) qs.set('categoryId', cat);
      if (status) qs.set('status', status);
      if (q) qs.set('q', q);
      const res = await apiFetch<{ items: AnyDoc[] }>(`/api/assets/items?${qs.toString()}`);
      setItems(res.items || []);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load items');
    } finally {
      setLoading(false);
    }
  }, [cat, status, q, onError]);

  useEffect(() => { void load(); }, [load]);

  const openDetail = async (item: AnyDoc) => {
    setSelected(item);
    try {
      const d = await apiFetch<AnyDoc>(`/api/assets/items/${item.id}`);
      setSelectedDetail(d);
    } catch {
      setSelectedDetail({ item, history: [], maintenance: [], incidents: [] });
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/assets/items', { method: 'POST', body: JSON.stringify(form) });
      setShowAdd(false);
      setForm({ categoryId: categoryFilter || 'cat_tool', name: '', brand: '', model: '', serial: '', imei: '', cost: '', locationId: 'loc_hq', calibrationDue: '', warrantyEnd: '', photos: [], customFields: {} });
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save asset');
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet);
      const res = await apiFetch<AnyDoc>('/api/assets/import', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      await load();
      if (res.skipped?.length) {
        onError(`Imported ${res.imported}. Skipped ${res.skipped.length} duplicate/invalid row(s).`);
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Import failed');
    }
  };

  const activeCatObj = categories.find((c) => c.id === form.categoryId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-[#0F172A]">
          {isAr ? titleAr || 'سجل الأصول والعهد' : titleEn || 'Asset Register'}
        </h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowScan(true)} className="min-h-[44px] px-3 rounded-xl border border-[#E2E8F0] bg-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50">
            <QrCode className="w-4 h-4 text-[#0F766E]" />
            {isAr ? 'مسح QR' : 'Scan'}
          </button>
          <button type="button" onClick={() => printLabelSheet(items.map((it) => ({ assetTag: String(it.assetTag || ''), name: String(it.name || ''), serial: String(it.serial || '') })), bootstrap?.settings?.companyNameEn || 'HR Main')} className="min-h-[44px] px-3 rounded-xl border border-[#E2E8F0] bg-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50">
            <Printer className="w-4 h-4" />
            {isAr ? 'طباعة الملصقات' : 'Print Labels'}
          </button>
          {canCreate && (
            <label className="min-h-[44px] px-3 rounded-xl border border-[#E2E8F0] bg-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer">
              <Upload className="w-4 h-4" />
              {isAr ? 'استيراد Excel' : 'Import XLSX'}
              <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { if (e.target.files?.[0]) void handleImportFile(e.target.files[0]); }} />
            </label>
          )}
          <a href="/api/assets/export" target="_blank" rel="noreferrer" className="min-h-[44px] px-3 rounded-xl border border-[#E2E8F0] bg-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50">
            <Download className="w-4 h-4" />
            {isAr ? 'تصدير CSV' : 'CSV'}
          </a>
          {canCreate && (
            <button type="button" onClick={() => setShowAdd(true)} className="min-h-[44px] px-4 rounded-xl bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#0D9488]">
              <PackagePlus className="w-4 h-4" />
              {isAr ? 'إضافة أصل' : 'Add Item'}
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 bg-white border border-[#E2E8F0] rounded-2xl p-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#64748B] absolute start-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={isAr ? 'بحث بالرقم أو الاسم أو السيريال...' : 'Search tag, name, serial, IMEI...'} className="w-full min-h-[40px] ps-9 pe-3 text-xs border border-[#E2E8F0] rounded-lg" />
        </div>
        {!categoryFilter && (
          <select value={cat} onChange={(e) => setCat(e.target.value)} className="min-h-[40px] px-3 text-xs border border-[#E2E8F0] rounded-lg bg-white">
            <option value="">{isAr ? 'كل الفئات' : 'All Categories'}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{isAr ? c.nameAr : c.nameEn}</option>)}
          </select>
        )}
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="min-h-[40px] px-3 text-xs border border-[#E2E8F0] rounded-lg bg-white">
          <option value="">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
          {['IN_STOCK', 'ASSIGNED', 'IN_REPAIR', 'LOST', 'RETIRED', 'DISPOSED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="p-3 text-start">{isAr ? 'رقم الأصل' : 'Tag'}</th>
                <th className="p-3 text-start">{isAr ? 'الاسم' : 'Item'}</th>
                <th className="p-3 text-start">{isAr ? 'السيريال / IMEI' : 'Serial / IMEI'}</th>
                <th className="p-3 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                <th className="p-3 text-start">{isAr ? 'الموقع' : 'Location'}</th>
                <th className="p-3 text-start">{isAr ? 'الحامل الحالي' : 'Holder'}</th>
                {canValue && <th className="p-3 text-start">{isAr ? 'التكلفة' : 'Cost'}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {loading ? (
                <tr><td colSpan={7} className="p-6 text-center text-[#64748B]">{isAr ? 'جاري التحميل...' : 'Loading...'}</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-[#64748B]">{isAr ? 'لا توجد أصول مطابقة.' : 'No matching assets.'}</td></tr>
              ) : items.map((it) => (
                <tr key={it.id} onClick={() => void openDetail(it)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="p-3 font-mono font-semibold text-[#0F766E] whitespace-nowrap">{it.assetTag}</td>
                  <td className="p-3"><div className="font-medium text-[#0F172A]">{it.name}</div><div className="text-[11px] text-[#64748B]">{it.brand} {it.model}</div></td>
                  <td className="p-3 font-mono text-[#64748B]">{it.serial || it.imei || '-'}</td>
                  <td className="p-3"><span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${STATUS_BADGE[it.status] || ''}`}>{it.status}</span></td>
                  <td className="p-3 text-[#64748B]">{locations.find((l) => l.id === it.locationId)?.code || it.locationId}</td>
                  <td className="p-3">{it.holder?.name || it.holder?.id || '-'}</td>
                  {canValue && <td className="p-3 tabular-nums font-medium">{Number(it.cost || 0).toLocaleString()} EGP</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showScan && (
        <QrScannerModal
          lang={lang}
          onScan={(val) => { setQ(val); setShowScan(false); }}
          onClose={() => setShowScan(false)}
        />
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveItem} className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-lg p-5 space-y-3 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">{isAr ? 'تسجيل أصل جديد' : 'Register New Asset'}</h3>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1"><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-medium block mb-1">{isAr ? 'الفئة' : 'Category'}</label>
                <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value, customFields: {} })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg bg-white">
                  {categories.map((c) => <option key={c.id} value={c.id}>{isAr ? c.nameAr : c.nameEn}</option>)}
                </select>
              </div>
              <div>
                <label className="font-medium block mb-1">{isAr ? 'الموقع / المخزن' : 'Location'}</label>
                <select value={form.locationId} onChange={(e) => setForm({ ...form, locationId: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg bg-white">
                  {locations.map((l) => <option key={l.id} value={l.id}>{isAr ? l.nameAr : l.nameEn}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="font-medium block mb-1">{isAr ? 'اسم الأصل *' : 'Item Name *'}</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
              </div>
              <input placeholder={isAr ? 'الماركة' : 'Brand'} value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className="min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
              <input placeholder={isAr ? 'الموديل' : 'Model'} value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} className="min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
              <input placeholder={isAr ? 'الرقم التسلسلي' : 'Serial No.'} value={form.serial} onChange={(e) => setForm({ ...form, serial: e.target.value })} className="min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
              <input placeholder="IMEI" value={form.imei} onChange={(e) => setForm({ ...form, imei: e.target.value })} className="min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
              {canValue && <input type="number" placeholder={isAr ? 'التكلفة (جنيه)' : 'Cost (EGP)'} value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} className="min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />}
              <div>
                <label className="font-medium block mb-1">{isAr ? 'تاريخ انتهاء الضمان' : 'Warranty End'}</label>
                <input type="date" value={form.warrantyEnd} onChange={(e) => setForm({ ...form, warrantyEnd: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
              </div>
              <div>
                <label className="font-medium block mb-1">{isAr ? 'استحقاق المعايرة' : 'Calibration Due'}</label>
                <input type="date" value={form.calibrationDue} onChange={(e) => setForm({ ...form, calibrationDue: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
              </div>
              {(activeCatObj?.customFields || []).map((cf: AnyDoc) => (
                <div key={cf.key}>
                  <label className="font-medium block mb-1">{isAr ? cf.labelAr : cf.labelEn}</label>
                  <input
                    value={form.customFields?.[cf.key] || ''}
                    onChange={(e) => setForm({ ...form, customFields: { ...(form.customFields || {}), [cf.key]: e.target.value } })}
                    className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg"
                  />
                </div>
              ))}
              <div className="sm:col-span-2">
                <label className="font-medium block mb-1">{isAr ? 'صورة الأصل (تُضغط تلقائياً)' : 'Item Photo (auto-compressed)'}</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    if (e.target.files?.[0]) {
                      const url = await compressPhotoToDataUrl(e.target.files[0]);
                      setForm((f) => ({ ...f, photos: [url] }));
                    }
                  }}
                  className="text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="min-h-[40px] px-4 rounded-lg border border-[#E2E8F0] text-xs">{isAr ? 'إلغاء' : 'Cancel'}</button>
              <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-[#0F766E] text-white text-xs font-semibold">{isAr ? 'حفظ الأصل' : 'Save Asset'}</button>
            </div>
          </form>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-xl p-5 space-y-4 my-8">
            <div className="flex items-start justify-between gap-3">
              <div className="flex gap-3 items-center">
                <QrImage value={selected.assetTag} size={72} />
                <div>
                  <div className="font-mono text-sm font-bold text-[#0F766E]">{selected.assetTag}</div>
                  <div className="text-base font-semibold text-[#0F172A]">{selected.name}</div>
                  <div className="text-xs text-[#64748B]">{selected.brand} {selected.model} · {selected.serial || selected.imei || '-'}</div>
                </div>
              </div>
              <button type="button" onClick={() => { setSelected(null); setSelectedDetail(null); }} className="p-1"><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs bg-[#F8FAFC] p-3 rounded-xl">
              <div><span className="text-[#64748B]">{isAr ? 'الحالة:' : 'Status:'}</span> <b>{selected.status}</b></div>
              <div><span className="text-[#64748B]">{isAr ? 'الحالة الفنية:' : 'Condition:'}</span> <b>{selected.condition}</b></div>
              <div><span className="text-[#64748B]">{isAr ? 'الحامل:' : 'Holder:'}</span> <b>{selected.holder?.name || '-'}</b></div>
              {canValue && <div><span className="text-[#64748B]">{isAr ? 'التكلفة:' : 'Cost:'}</span> <b>{Number(selected.cost || 0).toLocaleString()} EGP</b></div>}
              {Object.entries(selected.customFields || {}).map(([k, v]) => (
                <div key={k}><span className="text-[#64748B]">{k}:</span> <b>{String(v)}</b></div>
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#0F172A]">{isAr ? 'سجل العهد' : 'Custody History'}</div>
              {(selectedDetail?.history || []).length === 0 ? (
                <div className="text-xs text-[#64748B]">{isAr ? 'لا يوجد سجل تسليم بعد.' : 'No custody history yet.'}</div>
              ) : (selectedDetail?.history || []).map((h: AnyDoc) => (
                <div key={h.id} className="text-xs border border-[#E2E8F0] rounded-lg p-2.5 flex items-center justify-between gap-2">
                  <div><b>{h.holderName || h.holderId}</b> · {String(h.issuedAt || '').slice(0, 10)} → {h.returnedAt ? String(h.returnedAt).slice(0, 10) : 'Active'}</div>
                  <button type="button" onClick={() => printCustodyReceipt(h, bootstrap?.settings?.companyNameEn || 'HR Main', lang)} className="text-[#0F766E] hover:underline inline-flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5" /> {isAr ? 'إيصال' : 'Receipt'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AssetsCustodyPage({
  lang,
  bootstrap,
  onError,
}: {
  lang: Lang;
  bootstrap: AnyDoc | null;
  onError: (m: string) => void;
}) {
  const isAr = lang === 'ar';
  const [custody, setCustody] = useState<AnyDoc[]>([]);
  const [items, setItems] = useState<AnyDoc[]>([]);
  const [showIssue, setShowIssue] = useState(false);
  const [showReturn, setShowReturn] = useState<AnyDoc | null>(null);
  const [showTransfer, setShowTransfer] = useState<AnyDoc | null>(null);
  const [warningMsg, setWarningMsg] = useState('');
  const [issueForm, setIssueForm] = useState({ itemId: '', holderType: 'PERSON', holderId: '', holderName: '', dueReturnAt: '', conditionOut: 'GOOD', signatureDataUrl: '', workerPhotoUrl: '' });
  const [retForm, setRetForm] = useState({ outcome: 'IN_STOCK', conditionIn: 'GOOD', missingParts: '', notes: '' });
  const [trForm, setTrForm] = useState({ newHolderType: 'PERSON', newHolderId: '', newHolderName: '', notes: '' });

  const load = useCallback(async () => {
    try {
      const [cRes, iRes] = await Promise.all([
        apiFetch<{ custody: AnyDoc[] }>('/api/assets/custody'),
        apiFetch<{ items: AnyDoc[] }>('/api/assets/items'),
      ]);
      setCustody(cRes.custody || []);
      setItems(iRes.items || []);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load custody');
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<AnyDoc>('/api/assets/issue', { method: 'POST', body: JSON.stringify(issueForm) });
      setWarningMsg((res.warnings || []).join(' '));
      setShowIssue(false);
      setIssueForm({ itemId: '', holderType: 'PERSON', holderId: '', holderName: '', dueReturnAt: '', conditionOut: 'GOOD', signatureDataUrl: '', workerPhotoUrl: '' });
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Issue failed');
    }
  };

  const handleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showReturn) return;
    try {
      await apiFetch('/api/assets/return', { method: 'POST', body: JSON.stringify({ custodyId: showReturn.id, itemId: showReturn.itemId, ...retForm }) });
      setShowReturn(null);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Return failed');
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showTransfer) return;
    try {
      await apiFetch('/api/assets/transfer', { method: 'POST', body: JSON.stringify({ itemId: showTransfer.itemId, ...trForm }) });
      setShowTransfer(null);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Transfer failed');
    }
  };

  const availableItems = items.filter((i) => i.status === 'IN_STOCK');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-[#0F172A]">{isAr ? 'تسليم واستلام العهد' : 'Custody Assignments'}</h2>
        <button type="button" onClick={() => setShowIssue(true)} className="min-h-[44px] px-4 rounded-xl bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5">
          <Send className="w-4 h-4" />
          {isAr ? 'تسليم عهدة' : 'Issue Asset'}
        </button>
      </div>

      {warningMsg && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 text-xs flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> {warningMsg}</span>
          <button type="button" onClick={() => setWarningMsg('')}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="p-3 text-start">{isAr ? 'الأصل' : 'Asset'}</th>
                <th className="p-3 text-start">{isAr ? 'المستلم' : 'Holder'}</th>
                <th className="p-3 text-start">{isAr ? 'تاريخ التسليم' : 'Issued'}</th>
                <th className="p-3 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                <th className="p-3 text-start">{isAr ? 'إجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {custody.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-[#64748B]">{isAr ? 'لا توجد عهد مسجلة بعد.' : 'No custody records yet.'}</td></tr>
              ) : custody.map((c) => (
                <tr key={c.id}>
                  <td className="p-3"><div className="font-mono font-semibold text-[#0F766E]">{c.assetTag}</div><div className="text-[11px] text-[#64748B]">{c.itemName}</div></td>
                  <td className="p-3"><div className="font-medium">{c.holderName || c.holderId}</div><div className="text-[11px] text-[#64748B]">{c.holderType}</div></td>
                  <td className="p-3">{String(c.issuedAt || '').slice(0, 10)}</td>
                  <td className="p-3"><span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${c.status === 'ACTIVE' ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>{c.status}</span></td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => printCustodyReceipt(c, isAr ? bootstrap?.settings?.companyNameAr || 'HR Main' : bootstrap?.settings?.companyNameEn || 'HR Main', lang)} className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] hover:bg-slate-50 inline-flex items-center gap-1">
                        <Printer className="w-3 h-3" /> {isAr ? 'إيصال' : 'Receipt'}
                      </button>
                      {c.status === 'ACTIVE' && (
                        <>
                          <button type="button" onClick={() => setShowReturn(c)} className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                            <RotateCcw className="w-3 h-3" /> {isAr ? 'إرجاع' : 'Return'}
                          </button>
                          <button type="button" onClick={() => setShowTransfer(c)} className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                            <ArrowLeftRight className="w-3 h-3" /> {isAr ? 'نقل' : 'Transfer'}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showIssue && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleIssue} className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-lg p-5 space-y-3 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">{isAr ? 'تسليم عهدة جديدة' : 'Issue Asset Custody'}</h3>
              <button type="button" onClick={() => setShowIssue(false)}><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="font-medium block mb-1">{isAr ? 'اختر الأصل المتاح' : 'Available Item'}</label>
                <select required value={issueForm.itemId} onChange={(e) => setIssueForm({ ...issueForm, itemId: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg bg-white">
                  <option value="">{isAr ? '-- اختر --' : '-- Select --'}</option>
                  {availableItems.map((it) => <option key={it.id} value={it.id}>{it.assetTag} — {it.name}</option>)}
                </select>
              </div>
              <div>
                <label className="font-medium block mb-1">{isAr ? 'نوع المستلم' : 'Holder Type'}</label>
                <select value={issueForm.holderType} onChange={(e) => setIssueForm({ ...issueForm, holderType: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg bg-white">
                  {['PERSON', 'CREW', 'SITE', 'STORE'].map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="font-medium block mb-1">{isAr ? 'كود / معرف المستلم *' : 'Holder ID *'}</label>
                <input required value={issueForm.holderId} onChange={(e) => setIssueForm({ ...issueForm, holderId: e.target.value })} placeholder="EMP-0001" className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
              </div>
              <div>
                <label className="font-medium block mb-1">{isAr ? 'اسم المستلم' : 'Holder Name'}</label>
                <input value={issueForm.holderName} onChange={(e) => setIssueForm({ ...issueForm, holderName: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
              </div>
              <div>
                <label className="font-medium block mb-1">{isAr ? 'تاريخ الإرجاع المتوقع' : 'Due Return'}</label>
                <input type="date" value={issueForm.dueReturnAt} onChange={(e) => setIssueForm({ ...issueForm, dueReturnAt: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
              </div>
              <div className="sm:col-span-2">
                <SignaturePad lang={lang} value={issueForm.signatureDataUrl} onChange={(v) => setIssueForm((f) => ({ ...f, signatureDataUrl: v }))} />
              </div>
              <div className="sm:col-span-2">
                <label className="font-medium inline-flex items-center gap-1.5 mb-1"><Camera className="w-3.5 h-3.5" /> {isAr ? 'صورة الحالة / العامل (اختياري)' : 'Condition / Worker Photo (optional)'}</label>
                <input type="file" accept="image/*" onChange={async (e) => { if (e.target.files?.[0]) { const u = await compressPhotoToDataUrl(e.target.files[0]); setIssueForm((f) => ({ ...f, workerPhotoUrl: u })); } }} className="block text-xs" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowIssue(false)} className="min-h-[40px] px-4 rounded-lg border border-[#E2E8F0] text-xs">{isAr ? 'إلغاء' : 'Cancel'}</button>
              <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-[#0F766E] text-white text-xs font-semibold">{isAr ? 'تأكيد التسليم' : 'Confirm Issue'}</button>
            </div>
          </form>
        </div>
      )}

      {showReturn && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleReturn} className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-base font-semibold">{isAr ? 'فحص وإرجاع العهدة' : 'Return Inspection'} — {showReturn.assetTag}</h3>
            <div>
              <label className="font-medium block mb-1">{isAr ? 'النتيجة' : 'Outcome'}</label>
              <select value={retForm.outcome} onChange={(e) => setRetForm({ ...retForm, outcome: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg bg-white">
                {['IN_STOCK', 'IN_REPAIR', 'DAMAGED', 'MISSING'].map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
            <div>
              <label className="font-medium block mb-1">{isAr ? 'الحالة عند الإرجاع' : 'Condition In'}</label>
              <select value={retForm.conditionIn} onChange={(e) => setRetForm({ ...retForm, conditionIn: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg bg-white">
                {['GOOD', 'FAIR', 'DAMAGED', 'NEEDS_REPAIR'].map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
            <input placeholder={isAr ? 'أجزاء مفقودة (إن وجدت)' : 'Missing parts (if any)'} value={retForm.missingParts} onChange={(e) => setRetForm({ ...retForm, missingParts: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowReturn(null)} className="min-h-[40px] px-4 rounded-lg border border-[#E2E8F0]">{isAr ? 'إلغاء' : 'Cancel'}</button>
              <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-[#0F766E] text-white font-semibold">{isAr ? 'تأكيد الإرجاع' : 'Complete Return'}</button>
            </div>
          </form>
        </div>
      )}

      {showTransfer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleTransfer} className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-base font-semibold">{isAr ? 'نقل العهدة' : 'Transfer Custody'} — {showTransfer.assetTag}</h3>
            <select value={trForm.newHolderType} onChange={(e) => setTrForm({ ...trForm, newHolderType: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg bg-white">
              {['PERSON', 'CREW', 'SITE', 'STORE'].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <input required placeholder={isAr ? 'معرف المستلم الجديد' : 'New Holder ID'} value={trForm.newHolderId} onChange={(e) => setTrForm({ ...trForm, newHolderId: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
            <input placeholder={isAr ? 'اسم المستلم الجديد' : 'New Holder Name'} value={trForm.newHolderName} onChange={(e) => setTrForm({ ...trForm, newHolderName: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowTransfer(null)} className="min-h-[40px] px-4 rounded-lg border border-[#E2E8F0]">{isAr ? 'إلغاء' : 'Cancel'}</button>
              <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-[#B45309] text-white font-semibold">{isAr ? 'نقل' : 'Transfer'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

const OFFLINE_KEY = 'hr_assets_crib_queue_v1';

export function AssetsCribPage({ lang, onError }: { lang: Lang; onError: (m: string) => void }) {
  const isAr = lang === 'ar';
  const [items, setItems] = useState<AnyDoc[]>([]);
  const [workerId, setWorkerId] = useState('');
  const [workerName, setWorkerName] = useState('');
  const [toolTag, setToolTag] = useState('');
  const [sig, setSig] = useState('');
  const [scanTarget, setScanTarget] = useState<'WORKER' | 'TOOL' | null>(null);
  const [queue, setQueue] = useState<AnyDoc[]>(() => {
    try { return JSON.parse(localStorage.getItem(OFFLINE_KEY) || '[]'); } catch { return []; }
  });
  const [conflicts, setConflicts] = useState<AnyDoc[]>([]);
  const [syncMsg, setSyncMsg] = useState('');

  useEffect(() => {
    apiFetch<{ items: AnyDoc[] }>('/api/assets/items').then((r) => setItems(r.items || [])).catch(() => {});
    apiFetch<{ conflicts: AnyDoc[] }>('/api/assets/sync/conflicts').then((r) => setConflicts(r.conflicts || [])).catch(() => {});
  }, []);

  const saveQueue = (q: AnyDoc[]) => {
    setQueue(q);
    localStorage.setItem(OFFLINE_KEY, JSON.stringify(q));
  };

  const enqueue = (type: 'ISSUE' | 'RETURN') => {
    const matched = items.find((i) => i.assetTag?.toLowerCase() === toolTag.trim().toLowerCase() || i.id === toolTag.trim());
    if (!matched) {
      onError(isAr ? 'الأداة غير موجودة. امسح الرمز أو أدخل رقم أصل صحيح.' : 'Tool not found. Scan or enter a valid Asset Tag.');
      return;
    }
    if (type === 'ISSUE' && !workerId.trim()) {
      onError(isAr ? 'أدخل رقم شارة العامل أولاً.' : 'Scan or enter Worker Badge/ID first.');
      return;
    }
    const act = {
      offlineId: `crib_${Date.now()}`,
      type,
      itemId: matched.id,
      assetTag: matched.assetTag,
      holderId: workerId.trim(),
      holderName: workerName.trim() || workerId.trim(),
      signatureDataUrl: sig,
      clientTime: new Date().toISOString(),
    };
    saveQueue([act, ...queue]);
    setToolTag('');
    setSig('');
    setSyncMsg(isAr ? `تم حفظ الحركة (${type}) في قائمة الانتظار` : `Queued ${type} for ${matched.assetTag}`);
  };

  const syncNow = async () => {
    if (queue.length === 0) return;
    try {
      const res = await apiFetch<{ results: AnyDoc[] }>('/api/assets/sync', { method: 'POST', body: JSON.stringify({ actions: queue }) });
      const failed = (res.results || []).filter((r) => !r.ok);
      saveQueue([]);
      setSyncMsg(
        failed.length === 0
          ? (isAr ? 'تمت مزامنة جميع الحركات بنجاح!' : 'All queued actions synced successfully!')
          : (isAr ? `تمت المزامنة مع وجود ${failed.length} تعارض للمراجعة.` : `Synced with ${failed.length} conflict(s) saved for review.`)
      );
      const c = await apiFetch<{ conflicts: AnyDoc[] }>('/api/assets/sync/conflicts');
      setConflicts(c.conflicts || []);
    } catch {
      onError(isAr ? 'لا يوجد اتصال. الحركات محفوظة محلياً.' : 'Offline — queue kept locally.');
    }
  };

  return (
    <div className="bg-amber-50/40 border-2 border-[#B45309]/40 rounded-2xl p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">{isAr ? 'كشك الأدوات (وضع عالي التباين / دون اتصال)' : 'Tool Crib Mode (High-Contrast / Offline Ready)'}</h2>
          <p className="text-xs text-[#475569]">{isAr ? 'امسح شارة العامل ثم رمز الأداة والتوقيع، ثم زامن عند عودة الاتصال.' : 'Scan worker badge, scan tool QR, capture signature, and sync anytime.'}</p>
        </div>
        <button type="button" onClick={() => void syncNow()} className="min-h-[48px] px-5 rounded-xl bg-[#0F766E] text-white text-sm font-bold inline-flex items-center gap-2">
          <RefreshCw className="w-4 h-4" />
          {isAr ? `مزامنة (${queue.length})` : `Sync Queue (${queue.length})`}
        </button>
      </div>

      {syncMsg && <div className="bg-white border border-[#0F766E] text-[#0F766E] rounded-xl p-3 text-sm font-semibold">{syncMsg}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border-2 border-[#CBD5E1] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-bold text-[#0F172A]">1. {isAr ? 'العامل / الشارة' : 'Worker / Badge'}</label>
            <button type="button" onClick={() => setScanTarget('WORKER')} className="min-h-[44px] px-3 rounded-xl bg-[#0F172A] text-white text-xs font-semibold inline-flex items-center gap-1.5">
              <QrCode className="w-4 h-4" /> {isAr ? 'مسح' : 'Scan'}
            </button>
          </div>
          <input value={workerId} onChange={(e) => setWorkerId(e.target.value)} placeholder={isAr ? 'رقم العامل أو الشارة' : 'Worker ID or Badge No.'} className="w-full min-h-[48px] px-3 text-base border-2 border-[#94A3B8] rounded-xl font-mono" />
          <input value={workerName} onChange={(e) => setWorkerName(e.target.value)} placeholder={isAr ? 'اسم العامل (اختياري)' : 'Worker name (optional)'} className="w-full min-h-[44px] px-3 text-sm border border-[#CBD5E1] rounded-xl" />
        </div>

        <div className="bg-white border-2 border-[#CBD5E1] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-bold text-[#0F172A]">2. {isAr ? 'الأداة (QR)' : 'Tool / Instrument QR'}</label>
            <button type="button" onClick={() => setScanTarget('TOOL')} className="min-h-[44px] px-3 rounded-xl bg-[#0F172A] text-white text-xs font-semibold inline-flex items-center gap-1.5">
              <QrCode className="w-4 h-4" /> {isAr ? 'مسح' : 'Scan'}
            </button>
          </div>
          <input value={toolTag} onChange={(e) => setToolTag(e.target.value)} placeholder="AST-TOL-0001" className="w-full min-h-[48px] px-3 text-base border-2 border-[#94A3B8] rounded-xl font-mono" />
          <div className="flex gap-2">
            <button type="button" onClick={() => enqueue('ISSUE')} className="flex-1 min-h-[48px] rounded-xl bg-[#B45309] text-white text-sm font-bold">{isAr ? 'تسليم (Queue)' : 'ISSUE TOOL'}</button>
            <button type="button" onClick={() => enqueue('RETURN')} className="flex-1 min-h-[48px] rounded-xl bg-[#0F766E] text-white text-sm font-bold">{isAr ? 'إرجاع (Queue)' : 'RETURN TOOL'}</button>
          </div>
        </div>
      </div>

      <div className="bg-white border-2 border-[#CBD5E1] rounded-2xl p-4">
        <SignaturePad lang={lang} value={sig} onChange={setSig} />
      </div>

      {queue.length > 0 && (
        <div className="bg-white border border-amber-300 rounded-2xl p-4 space-y-2">
          <div className="text-xs font-bold text-amber-900 inline-flex items-center gap-1.5"><WifiOff className="w-4 h-4" /> {isAr ? 'في قائمة الانتظار' : 'Pending Offline Queue'}</div>
          {queue.map((q) => (
            <div key={q.offlineId} className="text-xs flex justify-between border-b border-slate-100 py-1.5">
              <span><b>{q.type}</b> · {q.assetTag} → {q.holderName}</span>
              <span className="text-[#64748B]">{String(q.clientTime).slice(11, 16)}</span>
            </div>
          ))}
        </div>
      )}

      {conflicts.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-2">
          <div className="text-xs font-bold text-red-700 inline-flex items-center gap-1.5"><ShieldAlert className="w-4 h-4" /> {isAr ? 'تعارضات المزامنة للمراجعة' : 'Sync Conflicts for Review'}</div>
          {conflicts.map((c) => (
            <div key={c.id} className="text-xs text-red-800">{c.type} · {c.assetTag || c.itemId} — {c.reason}</div>
          ))}
        </div>
      )}

      {scanTarget && (
        <QrScannerModal
          lang={lang}
          title={scanTarget === 'WORKER' ? (isAr ? 'مسح شارة العامل' : 'Scan Worker Badge') : (isAr ? 'مسح رمز الأداة' : 'Scan Tool QR')}
          onScan={(v) => {
            if (scanTarget === 'WORKER') setWorkerId(v);
            else setToolTag(v);
            setScanTarget(null);
          }}
          onClose={() => setScanTarget(null)}
        />
      )}
    </div>
  );
}

export function AssetsRequestsPage({
  lang,
  bootstrap,
  onError,
}: {
  lang: Lang;
  bootstrap: AnyDoc | null;
  onError: (m: string) => void;
}) {
  const isAr = lang === 'ar';
  const [requests, setRequests] = useState<AnyDoc[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ categoryId: 'cat_laptop', itemName: '', size: '', estimatedCost: '', notes: '' });
  const categories: AnyDoc[] = bootstrap?.categories || [];

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ requests: AnyDoc[] }>('/api/assets/requests');
      setRequests(r.requests || []);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load requests');
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/assets/requests', { method: 'POST', body: JSON.stringify(form) });
      setShowNew(false);
      setForm({ categoryId: 'cat_laptop', itemName: '', size: '', estimatedCost: '', notes: '' });
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create request');
    }
  };

  const decide = async (id: string, action: string) => {
    try {
      await apiFetch(`/api/assets/requests/${id}/decide`, { method: 'POST', body: JSON.stringify({ action }) });
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Decision failed');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-[#0F172A]">{isAr ? 'طلبات الأصول والعهد' : 'Asset Requests'}</h2>
        <button type="button" onClick={() => setShowNew(true)} className="min-h-[44px] px-4 rounded-xl bg-[#0F766E] text-white text-xs font-semibold">{isAr ? 'طلب جديد' : 'New Request'}</button>
      </div>
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="p-3 text-start">{isAr ? 'المرجع' : 'Ref'}</th>
                <th className="p-3 text-start">{isAr ? 'المصدر' : 'Source'}</th>
                <th className="p-3 text-start">{isAr ? 'الطالب' : 'Requester'}</th>
                <th className="p-3 text-start">{isAr ? 'المطلوب' : 'Item'}</th>
                <th className="p-3 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                <th className="p-3 text-start">{isAr ? 'إجراء' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {requests.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-[#64748B]">{isAr ? 'لا توجد طلبات.' : 'No requests yet.'}</td></tr>
              ) : requests.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-mono font-semibold text-[#0F766E]">{r.refNo}</td>
                  <td className="p-3">{r.source}</td>
                  <td className="p-3">{r.requesterNameEn || r.requesterEmpId}</td>
                  <td className="p-3 font-medium">{r.itemName} {r.size ? `(${r.size})` : ''}</td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-semibold">{r.status}</span></td>
                  <td className="p-3">
                    {!['CONFIRMED', 'REJECTED'].includes(r.status) && (
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" onClick={() => void decide(r.id, 'APPROVE')} className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white text-[11px] font-medium">{isAr ? 'متابعة' : 'Advance'}</button>
                        <button type="button" onClick={() => void decide(r.id, 'PURCHASE')} className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[11px]">{isAr ? 'طلب شراء' : 'Purchase'}</button>
                        <button type="button" onClick={() => void decide(r.id, 'REJECT')} className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200 text-[11px]">{isAr ? 'رفض' : 'Reject'}</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {showNew && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={submit} className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-base font-semibold">{isAr ? 'طلب أصل / عهدة' : 'Request Asset'}</h3>
            <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg bg-white">
              {categories.map((c) => <option key={c.id} value={c.id}>{isAr ? c.nameAr : c.nameEn}</option>)}
            </select>
            <input required placeholder={isAr ? 'اسم الأصل أو المهمة' : 'Item name'} value={form.itemName} onChange={(e) => setForm({ ...form, itemName: e.target.value })} className="w-full min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
            <div className="grid grid-cols-2 gap-2">
              <input placeholder={isAr ? 'المقاس (إن وجد)' : 'Size (if PPE)'} value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} className="min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
              <input type="number" placeholder={isAr ? 'التكلفة التقديرية' : 'Est. cost (EGP)'} value={form.estimatedCost} onChange={(e) => setForm({ ...form, estimatedCost: e.target.value })} className="min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
            </div>
            <textarea placeholder={isAr ? 'ملاحظات' : 'Notes'} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full p-2.5 border border-[#E2E8F0] rounded-lg" rows={2} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowNew(false)} className="min-h-[40px] px-4 rounded-lg border border-[#E2E8F0]">{isAr ? 'إلغاء' : 'Cancel'}</button>
              <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-[#0F766E] text-white font-semibold">{isAr ? 'إرسال' : 'Submit'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function AssetsMyPage({ lang, myEmpId, bootstrap, onError }: { lang: Lang; myEmpId: string; bootstrap: AnyDoc | null; onError: (m: string) => void }) {
  const isAr = lang === 'ar';
  const [data, setData] = useState<AnyDoc | null>(null);
  const load = useCallback(async () => {
    if (!myEmpId) return;
    try {
      const r = await apiFetch<AnyDoc>(`/api/assets/custody/${myEmpId}`);
      setData(r);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Unable to load your custody');
    }
  }, [myEmpId, onError]);
  useEffect(() => { void load(); }, [load]);

  const ack = async (id: string) => {
    await apiFetch(`/api/assets/custody/${id}/ack`, { method: 'POST' });
    await load();
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-[#0F172A]">{isAr ? 'عهدي الشخصية' : 'My Custody'}</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {(data?.active || []).length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 text-xs text-[#64748B] sm:col-span-2">
            {isAr ? 'لا توجد عهد مسجلة باسمك حالياً.' : 'No active custody items assigned to you.'}
          </div>
        ) : (data?.active || []).map((c: AnyDoc) => (
          <div key={c.id} className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-2">
            <div className="flex justify-between items-start">
              <div>
                <div className="font-mono text-xs font-bold text-[#0F766E]">{c.assetTag}</div>
                <div className="text-sm font-semibold">{c.itemName}</div>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">{c.conditionOut}</span>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              {!c.ackAt ? (
                <button type="button" onClick={() => void ack(c.id)} className="min-h-[36px] px-3 rounded-lg bg-[#0F766E] text-white text-xs font-medium inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {isAr ? 'إقرار بالاستلام' : 'Confirm Receipt'}
                </button>
              ) : (
                <span className="text-[11px] text-emerald-700 font-medium inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> {isAr ? 'تم الإقرار' : 'Acknowledged'}</span>
              )}
              <button type="button" onClick={() => printCustodyReceipt(c, bootstrap?.settings?.companyNameEn || 'HR Main', lang)} className="min-h-[36px] px-3 rounded-lg border border-[#E2E8F0] text-xs inline-flex items-center gap-1">
                <Printer className="w-3.5 h-3.5" /> {isAr ? 'إيصال' : 'Receipt'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
