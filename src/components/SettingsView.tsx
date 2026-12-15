import { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  MapPin,
  Monitor,
  Palette,
  Plus,
  Save,
  Shield,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import type { Lang } from '../i18n.ts';
import { apiFetch } from '../lib/api.ts';
import { compressPhotoToDataUrl } from './assets/AssetsTools.tsx';

export interface AppDevice {
  id: string;
  name: string;
  kind: 'CAMERA' | 'LOCATION' | 'KIOSK' | 'SCANNER';
  identifier: string;
  siteId?: string;
  notes?: string;
  active: boolean;
}

export interface GlobalAppSettings {
  appNameEn: string;
  appNameAr: string;
  logoUrl: string;
  colorScheme: string;
  brandColor: string;
  brandHover: string;
  brandSoft: string;
  brandInk: string;
  defaultCameraId: string;
  defaultCameraFacing: 'environment' | 'user';
  defaultCameraLabel: string;
  locationEnabled: boolean;
  defaultLocationName: string;
  defaultLat: number | null;
  defaultLng: number | null;
  defaultRadiusMeters: number;
  devices: AppDevice[];
  disabledModules: string[];
}

export const COLOR_PRESETS = [
  { key: 'teal', labelEn: 'Teal (Default)', labelAr: 'أخضر مائي', brand: '#0F766E', hover: '#0D9488', soft: '#CCFBF1', ink: '#115E59' },
  { key: 'blue', labelEn: 'Corporate Blue', labelAr: 'أزرق مؤسسي', brand: '#1D4ED8', hover: '#2563EB', soft: '#DBEAFE', ink: '#1E40AF' },
  { key: 'indigo', labelEn: 'Indigo', labelAr: 'نيلي', brand: '#4338CA', hover: '#4F46E5', soft: '#E0E7FF', ink: '#3730A3' },
  { key: 'emerald', labelEn: 'Emerald', labelAr: 'زمردي', brand: '#047857', hover: '#059669', soft: '#D1FAE5', ink: '#065F46' },
  { key: 'amber', labelEn: 'Construction Amber', labelAr: 'كهرماني هندسي', brand: '#B45309', hover: '#D97706', soft: '#FEF3C7', ink: '#92400E' },
  { key: 'rose', labelEn: 'Crimson Rose', labelAr: 'قرمزي', brand: '#BE123C', hover: '#E11D48', soft: '#FFE4E6', ink: '#9F1239' },
  { key: 'slate', labelEn: 'Executive Slate', labelAr: 'رمادي تنفيذي', brand: '#334155', hover: '#475569', soft: '#E2E8F0', ink: '#0F172A' },
];

export function applyAppTheme(settings: Partial<GlobalAppSettings>) {
  const root = document.documentElement;
  if (settings.brandColor) root.style.setProperty('--color-brand', settings.brandColor);
  if (settings.brandHover) root.style.setProperty('--color-brand-hover', settings.brandHover);
  if (settings.brandSoft) root.style.setProperty('--color-brand-soft', settings.brandSoft);
  if (settings.brandInk) root.style.setProperty('--color-brand-ink', settings.brandInk);
  if (settings.appNameEn) {
    document.title = settings.appNameEn;
  }
}

type SettingsTab = 'appearance' | 'devices' | 'modules';
type AnyDoc = Record<string, any>;

export function SettingsView({
  lang,
  settings,
  onSettingsSaved,
  onError,
  onNotice,
}: {
  lang: Lang;
  settings: GlobalAppSettings;
  onSettingsSaved: (next: GlobalAppSettings) => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}) {
  const isAr = lang === 'ar';
  const [tab, setTab] = useState<SettingsTab>('appearance');
  const [form, setForm] = useState<GlobalAppSettings>(settings);
  const [saving, setSaving] = useState(false);

  // Detected browser devices
  const [cameras, setCameras] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [camMsg, setCamMsg] = useState('');
  const [locMsg, setLocMsg] = useState('');
  const [newDevice, setNewDevice] = useState<{ name: string; kind: AppDevice['kind']; identifier: string; siteId: string; notes: string }>({
    name: '',
    kind: 'CAMERA',
    identifier: '',
    siteId: '',
    notes: '',
  });

  // Modules & Roles access matrix
  const [accessModules, setAccessModules] = useState<AnyDoc[]>([]);
  const [accessRoles, setAccessRoles] = useState<AnyDoc[]>([]);
  const [accessUsers, setAccessUsers] = useState<AnyDoc[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [toggling, setToggling] = useState<string>('');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const loadAccess = useCallback(async () => {
    try {
      const r = await apiFetch<{ modules: AnyDoc[]; roles: AnyDoc[]; users: AnyDoc[] }>('/api/settings/access');
      setAccessModules(r.modules || []);
      setAccessRoles(r.roles || []);
      setAccessUsers(r.users || []);
      if (!selectedRoleId && r.roles?.length) setSelectedRoleId(r.roles[0].id);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load access matrix');
    }
  }, [onError, selectedRoleId]);

  useEffect(() => {
    if (tab === 'modules') void loadAccess();
  }, [tab, loadAccess]);

  const saveSettings = async (override?: Partial<GlobalAppSettings>) => {
    setSaving(true);
    try {
      const payload = { ...form, ...(override || {}) };
      const res = await apiFetch<{ settings: GlobalAppSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setForm(res.settings);
      applyAppTheme(res.settings);
      // Persist camera/device preference for QR scanner & attendance helpers
      localStorage.setItem(
        'hrmain_global_device_prefs_v1',
        JSON.stringify({
          defaultCameraId: res.settings.defaultCameraId || '',
          defaultCameraFacing: res.settings.defaultCameraFacing || 'environment',
          locationEnabled: res.settings.locationEnabled !== false,
          defaultLat: res.settings.defaultLat,
          defaultLng: res.settings.defaultLng,
          defaultRadiusMeters: res.settings.defaultRadiusMeters || 250,
        })
      );
      onSettingsSaved(res.settings);
      onNotice(isAr ? 'تم حفظ إعدادات التطبيق وتطبيقها فوراً.' : 'Application settings saved and applied.');
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const detectCameras = async () => {
    setCamMsg('');
    try {
      if (!navigator.mediaDevices?.enumerateDevices) {
        setCamMsg(isAr ? 'المتصفح لا يدعم استكشاف الكاميرات.' : 'Browser does not support camera enumeration.');
        return;
      }
      // Request permission briefly so labels populate
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        s.getTracks().forEach((t) => t.stop());
      } catch { /* fallback to unlabelled list */ }
      const devs = await navigator.mediaDevices.enumerateDevices();
      const vids = devs
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({ deviceId: d.deviceId, label: d.label || `Camera ${idx + 1}` }));
      setCameras(vids);
      setCamMsg(
        vids.length
          ? isAr ? `تم العثور على ${vids.length} كاميرا.` : `Detected ${vids.length} camera(s).`
          : isAr ? 'لم يتم العثور على كاميرا متصلة.' : 'No cameras detected.'
      );
    } catch (e) {
      setCamMsg(e instanceof Error ? e.message : 'Camera detection failed');
    }
  };

  const captureLocation = () => {
    setLocMsg('');
    if (!navigator.geolocation) {
      setLocMsg(isAr ? 'المتصفح لا يدعم تحديد الموقع.' : 'Geolocation is not supported by this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          defaultLat: Number(pos.coords.latitude.toFixed(6)),
          defaultLng: Number(pos.coords.longitude.toFixed(6)),
        }));
        setLocMsg(isAr ? 'تم التقاط الإحداثيات بنجاح.' : 'GPS coordinates captured.');
      },
      (err) => {
        setLocMsg(err.message || (isAr ? 'تم رفض إذن الموقع.' : 'Location permission denied.'));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const addDevice = () => {
    if (!newDevice.name.trim()) return;
    const item: AppDevice = {
      id: `dev_${Date.now()}`,
      name: newDevice.name.trim(),
      kind: newDevice.kind,
      identifier: newDevice.identifier.trim(),
      siteId: newDevice.siteId.trim(),
      notes: newDevice.notes.trim(),
      active: true,
    };
    setForm((f) => ({ ...f, devices: [item, ...(f.devices || [])] }));
    setNewDevice({ name: '', kind: 'CAMERA', identifier: '', siteId: '', notes: '' });
  };

  const removeDevice = (id: string) => {
    setForm((f) => ({ ...f, devices: (f.devices || []).filter((d) => d.id !== id) }));
  };

  const toggleGlobalModule = (key: string) => {
    setForm((f) => {
      const cur = new Set(f.disabledModules || []);
      if (cur.has(key)) cur.delete(key);
      else cur.add(key);
      return { ...f, disabledModules: Array.from(cur) };
    });
  };

  const toggleRoleModule = async (roleId: string, moduleKey: string, enabled: boolean) => {
    setToggling(`${roleId}:${moduleKey}`);
    try {
      await apiFetch(`/api/settings/roles/${roleId}/module`, {
        method: 'POST',
        body: JSON.stringify({ moduleKey, enabled }),
      });
      setAccessRoles((prev) =>
        prev.map((r) =>
          r.id === roleId
            ? {
                ...r,
                permissions: {
                  ...(r.permissions || {}),
                  [moduleKey]: { ...(r.permissions?.[moduleKey] || { scope: 'own' }), view: enabled },
                },
              }
            : r
        )
      );
      onNotice(isAr ? 'تم تحديث صلاحية الدور.' : 'Role module access updated.');
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to toggle module');
    } finally {
      setToggling('');
    }
  };

  const selectedRole = accessRoles.find((r) => r.id === selectedRoleId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
            {isAr ? 'إعدادات التطبيق العامة' : 'Application Settings'}
          </h1>
          <p className="text-xs text-[#64748B]">
            {isAr
              ? 'الهوية والألوان والشعار والأجهزة المشتركة (الكاميرا والموقع) وتفعيل الوحدات للمستخدمين والأدوار'
              : 'Branding, color scheme, logo, shared devices (camera & GPS location), and module access for users & roles'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void saveSettings()}
          disabled={saving}
          className="min-h-[44px] px-5 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
          style={{ backgroundColor: form.brandColor || '#0F766E' }}
        >
          <Save className="w-4 h-4" />
          {saving ? (isAr ? 'جاري الحفظ...' : 'Saving...') : isAr ? 'حفظ التغييرات' : 'Save Settings'}
        </button>
      </div>

      {/* Wrapped responsive tabs */}
      <div className="flex flex-wrap items-center gap-1.5 pb-1 border-b border-[#E2E8F0]">
        {[
          { id: 'appearance' as SettingsTab, en: 'Appearance & Branding', ar: 'المظهر والهوية', icon: Palette },
          { id: 'devices' as SettingsTab, en: 'Devices (Camera & Location)', ar: 'الأجهزة (الكاميرا والموقع)', icon: Camera },
          { id: 'modules' as SettingsTab, en: 'Modules & Roles Access', ar: 'تفعيل الوحدات والأدوار', icon: Shield },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[42px] shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors ${
                active ? 'border-[var(--color-brand)] text-[var(--color-brand)] bg-slate-50' : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{isAr ? t.ar : t.en}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: APPEARANCE & BRANDING */}
      {tab === 'appearance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[var(--color-brand)]" />
              {isAr ? 'اسم التطبيق والشعار' : 'Application Name & Logo'}
            </h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-medium block mb-1">{isAr ? 'اسم التطبيق (إنجليزي)' : 'Application Name (English)'}</label>
                <input
                  value={form.appNameEn}
                  onChange={(e) => setForm({ ...form, appNameEn: e.target.value })}
                  className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg"
                />
              </div>
              <div>
                <label className="font-medium block mb-1">{isAr ? 'اسم التطبيق (عربي)' : 'Application Name (Arabic)'}</label>
                <input
                  value={form.appNameAr}
                  onChange={(e) => setForm({ ...form, appNameAr: e.target.value })}
                  className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg"
                />
              </div>
              <div className="space-y-2">
                <label className="font-medium block">{isAr ? 'شعار التطبيق' : 'Application Logo'}</label>
                <div className="flex items-center gap-3">
                  {form.logoUrl ? (
                    <img src={form.logoUrl} alt="Logo" className="w-14 h-14 rounded-xl object-contain border border-[#E2E8F0] bg-white p-1" />
                  ) : (
                    <div
                      className="w-14 h-14 rounded-xl text-white flex items-center justify-center font-bold text-xl"
                      style={{ backgroundColor: form.brandColor || '#0F766E' }}
                    >
                      {(form.appNameEn || 'H').slice(0, 1)}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <label className="min-h-[40px] px-3 rounded-lg border border-[#E2E8F0] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50">
                      <ImagePlus className="w-4 h-4" />
                      {isAr ? 'رفع شعار' : 'Upload Logo'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          if (e.target.files?.[0]) {
                            const url = await compressPhotoToDataUrl(e.target.files[0], 300, 0.85);
                            setForm((f) => ({ ...f, logoUrl: url }));
                          }
                        }}
                      />
                    </label>
                    {form.logoUrl && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, logoUrl: '' })}
                        className="min-h-[40px] px-3 rounded-lg border border-red-200 text-red-600 text-xs inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" /> {isAr ? 'إزالة' : 'Remove'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <Palette className="w-4 h-4 text-[var(--color-brand)]" />
              {isAr ? 'نظام الألوان' : 'Color Scheme'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {COLOR_PRESETS.map((p) => {
                const selected = form.colorScheme === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => {
                      const next = {
                        ...form,
                        colorScheme: p.key,
                        brandColor: p.brand,
                        brandHover: p.hover,
                        brandSoft: p.soft,
                        brandInk: p.ink,
                      };
                      setForm(next);
                      applyAppTheme(next);
                    }}
                    className={`min-h-[48px] px-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                      selected ? 'border-[#0F172A] bg-slate-50' : 'border-[#E2E8F0] hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-lg shrink-0" style={{ backgroundColor: p.brand }} />
                      <span>{isAr ? p.labelAr : p.labelEn}</span>
                    </span>
                    {selected && <Check className="w-4 h-4 text-[#0F172A]" />}
                  </button>
                );
              })}
            </div>
            <div className="pt-2 border-t border-[#E2E8F0] flex items-center gap-3 text-xs">
              <label className="font-medium">{isAr ? 'لون مخصص:' : 'Custom Brand Color:'}</label>
              <input
                type="color"
                value={form.brandColor || '#0F766E'}
                onChange={(e) => {
                  const val = e.target.value;
                  const next = { ...form, colorScheme: 'custom', brandColor: val, brandHover: val, brandInk: val };
                  setForm(next);
                  applyAppTheme(next);
                }}
                className="w-10 h-9 rounded border border-[#E2E8F0] cursor-pointer"
              />
              <span className="font-mono text-[#64748B]">{form.brandColor}</span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DEVICES (CAMERA, LOCATION, KIOSKS, SCANNERS) */}
      {tab === 'devices' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                  <Camera className="w-4 h-4 text-[var(--color-brand)]" />
                  {isAr ? 'إعدادات الكاميرا الافتراضية' : 'Default Camera (All Modules)'}
                </h2>
                <button
                  type="button"
                  onClick={() => void detectCameras()}
                  className="min-h-[36px] px-3 rounded-lg border border-[#E2E8F0] font-medium hover:bg-slate-50"
                >
                  {isAr ? 'استكشاف الكاميرات' : 'Detect Cameras'}
                </button>
              </div>
              {camMsg && <div className="text-[11px] text-[#0F766E]">{camMsg}</div>}
              <div>
                <label className="font-medium block mb-1">{isAr ? 'الاتجاه المفضل' : 'Preferred Facing Mode'}</label>
                <select
                  value={form.defaultCameraFacing}
                  onChange={(e) => setForm({ ...form, defaultCameraFacing: e.target.value === 'user' ? 'user' : 'environment' })}
                  className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white"
                >
                  <option value="environment">{isAr ? 'الخلفية (لمسح QR والأصول)' : 'Rear / Environment (QR & Assets)'}</option>
                  <option value="user">{isAr ? 'الأمامية (لبصمة الوجه)' : 'Front / User (Face Check-in)'}</option>
                </select>
              </div>
              {cameras.length > 0 && (
                <div>
                  <label className="font-medium block mb-1">{isAr ? 'جهاز الكاميرا المحدد' : 'Selected Camera Device'}</label>
                  <select
                    value={form.defaultCameraId}
                    onChange={(e) => {
                      const cam = cameras.find((c) => c.deviceId === e.target.value);
                      setForm({ ...form, defaultCameraId: e.target.value, defaultCameraLabel: cam?.label || '' });
                    }}
                    className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white"
                  >
                    <option value="">{isAr ? 'تلقائي' : 'Auto Select'}</option>
                    {cameras.map((c) => <option key={c.deviceId} value={c.deviceId}>{c.label}</option>)}
                  </select>
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[var(--color-brand)]" />
                  {isAr ? 'الموقع الجغرافي الافتراضي (GPS)' : 'Default Location / GPS'}
                </h2>
                <button
                  type="button"
                  onClick={captureLocation}
                  className="min-h-[36px] px-3 rounded-lg border border-[#E2E8F0] font-medium hover:bg-slate-50"
                >
                  {isAr ? 'التقاط موقعي الحالي' : 'Capture Current GPS'}
                </button>
              </div>
              {locMsg && <div className="text-[11px] text-[#0F766E]">{locMsg}</div>}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.locationEnabled}
                  onChange={(e) => setForm({ ...form, locationEnabled: e.target.checked })}
                />
                <span>{isAr ? 'تفعيل خدمات الموقع في الوحدات' : 'Enable location services across modules'}</span>
              </label>
              <input
                placeholder={isAr ? 'اسم الموقع الافتراضي' : 'Default location name (e.g. HQ Cairo)'}
                value={form.defaultLocationName}
                onChange={(e) => setForm({ ...form, defaultLocationName: e.target.value })}
                className="w-full min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg"
              />
              <div className="grid grid-cols-3 gap-2">
                <input type="number" step="any" placeholder="Lat" value={form.defaultLat ?? ''} onChange={(e) => setForm({ ...form, defaultLat: e.target.value ? Number(e.target.value) : null })} className="min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
                <input type="number" step="any" placeholder="Lng" value={form.defaultLng ?? ''} onChange={(e) => setForm({ ...form, defaultLng: e.target.value ? Number(e.target.value) : null })} className="min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
                <input type="number" placeholder="Radius (m)" value={form.defaultRadiusMeters} onChange={(e) => setForm({ ...form, defaultRadiusMeters: Number(e.target.value || 250) })} className="min-h-[40px] px-2.5 border border-[#E2E8F0] rounded-lg" />
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <Monitor className="w-4 h-4 text-[var(--color-brand)]" />
              {isAr ? 'سجل الأجهزة المشتركة (تُستخدم في أي وحدة)' : 'Registered Shared Devices (Available to Any Module)'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <input placeholder={isAr ? 'اسم الجهاز' : 'Device name'} value={newDevice.name} onChange={(e) => setNewDevice({ ...newDevice, name: e.target.value })} className="min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg" />
              <select value={newDevice.kind} onChange={(e) => setNewDevice({ ...newDevice, kind: e.target.value as AppDevice['kind'] })} className="min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg bg-white">
                <option value="CAMERA">CAMERA</option>
                <option value="LOCATION">LOCATION</option>
                <option value="KIOSK">KIOSK</option>
                <option value="SCANNER">SCANNER</option>
              </select>
              <input placeholder={isAr ? 'المعرف / الإحداثيات' : 'Device ID / Coords'} value={newDevice.identifier} onChange={(e) => setNewDevice({ ...newDevice, identifier: e.target.value })} className="min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg" />
              <input placeholder={isAr ? 'الموقع' : 'Site ID'} value={newDevice.siteId} onChange={(e) => setNewDevice({ ...newDevice, siteId: e.target.value })} className="min-h-[40px] px-3 border border-[#E2E8F0] rounded-lg" />
              <button type="button" onClick={addDevice} className="min-h-[40px] px-4 rounded-lg text-white font-semibold inline-flex items-center justify-center gap-1" style={{ backgroundColor: form.brandColor || '#0F766E' }}>
                <Plus className="w-4 h-4" /> {isAr ? 'إضافة جهاز' : 'Add Device'}
              </button>
            </div>
            {(form.devices || []).length === 0 ? (
              <div className="text-[#64748B] py-2">{isAr ? 'لا توجد أجهزة مضافة بعد.' : 'No shared devices added yet.'}</div>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {(form.devices || []).map((d) => (
                  <div key={d.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-[#0F172A]">{d.name}</span>{' '}
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-mono">{d.kind}</span>
                      <span className="text-[#64748B] ms-2">{d.identifier} {d.siteId ? `· ${d.siteId}` : ''}</span>
                    </div>
                    <button type="button" onClick={() => removeDevice(d.id)} className="text-red-600 hover:bg-red-50 p-1.5 rounded-lg">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ENABLE / DISABLE MODULES FOR USERS & ROLES */}
      {tab === 'modules' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {isAr ? 'تفعيل أو تعطيل الوحدات على مستوى التطبيق' : 'Global Module Enable / Disable'}
            </h2>
            <p className="text-xs text-[#64748B]">
              {isAr ? 'تعطيل أي وحدة يخفيها من مشغل التطبيقات لجميع المستخدمين.' : 'Disabling a module hides it from the launcher for all users immediately after saving.'}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {accessModules.map((m) => {
                const disabled = (form.disabledModules || []).includes(m.key);
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => toggleGlobalModule(m.key)}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
                      disabled ? 'bg-slate-50 border-slate-200 text-slate-400 line-through' : 'bg-emerald-50/50 border-emerald-200 text-[#0F172A]'
                    }`}
                  >
                    <span className="truncate">{isAr ? m.nameAr : m.nameEn}</span>
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${disabled ? 'bg-slate-300' : 'bg-emerald-500'}`} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                {isAr ? 'تفعيل الوحدات حسب الدور الوظيفي' : 'Enable / Disable Modules by Role'}
              </h2>
              <select
                value={selectedRoleId}
                onChange={(e) => setSelectedRoleId(e.target.value)}
                className="min-h-[40px] px-3 text-xs border border-[#E2E8F0] rounded-lg bg-white"
              >
                {accessRoles.map((r) => (
                  <option key={r.id} value={r.id}>{isAr ? r.nameAr : r.nameEn}</option>
                ))}
              </select>
            </div>
            {selectedRole && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {accessModules.map((m) => {
                  const enabled = Boolean(selectedRole.permissions?.[m.key]?.view);
                  const busy = toggling === `${selectedRole.id}:${m.key}`;
                  return (
                    <label
                      key={m.key}
                      className="min-h-[44px] px-3 rounded-xl border border-[#E2E8F0] flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50"
                    >
                      <span>{isAr ? m.nameAr : m.nameEn}</span>
                      <input
                        type="checkbox"
                        checked={enabled}
                        disabled={busy || selectedRole.id === 'super_admin'}
                        onChange={(e) => void toggleRoleModule(selectedRole.id, m.key, e.target.checked)}
                      />
                    </label>
                  );
                })}
              </div>
            )}
            <div className="text-[11px] text-[#64748B] pt-1">
              {isAr
                ? `إجمالي المستخدمين المسجلين: ${accessUsers.length}. لإدارة أدوار مستخدم معين استخدم شاشة "المستخدمون والصلاحيات".`
                : `Total users: ${accessUsers.length}. To assign or change roles for a specific user, open Users & Roles.`}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
