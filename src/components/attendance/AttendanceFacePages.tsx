import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Wifi,
  WifiOff,
  RefreshCw,
  MapPin,
  ShieldCheck,
  Trash2,
  Ban,
  UserCheck,
  LogIn,
  LogOut,
  Minimize2,
  Maximize2,
  Eye,
  EyeOff,
  Pencil,
  PauseCircle,
  PlayCircle,
  Plus,
  X,
} from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type {
  AttendanceDay,
  AttendanceFaceProfile,
  AttendanceSettings,
  AttendanceSite,
  Employee,
} from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';
import {
  captureVideoThumbnail,
  clearOfflinePunches,
  detectFaceFromVideo,
  enqueueOfflinePunch,
  getCurrentPositionAsync,
  getOrCreateDeviceId,
  listOfflinePunches,
  loadCachedDescriptors,
  loadFaceApi,
  matchDescriptor1toN,
  openCameraStream,
  saveCachedDescriptors,
  type CachedFaceProfile,
} from './faceLib.ts';

function useCamera(active: boolean, facingMode: 'user' | 'environment' = 'user') {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camError, setCamError] = useState('');
  const [camReady, setCamReady] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const retryCamera = useCallback(() => {
    setAttempt((a) => a + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!active) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setCamReady(false);
      return;
    }

    const start = async () => {
      setCamError('');
      setCamReady(false);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera API is not supported in this browser.');
        }
        const stream = await openCameraStream({ facingMode });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCamReady(true);
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Unable to access camera.';
          setCamError(msg);
        }
      }
    };

    void start();
    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [active, facingMode, attempt]);

  return { videoRef, camError, camReady, retryCamera };
}

// =========================================================================
// 1. FACE ENROLLMENT / PROTOTYPE PAGE (/attendance/enrollment)
// =========================================================================
interface FaceEnrollmentPageProps {
  lang: Lang;
  employees: Employee[];
  sites: AttendanceSite[];
  myEmpId?: string;
  canFace: boolean;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const POSE_STEPS = [
  { key: 'front', en: 'Front View', ar: 'أمام الكاميرا', hintEn: 'Look straight at the camera', hintAr: 'انظر مباشرة إلى الكاميرا' },
  { key: 'left', en: 'Slight Left', ar: 'إمالة لليسار', hintEn: 'Turn your head slightly left', hintAr: 'أدر رأسك قليلاً لليسار' },
  { key: 'right', en: 'Slight Right', ar: 'إمالة لليمين', hintEn: 'Turn your head slightly right', hintAr: 'أدر رأسك قليلاً لليمين' },
] as const;

export function FaceEnrollmentPage({
  lang,
  employees,
  sites,
  myEmpId,
  canFace,
  onError,
  onNotice,
}: FaceEnrollmentPageProps) {
  const ar = lang === 'ar';
  const [selectedEmpId, setSelectedEmpId] = useState(myEmpId || employees[0]?.id || '');
  const [selectedSiteId, setSelectedSiteId] = useState(sites[0]?.id || '');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [modelsState, setModelsState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [modelErr, setModelErr] = useState('');
  const [captures, setCaptures] = useState<Array<{ descriptor: number[]; thumb: string; score: number }>>([]);
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [profiles, setProfiles] = useState<AttendanceFaceProfile[]>([]);
  const [loadingProfiles, setLoadingProfiles] = useState(false);

  const { videoRef, camError, camReady } = useCamera(cameraOpen, 'user');

  const loadProfiles = useCallback(async () => {
    if (!canFace) return;
    setLoadingProfiles(true);
    try {
      const res = await apiFetch<{ profiles: AttendanceFaceProfile[] }>('/api/attendance/face-profiles');
      setProfiles(res.profiles || []);
    } catch {
      // ignore if restricted
    } finally {
      setLoadingProfiles(false);
    }
  }, [canFace]);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  useEffect(() => {
    if (!selectedEmpId && (myEmpId || employees[0]?.id)) {
      setSelectedEmpId(myEmpId || employees[0]?.id || '');
    }
  }, [myEmpId, employees, selectedEmpId]);

  useEffect(() => {
    if (!selectedSiteId && sites[0]?.id) {
      setSelectedSiteId(sites[0].id);
    }
  }, [sites, selectedSiteId]);

  const handleStartCamera = async () => {
    setCameraOpen(true);
    if (modelsState === 'ready') return;
    setModelsState('loading');
    setModelErr('');
    try {
      await loadFaceApi();
      setModelsState('ready');
    } catch (err) {
      setModelsState('error');
      setModelErr(err instanceof Error ? err.message : 'Failed to load face models');
    }
  };

  const handleCapture = async () => {
    if (!videoRef.current || !camReady || modelsState !== 'ready') return;
    setCapturing(true);
    try {
      const det = await detectFaceFromVideo(videoRef.current);
      if (!det) {
        onError(ar ? 'لم يتم اكتشاف وجه. تأكد من الإضاءة وحاول مرة أخرى.' : 'No face detected. Ensure good lighting and try again.');
        return;
      }
      if (det.multipleFaces) {
        onError(ar ? 'يوجد أكثر من وجه في الإطار. يجب أن يظهر شخص واحد فقط.' : 'Multiple faces detected. Only one person should be in frame.');
        return;
      }
      if (det.score < 0.5) {
        onError(ar ? 'جودة الصورة منخفضة. اقترب قليلاً وحسن الإضاءة.' : 'Image quality too low. Move closer and improve lighting.');
        return;
      }
      const thumb = captureVideoThumbnail(videoRef.current, 240, 0.72);
      setCaptures((prev) => [...prev.slice(0, 2), { descriptor: det.descriptor, thumb, score: det.score }]);
      onNotice(ar ? `تم التقاط الصورة ${captures.length + 1} من 3` : `Captured pose ${captures.length + 1} of 3`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Capture failed');
    } finally {
      setCapturing(false);
    }
  };

  const handleSave = async () => {
    if (!selectedEmpId) {
      onError(ar ? 'اختر الموظف أولاً.' : 'Please select an employee first.');
      return;
    }
    if (captures.length < 3) {
      onError(ar ? 'يجب التقاط 3 صور (أمام، يسار، يمين).' : 'Please capture all 3 guided poses first.');
      return;
    }
    if (!consent) {
      onError(ar ? 'يجب الموافقة على استخدام بصمة الوجه.' : 'Please confirm biometric consent first.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/attendance/enroll', {
        method: 'POST',
        body: JSON.stringify({
          empId: selectedEmpId,
          siteId: selectedSiteId,
          descriptors: captures.map((c) => c.descriptor),
          refPhotoUrl: captures[0]?.thumb || '',
          consentAccepted: true,
        }),
      });
      onNotice(ar ? 'تم حفظ بصمة الوجه بنجاح.' : 'Face profile enrolled successfully.');
      setCaptures([]);
      setConsent(false);
      setCameraOpen(false);
      void loadProfiles();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Enrollment failed');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (empId: string, status: 'DISABLED' | 'DELETED' | 'ACTIVE') => {
    try {
      await apiFetch(`/api/attendance/face-profiles/${empId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      onNotice(ar ? 'تم تحديث حالة البصمة.' : `Face profile marked ${status}.`);
      void loadProfiles();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Status update failed');
    }
  };

  const currentStep = POSE_STEPS[Math.min(captures.length, 2)];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {ar ? 'تسجيل بصمة الوجه (3 لقطات)' : 'Face Enrollment (3 Guided Captures)'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {ar
                ? 'تتم جميع عمليات الكاميرا محلياً في المتصفح ولا يتم تخزين الفيديو الخام.'
                : 'All camera processing runs locally in the browser. Raw video is never stored.'}
            </p>
          </div>
          {!cameraOpen ? (
            <button
              type="button"
              onClick={handleStartCamera}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59]"
            >
              <Camera className="w-4 h-4" />
              {ar ? 'تشغيل الكاميرا' : 'Start Camera'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCameraOpen(false)}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50"
            >
              {ar ? 'إغلاق الكاميرا' : 'Close Camera'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'الموظف / العامل' : 'Employee / Worker'}
            </label>
            <select
              value={selectedEmpId}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.empNo} — {ar ? e.nameAr || e.nameEn : e.nameEn}
                </option>
              ))}
              {!employees.length && myEmpId && <option value={myEmpId}>{myEmpId}</option>}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {ar ? 'الموقع الأساسي' : 'Primary Site'}
            </label>
            <select
              value={selectedSiteId}
              onChange={(e) => setSelectedSiteId(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {ar ? s.nameAr : s.nameEn}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className="lg:col-span-3 space-y-3">
            <div className="relative aspect-[4/3] bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover scale-x-[-1] ${cameraOpen ? 'block' : 'hidden'}`}
              />
              {!cameraOpen && (
                <div className="text-center text-slate-300 px-6">
                  <Camera className="w-10 h-10 mx-auto mb-2 opacity-60" />
                  <p className="text-sm">{ar ? 'اضغط "تشغيل الكاميرا" لبدء التسجيل' : 'Click "Start Camera" to begin enrollment'}</p>
                </div>
              )}
              {cameraOpen && modelsState === 'loading' && (
                <div className="absolute inset-0 bg-slate-900/70 flex items-center justify-center text-white text-sm">
                  <RefreshCw className="w-4 h-4 animate-spin me-2" />
                  {ar ? 'جاري تحميل نماذج التعرف على الوجه...' : 'Loading face recognition models...'}
                </div>
              )}
              {(camError || modelErr) && (
                <div className="absolute inset-x-4 bottom-4 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg p-3">
                  {camError || modelErr}
                </div>
              )}
              {cameraOpen && camReady && captures.length < 3 && (
                <div className="absolute top-3 inset-x-3 flex justify-center">
                  <span className="px-3 py-1.5 rounded-lg bg-slate-900/75 text-white text-xs font-medium">
                    {ar ? currentStep.hintAr : currentStep.hintEn}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!camReady || modelsState !== 'ready' || capturing || captures.length >= 3}
                onClick={handleCapture}
                className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59] disabled:opacity-50"
              >
                <Camera className="w-4 h-4" />
                {capturing
                  ? ar
                    ? 'جاري الالتقاط...'
                    : 'Analyzing...'
                  : captures.length >= 3
                    ? ar
                      ? 'اكتملت اللقطات الثلاث'
                      : 'All 3 Poses Captured'
                    : ar
                      ? `التقاط: ${currentStep.ar}`
                      : `Capture: ${currentStep.en}`}
              </button>
              {captures.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCaptures([])}
                  className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-200 text-slate-700 text-sm hover:bg-slate-50"
                >
                  {ar ? 'إعادة الالتقاط' : 'Reset'}
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-2 flex flex-col justify-between space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {POSE_STEPS.map((step, idx) => {
                const cap = captures[idx];
                return (
                  <div
                    key={step.key}
                    className={`border rounded-lg p-2 text-center ${
                      cap ? 'border-[#0F766E] bg-teal-50/40' : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="aspect-square rounded bg-slate-200 overflow-hidden mb-1.5 flex items-center justify-center">
                      {cap?.thumb ? (
                        <img src={cap.thumb} alt={step.en} className="w-full h-full object-cover scale-x-[-1]" />
                      ) : (
                        <span className="text-xs text-slate-400">{idx + 1}</span>
                      )}
                    </div>
                    <p className="text-[11px] font-medium text-slate-700">{ar ? step.ar : step.en}</p>
                    {cap && <p className="text-[10px] text-[#0F766E]">{Math.round(cap.score * 100)}%</p>}
                  </div>
                );
              })}
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100">
              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#0F766E]"
                />
                <span>
                  {ar
                    ? 'أوافق على تخزين بصمة الوجه الرقمية وصورة مرجعية واحدة لأغراض تسجيل الحضور والانصراف فقط، مع حذفها عند إنهاء الخدمة.'
                    : 'I consent to storing numeric face descriptors and one reference photo strictly for attendance verification. Data is deleted upon termination.'}
                </span>
              </label>

              <button
                type="button"
                disabled={saving || captures.length < 3 || !consent}
                onClick={handleSave}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59] disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                {saving ? (ar ? 'جاري الحفظ...' : 'Saving...') : ar ? 'حفظ بصمة الوجه' : 'Save Face Profile'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {canFace && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {ar ? 'ملفات البصمة المسجلة' : 'Enrolled Face Profiles'}
            </h3>
            <span className="text-xs text-slate-500">{profiles.length}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="text-start px-4 py-2.5">{ar ? 'الموظف' : 'Employee'}</th>
                  <th className="text-start px-4 py-2.5">{ar ? 'الموقع' : 'Site'}</th>
                  <th className="text-start px-4 py-2.5">{ar ? 'الحالة' : 'Status'}</th>
                  <th className="text-start px-4 py-2.5">{ar ? 'عدد القوالب' : 'Templates'}</th>
                  <th className="text-start px-4 py-2.5">{ar ? 'آخر تحديث' : 'Updated'}</th>
                  <th className="text-end px-4 py-2.5">{ar ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingProfiles && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                      {ar ? 'جاري التحميل...' : 'Loading...'}
                    </td>
                  </tr>
                )}
                {!loadingProfiles && !profiles.length && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                      {ar ? 'لا توجد بصمات مسجلة بعد.' : 'No face profiles enrolled yet.'}
                    </td>
                  </tr>
                )}
                {profiles.map((p) => {
                  const emp = employees.find((e) => e.id === p.empId);
                  const site = sites.find((s) => s.id === p.siteId);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          {p.refPhotoUrl ? (
                            <img src={p.refPhotoUrl} alt="" className="w-8 h-8 rounded-full object-cover border border-slate-200" />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 text-xs">
                              <UserCheck className="w-4 h-4" />
                            </div>
                          )}
                          <div>
                            <div className="font-medium text-slate-900">
                              {emp ? (ar ? emp.nameAr || emp.nameEn : emp.nameEn) : p.empId}
                            </div>
                            <div className="text-xs text-slate-500">{emp?.empNo || ''}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{site ? (ar ? site.nameAr : site.nameEn) : p.siteId || '—'}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            p.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700'
                              : p.status === 'DISABLED'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{p.descriptors?.length || 0}</td>
                      <td className="px-4 py-2.5 text-slate-500 text-xs">{p.updatedAt?.slice(0, 10) || '—'}</td>
                      <td className="px-4 py-2.5 text-end">
                        <div className="inline-flex items-center gap-1">
                          {p.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(p.empId, 'DISABLED')}
                              className="min-h-[36px] px-2.5 rounded border border-slate-200 text-xs text-amber-700 hover:bg-amber-50 inline-flex items-center gap-1"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              {ar ? 'تعطيل' : 'Disable'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(p.empId, 'ACTIVE')}
                              className="min-h-[36px] px-2.5 rounded border border-slate-200 text-xs text-emerald-700 hover:bg-emerald-50"
                            >
                              {ar ? 'تفعيل' : 'Enable'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleStatusChange(p.empId, 'DELETED')}
                            className="min-h-[36px] px-2.5 rounded border border-slate-200 text-xs text-red-600 hover:bg-red-50 inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {ar ? 'حذف' : 'Delete'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 2. STAFF PHONE PUNCH PAGE (/attendance/punch)
// =========================================================================
interface StaffPunchPageProps {
  lang: Lang;
  sites: AttendanceSite[];
  myEmpId?: string;
  onOpenSettings?: () => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function StaffPunchPage({ lang, sites, myEmpId, onOpenSettings, onError, onNotice }: StaffPunchPageProps) {
  const ar = lang === 'ar';
  const [siteId, setSiteId] = useState(sites[0]?.id || '');
  const [cameraOpen, setCameraOpen] = useState(true);
  const [modelsState, setModelsState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [gps, setGps] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [gpsErr, setGpsErr] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [punching, setPunching] = useState(false);
  const [result, setResult] = useState<{ status: string; flags?: string[]; reason?: string; distanceMeters?: number; faceScore?: number } | null>(null);
  const [failCount, setFailCount] = useState(0);
  const [corrReason, setCorrReason] = useState('');
  const [corrSent, setCorrSent] = useState(false);

  const { videoRef, camError, camReady, retryCamera } = useCamera(cameraOpen, 'user');
  const deviceId = getOrCreateDeviceId('phone');

  useEffect(() => {
    if (!siteId && sites[0]?.id) setSiteId(sites[0].id);
  }, [sites, siteId]);

  useEffect(() => {
    let active = true;
    setModelsState('loading');
    loadFaceApi()
      .then(() => active && setModelsState('ready'))
      .catch(() => active && setModelsState('error'));

    setGpsLoading(true);
    getCurrentPositionAsync()
      .then((pos) => active && setGps(pos))
      .catch((err) => active && setGpsErr(err instanceof Error ? err.message : 'GPS error'))
      .finally(() => active && setGpsLoading(false));

    return () => {
      active = false;
    };
  }, []);

  const refreshGps = async () => {
    setGpsErr('');
    setGpsLoading(true);
    try {
      const pos = await getCurrentPositionAsync();
      setGps(pos);
    } catch (err) {
      setGpsErr(err instanceof Error ? err.message : 'GPS error');
    } finally {
      setGpsLoading(false);
    }
  };

  const handlePunch = async (type: 'IN' | 'OUT') => {
    if (!videoRef.current || !camReady || modelsState !== 'ready') {
      onError(ar ? 'الكاميرا أو نموذج الوجه غير جاهز بعد.' : 'Camera or face model is not ready yet.');
      return;
    }
    setPunching(true);
    setResult(null);
    try {
      const det1 = await detectFaceFromVideo(videoRef.current);
      if (!det1 || det1.multipleFaces) {
        setFailCount((c) => c + 1);
        onError(ar ? 'تأكد من ظهور وجه واحد فقط في الإطار.' : 'Ensure exactly one face is visible in frame.');
        return;
      }
      // Simple client-side liveness check (blink or slight head yaw)
      const livenessOk = det1.ear < 0.25 || Math.abs(det1.yaw) > 0.08 || det1.score > 0.65;
      const thumb = captureVideoThumbnail(videoRef.current, 200, 0.6);

      let pos = gps;
      if (!pos) {
        try {
          pos = await getCurrentPositionAsync(4000);
          setGps(pos);
        } catch {
          pos = { lat: 0, lng: 0, accuracy: 999 };
        }
      }

      const res = await apiFetch<{
        result?: string;
        flags?: string[];
        reason?: string;
        distanceMeters?: number;
        faceScore?: number;
        punch?: { result: string; flags?: string[]; reason?: string; distanceMeters?: number; faceScore?: number };
      }>('/api/attendance/punch', {
        method: 'POST',
        body: JSON.stringify({
          siteId,
          type,
          deviceId,
          clientTime: new Date().toISOString(),
          lat: pos.lat,
          lng: pos.lng,
          accuracy: pos.accuracy,
          descriptor: det1.descriptor,
          liveness: livenessOk,
          selfieUrl: thumb,
        }),
      });

      const p = res.punch ?? {
        result: res.result || 'REVIEW',
        flags: res.flags,
        reason: res.reason,
        distanceMeters: res.distanceMeters,
        faceScore: res.faceScore,
      };
      setResult({
        status: p.result,
        flags: p.flags,
        reason: p.reason,
        distanceMeters: p.distanceMeters,
        faceScore: p.faceScore,
      });

      if (p.result === 'REJECTED') {
        setFailCount((c) => c + 1);
      } else {
        setFailCount(0);
        onNotice(
          p.result === 'ACCEPTED'
            ? ar
              ? 'تم تسجيل البصمة بنجاح.'
              : 'Punch accepted.'
            : ar
              ? 'تم حفظ البصمة للمراجعة.'
              : 'Punch saved for HR review.'
        );
      }
    } catch (err) {
      setFailCount((c) => c + 1);
      onError(err instanceof Error ? err.message : 'Punch failed');
    } finally {
      setPunching(false);
    }
  };

  const submitCorrection = async () => {
    if (!corrReason.trim()) return;
    try {
      await apiFetch('/api/attendance/corrections', {
        method: 'POST',
        body: JSON.stringify({
          empId: myEmpId,
          siteId,
          date: new Date().toISOString().slice(0, 10),
          type: 'MISSING_PUNCH',
          reason: corrReason.trim(),
        }),
      });
      setCorrSent(true);
      onNotice(ar ? 'تم إرسال طلب التصحيح.' : 'Correction request submitted.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to submit correction');
    }
  };

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {ar ? 'تسجيل الحضور والانصراف' : 'Staff Check In / Out'}
            </h2>
            <p className="text-xs text-slate-500">{ar ? `الجهاز: ${deviceId}` : `Device: ${deviceId}`}</p>
          </div>
          <button
            type="button"
            onClick={() => setCameraOpen((v) => !v)}
            className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
          >
            {cameraOpen ? (ar ? 'إيقاف' : 'Hide') : ar ? 'تشغيل' : 'Show'}
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            {ar ? 'الموقع' : 'Site'}
          </label>
          <select
            value={siteId}
            onChange={(e) => setSiteId(e.target.value)}
            className="w-full min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
          >
            {!sites.length && (
              <option value="">
                {ar ? 'لا توجد مواقع — قم بتحميل البيانات الافتراضية من الإعدادات' : 'No sites yet — seed defaults in Settings'}
              </option>
            )}
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {ar ? s.nameAr : s.nameEn}
              </option>
            ))}
          </select>
        </div>

        <div className="relative aspect-[4/3] bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover scale-x-[-1] ${cameraOpen && camReady ? 'block' : 'hidden'}`}
          />
          {modelsState === 'loading' && !camError && (
            <div className="absolute top-3 inset-x-3 flex justify-center">
              <span className="px-3 py-1 rounded bg-slate-900/75 text-white text-xs">
                {ar ? 'جاري تحميل نموذج التحقق...' : 'Loading face model...'}
              </span>
            </div>
          )}
          {camError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
              <Camera className="w-8 h-8 text-red-300" />
              <div className="space-y-1 max-w-xs">
                <p className="text-sm font-medium text-red-200">{camError}</p>
                <p className="text-xs text-slate-300">
                  {ar
                    ? 'اسمح بالوصول إلى الكاميرا من المتصفح أو افتح التطبيق في تبويب جديد ثم اضغط إعادة المحاولة.'
                    : 'Allow camera access in your browser (or open the app in a new tab), then click Retry.'}
                </p>
              </div>
              <button
                type="button"
                onClick={retryCamera}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-4 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#115E59]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {ar ? 'إعادة المحاولة' : 'Retry Camera'}
              </button>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <MapPin className="w-4 h-4 text-[#0F766E]" />
              <span>{ar ? 'الموقع الحالي' : 'Current Location'}</span>
              {gps && (
                <span className="font-normal text-slate-500">
                  (±{gps.accuracy}m)
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={refreshGps}
              disabled={gpsLoading}
              className="inline-flex items-center gap-1 text-xs text-[#0F766E] font-medium hover:underline disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
              <span>
                {gpsLoading
                  ? (ar ? 'جاري التحديد...' : 'Locating...')
                  : (ar ? 'تحديد الموقع' : 'Get Location')}
              </span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="punch-lat" className="block text-[11px] font-medium text-slate-600 mb-1">
                {ar ? 'خط العرض (Latitude)' : 'Latitude'}
              </label>
              <input
                id="punch-lat"
                type="text"
                readOnly
                value={gps ? gps.lat.toFixed(6) : ''}
                placeholder={gpsLoading ? (ar ? 'جاري التحديد...' : 'Locating...') : '—'}
                className="w-full min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-mono text-slate-800 tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="punch-lng" className="block text-[11px] font-medium text-slate-600 mb-1">
                {ar ? 'خط الطول (Longitude)' : 'Longitude'}
              </label>
              <input
                id="punch-lng"
                type="text"
                readOnly
                value={gps ? gps.lng.toFixed(6) : ''}
                placeholder={gpsLoading ? (ar ? 'جاري التحديد...' : 'Locating...') : '—'}
                className="w-full min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-mono text-slate-800 tabular-nums"
              />
            </div>
          </div>
          {gpsErr && (
            <p className="text-[11px] text-amber-700">{gpsErr}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={punching || !camReady || modelsState !== 'ready'}
            onClick={() => handlePunch('IN')}
            className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-50"
          >
            <LogIn className="w-4 h-4" />
            {ar ? 'حضور' : 'Check In'}
          </button>
          <button
            type="button"
            disabled={punching || !camReady || modelsState !== 'ready'}
            onClick={() => handlePunch('OUT')}
            className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#0F766E] text-[#0F766E] text-sm font-semibold hover:bg-teal-50 disabled:opacity-50"
          >
            <LogOut className="w-4 h-4" />
            {ar ? 'انصراف' : 'Check Out'}
          </button>
        </div>

        {result && (
          <div
            className={`rounded-xl border p-4 text-sm ${
              result.status === 'ACCEPTED'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : result.status === 'REVIEW'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {result.status === 'ACCEPTED' ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : result.status === 'REVIEW' ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <XCircle className="w-5 h-5" />
              )}
              <span>{result.status}</span>
            </div>
            {result.flags?.includes('OUTSIDE_PERMITTED_RANGE') ? (
              <p className="text-xs mt-1 font-medium">
                {ar
                  ? 'الموقع الحالي خارج النطاق المسموح به.'
                  : 'The current location is outside the permitted range.'}
              </p>
            ) : (
              result.reason && <p className="text-xs mt-1">{result.reason}</p>
            )}
            {typeof result.distanceMeters === 'number' && (
              <p className="text-xs mt-1">
                {ar ? `المسافة من الموقع: ${result.distanceMeters} متر` : `Distance from site: ${result.distanceMeters}m`}
              </p>
            )}
            {result.flags?.length && !result.reason ? (
              <p className="text-xs mt-1 opacity-80">{result.flags.join(', ')}</p>
            ) : null}
            {onOpenSettings && result.status !== 'ACCEPTED' && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="mt-2 inline-flex items-center text-xs font-semibold underline hover:opacity-80"
              >
                {ar ? 'تعديل الحدود في الإعدادات' : 'Adjust Thresholds in Settings'}
              </button>
            )}
          </div>
        )}

        {failCount >= 3 && !corrSent && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2.5">
            <p className="text-xs font-medium text-amber-900">
              {ar
                ? 'تعذرت المحاولة 3 مرات. يمكنك إرسال طلب تصحيح للموارد البشرية.'
                : '3 failed attempts. You can submit a correction request to HR.'}
            </p>
            <div>
              <label className="block text-xs font-medium text-amber-900 mb-1">
                {ar ? 'سبب طلب التصحيح' : 'Correction Reason'}
              </label>
              <input
                type="text"
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                placeholder={ar ? 'سبب الطلب...' : 'Reason for correction...'}
                className="w-full min-h-[44px] rounded-lg border border-amber-200 bg-white px-3 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={submitCorrection}
              className="min-h-[44px] w-full rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700"
            >
              {ar ? 'إرسال طلب تصحيح' : 'Request Correction'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// =========================================================================
// 3. KIOSK TABLET PAGE (/attendance/kiosk)
// =========================================================================
interface KioskPageProps {
  lang: Lang;
  sites: AttendanceSite[];
  employees: Employee[];
  settings: AttendanceSettings;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function KioskPage({ lang, sites, employees, settings, onError, onNotice }: KioskPageProps) {
  const ar = lang === 'ar';
  const [siteId, setSiteId] = useState(sites[0]?.id || '');
  const [punchType, setPunchType] = useState<'IN' | 'OUT'>('IN');
  const [fullscreen, setFullscreen] = useState(false);
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [queueCount, setQueueCount] = useState(0);
  const [profiles, setProfiles] = useState<CachedFaceProfile[]>([]);
  const [modelsReady, setModelsReady] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [matched, setMatched] = useState<{ profile: CachedFaceProfile; distance: number; thumb: string } | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualWorkerName, setManualWorkerName] = useState('');
  const [manualNationalId, setManualNationalId] = useState('');
  const [manualProjectName, setManualProjectName] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(true);
  const [enrolledProfiles, setEnrolledProfiles] = useState<Array<{ empId: string; name: string; enrolledAt: string }>>([]);
  const [registerDays, setRegisterDays] = useState<AttendanceDay[]>([]);
  const [registerMonth, setRegisterMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [registerLoading, setRegisterLoading] = useState(false);

  // Kiosk Projects state
  const [kioskProjects, setKioskProjects] = useState<Array<{ id: string; name: string; status: 'ACTIVE' | 'SUSPENDED' }>>([]);
  const [newProjectName, setNewProjectName] = useState('');
  const [editProjectId, setEditProjectId] = useState<string | null>(null);
  const [editProjectName, setEditProjectName] = useState('');
  const [confirmDelProjectId, setConfirmDelProjectId] = useState<string | null>(null);

  // Kiosk Workers (independent employee list) state
  const [kioskWorkers, setKioskWorkers] = useState<Array<{ id: string; name: string; nationalId?: string; projectName?: string; status: 'ACTIVE' | 'SUSPENDED' }>>([]);
  const [newWorker, setNewWorker] = useState({ name: '', nationalId: '', projectName: '' });
  const [editWorkerId, setEditWorkerId] = useState<string | null>(null);
  const [editWorkerForm, setEditWorkerForm] = useState({ name: '', nationalId: '', projectName: '' });
  const [confirmDelWorkerId, setConfirmDelWorkerId] = useState<string | null>(null);

  const { videoRef, camError, camReady } = useCamera(cameraOpen, 'user');
  const deviceId = getOrCreateDeviceId('kiosk');

  useEffect(() => {
    if (!siteId && sites[0]?.id) setSiteId(sites[0].id);
  }, [sites, siteId]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refreshQueueCount = useCallback(async () => {
    const items = await listOfflinePunches();
    setQueueCount(items.length);
  }, []);

  useEffect(() => {
    void refreshQueueCount();
    loadFaceApi()
      .then(() => setModelsReady(true))
      .catch(() => {});
  }, [refreshQueueCount]);

  // Load & cache site descriptors in IndexedDB
  useEffect(() => {
    let active = true;
    const loadSiteProfiles = async () => {
      const cached = await loadCachedDescriptors();
      if (active && cached.length) setProfiles(cached);
      if (!online) return;
      try {
        const res = await apiFetch<{ profiles: AttendanceFaceProfile[] }>('/api/attendance/face-profiles');
        const list: CachedFaceProfile[] = (res.profiles || [])
          .filter((p) => p.status === 'ACTIVE' && (!siteId || !p.siteId || p.siteId === siteId))
          .map((p) => {
            const emp = employees.find((e) => e.id === p.empId);
            return {
              empId: p.empId,
              empNo: emp?.empNo,
              empNameEn: emp?.nameEn,
              empNameAr: emp?.nameAr,
              siteId: p.siteId,
              descriptors: p.descriptors || [],
              refPhotoUrl: p.refPhotoUrl,
            };
          });
        if (active) {
          setProfiles(list);
          setEnrolledProfiles(
            (res.profiles || [])
              .filter((p) => p.status === 'ACTIVE' && (!siteId || !p.siteId || p.siteId === siteId))
              .map((p) => {
                const emp = employees.find((e) => e.id === p.empId);
                return {
                  empId: p.empId,
                  name: ar ? (emp?.nameAr || emp?.nameEn || p.empId) : (emp?.nameEn || emp?.nameAr || p.empId),
                  enrolledAt: p.consentAt || p.updatedAt || '',
                };
              })
              .sort((a, b) => a.name.localeCompare(b.name, ar ? 'ar' : 'en', { sensitivity: 'base' }))
          );
          await saveCachedDescriptors(list);
        }
      } catch {
        // Fallback to cached IndexedDB profiles
      }
    };
    void loadSiteProfiles();
    return () => {
      active = false;
    };
  }, [siteId, online, employees, ar]);

  const loadRegister = useCallback(async () => {
    if (!online) return;
    setRegisterLoading(true);
    try {
      const qs = siteId ? `?siteId=${encodeURIComponent(siteId)}` : '';
      const res = await apiFetch<{ days: AttendanceDay[] }>(`/api/attendance/days${qs}`);
      setRegisterDays(res.days || []);
    } catch {
      // Keep existing list on transient error
    } finally {
      setRegisterLoading(false);
    }
  }, [siteId, online]);

  useEffect(() => {
    void loadRegister();
  }, [loadRegister]);

  const loadKioskLists = useCallback(async () => {
    if (!online) return;
    try {
      const [pRes, wRes] = await Promise.all([
        apiFetch<{ projects: Array<{ id: string; name: string; status: 'ACTIVE' | 'SUSPENDED' }> }>('/api/attendance/kiosk/projects'),
        apiFetch<{ workers: Array<{ id: string; name: string; nationalId?: string; projectName?: string; status: 'ACTIVE' | 'SUSPENDED' }> }>('/api/attendance/kiosk/workers'),
      ]);
      setKioskProjects(pRes.projects || []);
      setKioskWorkers(wRes.workers || []);
    } catch {
      // Ignore transient load error
    }
  }, [online]);

  useEffect(() => {
    void loadKioskLists();
  }, [loadKioskLists]);

  const recordKioskPunch = async (payload: {
    empId: string;
    workerName?: string;
    nationalId?: string;
    projectName?: string;
    empNameEn?: string;
    empNameAr?: string;
    descriptor?: number[];
    faceScore?: number;
    thumb?: string;
  }) => {
    const offlineId = `kiosk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const clientTime = new Date().toISOString();

    if (!online) {
      await enqueueOfflinePunch({
        offlineId,
        empId: payload.empId,
        empNameEn: payload.empNameEn,
        empNameAr: payload.empNameAr,
        siteId,
        type: punchType,
        deviceId,
        clientTime,
        descriptor: payload.descriptor || [],
        faceScore: payload.faceScore,
        selfieUrl: payload.thumb,
      });
      await refreshQueueCount();
      onNotice(ar ? 'تم حفظ البصمة محلياً (بدون اتصال).' : 'Punch queued offline.');
      return;
    }

    try {
      await apiFetch('/api/attendance/kiosk/punch', {
        method: 'POST',
        body: JSON.stringify({
          empId: payload.empId,
          workerName: payload.workerName,
          nationalId: payload.nationalId,
          projectName: payload.projectName,
          siteId,
          type: punchType,
          deviceId,
          clientTime,
          offlineId,
          descriptor: payload.descriptor || [],
          selfieUrl: payload.thumb,
        }),
      });
      onNotice(ar ? 'تم تسجيل حضور العامل.' : 'Worker punch recorded.');
      void loadRegister();
      void loadKioskLists();
    } catch {
      await enqueueOfflinePunch({
        offlineId,
        empId: payload.empId,
        empNameEn: payload.empNameEn,
        empNameAr: payload.empNameAr,
        siteId,
        type: punchType,
        deviceId,
        clientTime,
        descriptor: payload.descriptor || [],
        faceScore: payload.faceScore,
        selfieUrl: payload.thumb,
      });
      await refreshQueueCount();
      onNotice(ar ? 'تم حفظ البصمة في قائمة الانتظار.' : 'Connection issue — punch queued offline.');
    }
  };

  const handleScanOnce = async () => {
    if (!videoRef.current || !camReady || !modelsReady) return;
    setScanning(true);
    try {
      const det = await detectFaceFromVideo(videoRef.current);
      if (!det) {
        onError(ar ? 'لم يتم اكتشاف وجه.' : 'No face detected.');
        return;
      }
      const match = matchDescriptor1toN(det.descriptor, profiles, settings.faceThreshold || 0.55);
      if (!match.profile || match.ambiguous) {
        setManualOpen(true);
        onError(
          match.ambiguous
            ? ar
              ? 'نتيجة غير حاسمة. أدخل رقم العامل أو رمز المشرف.'
              : 'Ambiguous match. Enter worker number or foreman PIN.'
            : ar
              ? 'لم يتم العثور على تطابق. استخدم الإدخال اليدوي.'
              : 'No match found. Use worker number or foreman PIN.'
        );
        return;
      }
      const thumb = captureVideoThumbnail(videoRef.current, 180, 0.6);
      setMatched({ profile: match.profile, distance: match.distance, thumb });
      await recordKioskPunch({
        empId: match.profile.empId,
        empNameEn: match.profile.empNameEn,
        empNameAr: match.profile.empNameAr,
        descriptor: det.descriptor,
        faceScore: match.distance,
        thumb,
      });
      setTimeout(() => setMatched(null), 2200);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Scan failed');
    } finally {
      setScanning(false);
    }
  };

  const handleSync = async () => {
    const items = await listOfflinePunches();
    if (!items.length) return;
    setSyncing(true);
    try {
      await apiFetch('/api/attendance/kiosk/sync', {
        method: 'POST',
        body: JSON.stringify({ punches: items }),
      });
      await clearOfflinePunches(items.map((i) => i.offlineId));
      await refreshQueueCount();
      onNotice(ar ? `تمت مزامنة ${items.length} بصمة.` : `Synced ${items.length} queued punch(es).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleManualSubmit = async () => {
    const name = manualWorkerName.trim();
    if (!name) {
      onError(ar ? 'أدخل اسم العامل.' : 'Enter a worker name.');
      return;
    }
    await recordKioskPunch({
      empId: '',
      workerName: name,
      nationalId: manualNationalId.trim(),
      projectName: manualProjectName.trim(),
      empNameEn: name,
      empNameAr: name,
    });
    setManualWorkerName('');
    setManualNationalId('');
    setManualProjectName('');
    setManualOpen(false);
  };

  // Project CRUD
  const addProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    try {
      await apiFetch('/api/attendance/kiosk/projects', {
        method: 'POST',
        body: JSON.stringify({ name: newProjectName.trim() }),
      });
      setNewProjectName('');
      onNotice(ar ? 'تمت إضافة المشروع.' : 'Project added.');
      await loadKioskLists();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add project');
    }
  };

  const saveEditProject = async (id: string) => {
    if (!editProjectName.trim()) return;
    try {
      await apiFetch(`/api/attendance/kiosk/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editProjectName.trim() }),
      });
      setEditProjectId(null);
      onNotice(ar ? 'تم تحديث المشروع.' : 'Project updated.');
      await loadKioskLists();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update project');
    }
  };

  const toggleProjectStatus = async (p: { id: string; status: 'ACTIVE' | 'SUSPENDED' }) => {
    const nextStatus = p.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    try {
      await apiFetch(`/api/attendance/kiosk/projects/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      onNotice(nextStatus === 'SUSPENDED' ? (ar ? 'تم إيقاف المشروع.' : 'Project suspended.') : (ar ? 'تم تفعيل المشروع.' : 'Project activated.'));
      await loadKioskLists();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const deleteProject = async (id: string) => {
    try {
      await apiFetch(`/api/attendance/kiosk/projects/${id}`, { method: 'DELETE' });
      setConfirmDelProjectId(null);
      onNotice(ar ? 'تم حذف المشروع.' : 'Project deleted.');
      await loadKioskLists();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete project');
    }
  };

  // Kiosk Worker CRUD
  const addWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWorker.name.trim()) return;
    try {
      await apiFetch('/api/attendance/kiosk/workers', {
        method: 'POST',
        body: JSON.stringify({ ...newWorker, name: newWorker.name.trim(), siteId }),
      });
      setNewWorker({ name: '', nationalId: '', projectName: '' });
      onNotice(ar ? 'تمت إضافة العامل.' : 'Kiosk worker added.');
      await loadKioskLists();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add worker');
    }
  };

  const saveEditWorker = async (id: string) => {
    if (!editWorkerForm.name.trim()) return;
    try {
      await apiFetch(`/api/attendance/kiosk/workers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(editWorkerForm),
      });
      setEditWorkerId(null);
      onNotice(ar ? 'تم تحديث بيانات العامل.' : 'Kiosk worker updated.');
      await loadKioskLists();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update worker');
    }
  };

  const toggleWorkerStatus = async (w: { id: string; status: 'ACTIVE' | 'SUSPENDED' }) => {
    const nextStatus = w.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    try {
      await apiFetch(`/api/attendance/kiosk/workers/${w.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      onNotice(nextStatus === 'SUSPENDED' ? (ar ? 'تم إيقاف العامل.' : 'Worker suspended.') : (ar ? 'تم تفعيل العامل.' : 'Worker activated.'));
      await loadKioskLists();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const deleteWorker = async (id: string) => {
    try {
      await apiFetch(`/api/attendance/kiosk/workers/${id}`, { method: 'DELETE' });
      setConfirmDelWorkerId(null);
      onNotice(ar ? 'تم حذف العامل.' : 'Kiosk worker deleted.');
      await loadKioskLists();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete worker');
    }
  };

  return (
    <div className={fullscreen ? 'fixed inset-0 z-50 bg-slate-950 text-white p-4 flex flex-col' : 'space-y-4'}>
      <div className={`flex flex-wrap items-center justify-between gap-3 ${fullscreen ? 'pb-3 border-b border-slate-800' : 'bg-white border border-slate-200 rounded-xl p-4'}`}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label className={`text-xs font-medium whitespace-nowrap ${fullscreen ? 'text-slate-300' : 'text-slate-600'}`}>
              {ar ? 'الموقع' : 'Site'}
            </label>
            <select
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
              className={`min-h-[44px] rounded-lg border px-3 text-sm ${fullscreen ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'}`}
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {ar ? s.nameAr : s.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setPunchType('IN')}
              className={`min-h-[44px] px-4 text-sm font-semibold ${punchType === 'IN' ? 'bg-[#0F766E] text-white' : fullscreen ? 'bg-slate-900 text-slate-300' : 'bg-white text-slate-600'}`}
            >
              {ar ? 'دخول' : 'IN'}
            </button>
            <button
              type="button"
              onClick={() => setPunchType('OUT')}
              className={`min-h-[44px] px-4 text-sm font-semibold ${punchType === 'OUT' ? 'bg-[#0F766E] text-white' : fullscreen ? 'bg-slate-900 text-slate-300' : 'bg-white text-slate-600'}`}
            >
              {ar ? 'خروج' : 'OUT'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
              online ? 'bg-emerald-500/15 text-emerald-600' : 'bg-amber-500/15 text-amber-600'
            }`}
          >
            {online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {online ? (ar ? 'متصل' : 'Online') : ar ? 'غير متصل' : 'Offline'}
          </span>

          <button
            type="button"
            disabled={syncing || queueCount === 0 || !online}
            onClick={handleSync}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-medium border ${
              fullscreen ? 'border-slate-700 text-slate-200' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            } disabled:opacity-50`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {ar ? `مزامنة (${queueCount})` : `Queue (${queueCount})`}
          </button>

          <button
            type="button"
            onClick={() => setCameraOpen((v) => !v)}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-lg border text-xs font-medium ${
              fullscreen ? 'border-slate-700 text-slate-200 hover:bg-slate-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {cameraOpen ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{cameraOpen ? (ar ? 'إخفاء الكاميرا' : 'Hide Camera') : (ar ? 'إظهار الكاميرا' : 'Show Camera')}</span>
          </button>

          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            className={`min-h-[40px] px-3 rounded-lg border text-xs ${
              fullscreen ? 'border-slate-700 text-slate-200' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 flex-1">
        <div className="lg:col-span-2 relative rounded-2xl overflow-hidden bg-slate-900 min-h-[380px] flex items-center justify-center">
          <video ref={videoRef} autoPlay playsInline muted className={`w-full h-full object-cover scale-x-[-1] ${cameraOpen && camReady ? 'block' : 'hidden'}`} />
          {!cameraOpen && (
            <div className="flex flex-col items-center justify-center gap-2 text-slate-400 p-6 text-center">
              <EyeOff className="w-8 h-8" />
              <span className="text-sm">{ar ? 'تم إخفاء الكاميرا' : 'Camera is hidden'}</span>
            </div>
          )}
          {cameraOpen && camError && <div className="absolute inset-0 flex items-center justify-center text-red-200 p-6 text-center">{camError}</div>}

          {matched && (
            <div className="absolute inset-0 bg-emerald-950/90 flex flex-col items-center justify-center text-white p-6 text-center">
              {matched.profile.refPhotoUrl ? (
                <img src={matched.profile.refPhotoUrl} alt="" className="w-32 h-32 rounded-full object-cover border-4 border-emerald-400 mb-4" />
              ) : (
                <CheckCircle2 className="w-20 h-20 text-emerald-400 mb-4" />
              )}
              <div className="text-3xl font-bold">{ar ? matched.profile.empNameAr || matched.profile.empNameEn : matched.profile.empNameEn || matched.profile.empId}</div>
              <div className="text-lg text-emerald-300 mt-1">{matched.profile.empNo || ''} — {punchType}</div>
              <button
                type="button"
                onClick={() => setMatched(null)}
                className="mt-5 min-h-[48px] px-6 rounded-xl bg-white/15 border border-white/30 text-white font-semibold"
              >
                {ar ? 'ليس أنا' : 'Not Me'}
              </button>
            </div>
          )}
        </div>

        <div className={`rounded-2xl border p-5 flex flex-col justify-between space-y-4 ${fullscreen ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="space-y-3">
            <div className="text-sm font-semibold">{ar ? 'قوالب الموقع المحفوظة' : 'Cached Site Profiles'}: {profiles.length}</div>
            <button
              type="button"
              disabled={scanning || !camReady || !modelsReady}
              onClick={handleScanOnce}
              className="w-full min-h-[64px] rounded-xl bg-[#0F766E] text-white text-lg font-bold hover:bg-[#115E59] disabled:opacity-50"
            >
              {scanning ? (ar ? 'جاري المطابقة...' : 'Matching...') : ar ? 'امسح الوجه الآن' : 'Scan Face Now'}
            </button>
            <button
              type="button"
              onClick={() => setManualOpen((v) => !v)}
              className={`w-full min-h-[48px] rounded-xl border text-sm font-medium ${fullscreen ? 'border-slate-700 text-slate-200' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}
            >
              {ar ? 'تسجيل يدوي (اسم العامل / المشروع)' : 'Manual Punch (Worker / Project)'}
            </button>
          </div>

          {manualOpen && (
            <div className="space-y-2.5 pt-3 border-t border-slate-200/30">
              <div>
                <label className={`block text-xs font-medium mb-1 ${fullscreen ? 'text-slate-300' : 'text-slate-600'}`}>
                  {ar ? 'اسم العامل' : 'Worker Name'}
                </label>
                <input
                  type="text"
                  value={manualWorkerName}
                  onChange={(e) => setManualWorkerName(e.target.value)}
                  placeholder={ar ? 'أدخل اسم العامل' : 'Enter worker name'}
                  className={`w-full min-h-[48px] rounded-lg border px-3 text-sm ${fullscreen ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-200'}`}
                />
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${fullscreen ? 'text-slate-300' : 'text-slate-600'}`}>
                  {ar ? 'الرقم القومي (اختياري)' : 'National ID (optional)'}
                </label>
                <input
                  type="text"
                  value={manualNationalId}
                  onChange={(e) => setManualNationalId(e.target.value)}
                  placeholder={ar ? 'أدخل الرقم القومي' : 'Enter national ID'}
                  className={`w-full min-h-[48px] rounded-lg border px-3 text-sm ${fullscreen ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-200'}`}
                />
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${fullscreen ? 'text-slate-300' : 'text-slate-600'}`}>
                  {ar ? 'اسم المشروع' : 'Project Name'}
                </label>
                <input
                  type="text"
                  list="kiosk-project-names"
                  value={manualProjectName}
                  onChange={(e) => setManualProjectName(e.target.value)}
                  placeholder={ar ? 'اكتب أو اختر اسم المشروع' : 'Type or select project name'}
                  className={`w-full min-h-[48px] rounded-lg border px-3 text-sm ${fullscreen ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-200'}`}
                />
                <datalist id="kiosk-project-names">
                  {kioskProjects
                    .filter((p) => p.status !== 'SUSPENDED')
                    .map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                </datalist>
              </div>
              <button
                type="button"
                onClick={handleManualSubmit}
                className="w-full min-h-[48px] rounded-lg bg-[#0F766E] text-white font-semibold"
              >
                {ar ? 'تسجيل يدوي' : 'Record Manual Punch'}
              </button>
            </div>
          )}
        </div>
      </div>

      {!fullscreen && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Face Enrollment Section */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {ar ? 'تسجيل الوجه' : 'Face Enrollment'}
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {enrolledProfiles.length}
              </span>
            </div>
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              {enrolledProfiles.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  {ar ? 'لا توجد وجوه مسجلة لهذا الموقع.' : 'No face enrollments for this site.'}
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase sticky top-0">
                    <tr>
                      <th className="px-4 py-2.5 text-start">{ar ? 'الاسم' : 'Name'}</th>
                      <th className="px-4 py-2.5 text-start">{ar ? 'وقت التسجيل' : 'Enrollment Time'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {enrolledProfiles.map((p) => (
                      <tr key={p.empId}>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{p.name}</td>
                        <td className="px-4 py-2.5 text-slate-600 tabular-nums whitespace-nowrap">
                          {p.enrolledAt ? new Date(p.enrolledAt).toLocaleString(ar ? 'ar-EG' : 'en-GB') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Kiosk Register Section */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {ar ? 'سجل الجهاز' : 'Kiosk Register'}
              </h3>
              <div className="flex items-center gap-2">
                <input
                  type="month"
                  value={registerMonth}
                  onChange={(e) => setRegisterMonth(e.target.value)}
                  className="px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white"
                />
                <button
                  type="button"
                  onClick={() => void loadRegister()}
                  disabled={registerLoading || !online}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${registerLoading ? 'animate-spin' : ''}`} />
                  {ar ? 'تحديث' : 'Refresh'}
                </button>
              </div>
            </div>
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              {(() => {
                const filtered = registerDays
                  .filter((d) => !registerMonth || d.date.startsWith(registerMonth))
                  .sort((a, b) => b.date.localeCompare(a.date) || (a.empNameEn || a.empId).localeCompare(b.empNameEn || b.empId));
                if (registerLoading && filtered.length === 0) {
                  return (
                    <div className="p-6 text-center text-xs text-slate-500">
                      {ar ? 'جاري التحميل...' : 'Loading...'}
                    </div>
                  );
                }
                if (filtered.length === 0) {
                  return (
                    <div className="p-6 text-center text-xs text-slate-500">
                      {ar ? 'لا توجد سجلات حضور لهذا الشهر.' : 'No kiosk register records for this month.'}
                    </div>
                  );
                }
                const fmtTime = (iso?: string) => {
                  if (!iso) return '—';
                  const d = new Date(iso);
                  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString(ar ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
                };
                return (
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase sticky top-0">
                      <tr>
                        <th className="px-3 py-2.5 text-start">{ar ? 'الاسم' : 'Name'}</th>
                        <th className="px-3 py-2.5 text-start">{ar ? 'الشهر' : 'Month'}</th>
                        <th className="px-3 py-2.5 text-start">{ar ? 'التاريخ' : 'Date'}</th>
                        <th className="px-3 py-2.5 text-start">{ar ? 'دخول' : 'Check-In'}</th>
                        <th className="px-3 py-2.5 text-start">{ar ? 'خروج' : 'Check-Out'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filtered.map((d) => {
                        const emp = employees.find((e) => e.id === d.empId);
                        const name = ar ? (d.empNameAr || emp?.nameAr || d.empNameEn || emp?.nameEn || d.empId) : (d.empNameEn || emp?.nameEn || d.empId);
                        return (
                          <tr key={d.id}>
                            <td className="px-3 py-2.5 font-medium text-slate-900 whitespace-nowrap">{name}</td>
                            <td className="px-3 py-2.5 text-slate-600 tabular-nums whitespace-nowrap">{d.date.slice(0, 7)}</td>
                            <td className="px-3 py-2.5 text-slate-600 tabular-nums whitespace-nowrap">{d.date}</td>
                            <td className="px-3 py-2.5 text-emerald-700 font-medium tabular-nums whitespace-nowrap">{fmtTime(d.firstIn)}</td>
                            <td className="px-3 py-2.5 text-slate-700 tabular-nums whitespace-nowrap">{fmtTime(d.lastOut)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {!fullscreen && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Project List Management Section */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {ar ? 'قائمة المشاريع' : 'Project List'}
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">{kioskProjects.length}</span>
            </div>
            <form onSubmit={addProject} className="p-3 border-b border-slate-100 flex items-center gap-2">
              <input
                type="text"
                required
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder={ar ? 'اسم المشروع الجديد' : 'New project name'}
                className="flex-1 min-h-[36px] px-3 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 min-h-[36px] px-3 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#115E59]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{ar ? 'إضافة' : 'Add'}</span>
              </button>
            </form>
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              {kioskProjects.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  {ar ? 'لا توجد مشاريع مضافة بعد.' : 'No projects added yet.'}
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-start">{ar ? 'المشروع' : 'Project'}</th>
                      <th className="px-3 py-2 text-start">{ar ? 'الحالة' : 'Status'}</th>
                      <th className="px-3 py-2 text-end">{ar ? 'إجراءات' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {kioskProjects.map((p) => {
                      const isSusp = p.status === 'SUSPENDED';
                      const isEditing = editProjectId === p.id;
                      return (
                        <tr key={p.id} className={isSusp ? 'opacity-70 bg-slate-50/50' : ''}>
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editProjectName}
                                onChange={(e) => setEditProjectName(e.target.value)}
                                className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                              />
                            ) : (
                              p.name
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium ${isSusp ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-teal-50 text-[#0F766E]'}`}>
                              {isSusp ? (ar ? 'موقوف' : 'Suspended') : (ar ? 'نشط' : 'Active')}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-end">
                            <div className="inline-flex items-center gap-1">
                              {isEditing ? (
                                <>
                                  <button type="button" onClick={() => saveEditProject(p.id)} className="px-2 py-1 text-[10px] font-medium bg-[#0F766E] text-white rounded">
                                    {ar ? 'حفظ' : 'Save'}
                                  </button>
                                  <button type="button" onClick={() => setEditProjectId(null)} className="p-1 text-slate-500 hover:bg-slate-100 rounded">
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    title={ar ? 'تعديل' : 'Edit'}
                                    onClick={() => { setEditProjectId(p.id); setEditProjectName(p.name); }}
                                    className="p-1.5 text-slate-500 hover:text-[#0F766E] hover:bg-teal-50 rounded"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title={isSusp ? (ar ? 'تفعيل' : 'Activate') : (ar ? 'إيقاف' : 'Suspend')}
                                    onClick={() => toggleProjectStatus(p)}
                                    className={`p-1.5 rounded ${isSusp ? 'text-emerald-600 hover:bg-emerald-50' : 'text-amber-600 hover:bg-amber-50'}`}
                                  >
                                    {isSusp ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                                  </button>
                                  {confirmDelProjectId === p.id ? (
                                    <span className="inline-flex items-center gap-1">
                                      <button type="button" onClick={() => deleteProject(p.id)} className="px-1.5 py-0.5 text-[10px] bg-[#DC2626] text-white rounded">
                                        {ar ? 'تأكيد' : 'Confirm'}
                                      </button>
                                      <button type="button" onClick={() => setConfirmDelProjectId(null)} className="px-1.5 py-0.5 text-[10px] border border-slate-200 rounded">
                                        {ar ? 'لا' : 'No'}
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      title={ar ? 'حذف' : 'Delete'}
                                      onClick={() => setConfirmDelProjectId(p.id)}
                                      className="p-1.5 text-slate-500 hover:text-[#DC2626] hover:bg-red-50 rounded"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Kiosk Employee List Management Section */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {ar ? 'قائمة عمال الجهاز' : 'Kiosk Employee List'}
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">{kioskWorkers.length}</span>
            </div>
            <form onSubmit={addWorker} className="p-3 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={newWorker.name}
                onChange={(e) => setNewWorker({ ...newWorker, name: e.target.value })}
                placeholder={ar ? 'اسم العامل' : 'Worker name'}
                className="min-h-[36px] px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <input
                type="text"
                value={newWorker.nationalId}
                onChange={(e) => setNewWorker({ ...newWorker, nationalId: e.target.value })}
                placeholder={ar ? 'الرقم القومي (اختياري)' : 'National ID (opt.)'}
                className="min-h-[36px] px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <div className="flex gap-1.5">
                <input
                  type="text"
                  list="kiosk-project-names"
                  value={newWorker.projectName}
                  onChange={(e) => setNewWorker({ ...newWorker, projectName: e.target.value })}
                  placeholder={ar ? 'المشروع' : 'Project'}
                  className="flex-1 min-w-0 min-h-[36px] px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center min-h-[36px] px-3 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#115E59]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              {kioskWorkers.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  {ar ? 'لا يوجد عمال مضافون بعد.' : 'No kiosk workers added yet.'}
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-start">{ar ? 'الاسم' : 'Name'}</th>
                      <th className="px-3 py-2 text-start">{ar ? 'الرقم القومي' : 'National ID'}</th>
                      <th className="px-3 py-2 text-start">{ar ? 'المشروع' : 'Project'}</th>
                      <th className="px-3 py-2 text-start">{ar ? 'الحالة' : 'Status'}</th>
                      <th className="px-3 py-2 text-end">{ar ? 'إجراءات' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {kioskWorkers.map((w) => {
                      const isSusp = w.status === 'SUSPENDED';
                      const isEditing = editWorkerId === w.id;
                      return (
                        <tr key={w.id} className={isSusp ? 'opacity-70 bg-slate-50/50' : ''}>
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editWorkerForm.name}
                                onChange={(e) => setEditWorkerForm({ ...editWorkerForm, name: e.target.value })}
                                className="w-full px-1.5 py-1 text-xs border border-slate-300 rounded"
                              />
                            ) : (
                              w.name
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-600 tabular-nums">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editWorkerForm.nationalId}
                                onChange={(e) => setEditWorkerForm({ ...editWorkerForm, nationalId: e.target.value })}
                                className="w-full px-1.5 py-1 text-xs border border-slate-300 rounded"
                              />
                            ) : (
                              w.nationalId || '—'
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {isEditing ? (
                              <input
                                type="text"
                                list="kiosk-project-names"
                                value={editWorkerForm.projectName}
                                onChange={(e) => setEditWorkerForm({ ...editWorkerForm, projectName: e.target.value })}
                                className="w-full px-1.5 py-1 text-xs border border-slate-300 rounded"
                              />
                            ) : (
                              w.projectName || '—'
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium ${isSusp ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-teal-50 text-[#0F766E]'}`}>
                              {isSusp ? (ar ? 'موقوف' : 'Suspended') : (ar ? 'نشط' : 'Active')}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-end">
                            <div className="inline-flex items-center gap-1">
                              {isEditing ? (
                                <>
                                  <button type="button" onClick={() => saveEditWorker(w.id)} className="px-2 py-1 text-[10px] font-medium bg-[#0F766E] text-white rounded">
                                    {ar ? 'حفظ' : 'Save'}
                                  </button>
                                  <button type="button" onClick={() => setEditWorkerId(null)} className="p-1 text-slate-500 hover:bg-slate-100 rounded">
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    title={ar ? 'تعديل' : 'Edit'}
                                    onClick={() => {
                                      setEditWorkerId(w.id);
                                      setEditWorkerForm({
                                        name: w.name,
                                        nationalId: w.nationalId || '',
                                        projectName: w.projectName || '',
                                      });
                                    }}
                                    className="p-1.5 text-slate-500 hover:text-[#0F766E] hover:bg-teal-50 rounded"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title={isSusp ? (ar ? 'تفعيل' : 'Activate') : (ar ? 'إيقاف' : 'Suspend')}
                                    onClick={() => toggleWorkerStatus(w)}
                                    className={`p-1.5 rounded ${isSusp ? 'text-emerald-600 hover:bg-emerald-50' : 'text-amber-600 hover:bg-amber-50'}`}
                                  >
                                    {isSusp ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                                  </button>
                                  {confirmDelWorkerId === w.id ? (
                                    <span className="inline-flex items-center gap-1">
                                      <button type="button" onClick={() => deleteWorker(w.id)} className="px-1.5 py-0.5 text-[10px] bg-[#DC2626] text-white rounded">
                                        {ar ? 'تأكيد' : 'Confirm'}
                                      </button>
                                      <button type="button" onClick={() => setConfirmDelWorkerId(null)} className="px-1.5 py-0.5 text-[10px] border border-slate-200 rounded">
                                        {ar ? 'لا' : 'No'}
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      title={ar ? 'حذف' : 'Delete'}
                                      onClick={() => setConfirmDelWorkerId(w.id)}
                                      className="p-1.5 text-slate-500 hover:text-[#DC2626] hover:bg-red-50 rounded"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
