// Client-side face recognition (@vladmandic/face-api) and IndexedDB offline kiosk storage

export interface CachedFaceProfile {
  empId: string;
  empNo?: string;
  empNameEn?: string;
  empNameAr?: string;
  siteId?: string;
  descriptors: number[][];
  refPhotoUrl?: string;
}

export interface OfflinePunchItem {
  offlineId: string;
  empId: string;
  empNameEn?: string;
  empNameAr?: string;
  siteId: string;
  type: 'IN' | 'OUT';
  deviceId: string;
  clientTime: string;
  descriptor: number[];
  faceScore?: number;
  selfieUrl?: string;
}

const MODEL_CDN = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model/';

let faceApiModulePromise: Promise<typeof import('@vladmandic/face-api')> | null = null;
let modelsLoadedPromise: Promise<typeof import('@vladmandic/face-api')> | null = null;

export async function loadFaceApi() {
  if (modelsLoadedPromise) return modelsLoadedPromise;
  modelsLoadedPromise = (async () => {
    if (!faceApiModulePromise) {
      faceApiModulePromise = import('@vladmandic/face-api');
    }
    const faceapi = await faceApiModulePromise;
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_CDN),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_CDN),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_CDN),
    ]);
    return faceapi;
  })().catch((err) => {
    modelsLoadedPromise = null;
    throw err;
  });
  return modelsLoadedPromise;
}

export interface FaceDetectionResult {
  descriptor: number[];
  score: number;
  box: { x: number; y: number; width: number; height: number };
  ear: number; // Eye Aspect Ratio for blink detection
  yaw: number; // Nose horizontal offset ratio for head-turn detection
  multipleFaces: boolean;
}

function pointDist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function calcEar(eye: Array<{ x: number; y: number }>): number {
  if (eye.length < 6) return 0.3;
  const v1 = pointDist(eye[1], eye[5]);
  const v2 = pointDist(eye[2], eye[4]);
  const h = pointDist(eye[0], eye[3]);
  if (!h) return 0.3;
  return (v1 + v2) / (2 * h);
}

function calcYaw(landmarks: {
  getLeftEye: () => Array<{ x: number; y: number }>;
  getRightEye: () => Array<{ x: number; y: number }>;
  getNose: () => Array<{ x: number; y: number }>;
}): number {
  const leftEye = landmarks.getLeftEye();
  const rightEye = landmarks.getRightEye();
  const nose = landmarks.getNose();
  if (!leftEye.length || !rightEye.length || !nose.length) return 0;
  const leftX = leftEye[0].x;
  const rightX = rightEye[3]?.x ?? rightEye[rightEye.length - 1].x;
  const centerX = (leftX + rightX) / 2;
  const eyeSpan = Math.max(1, Math.abs(rightX - leftX));
  const noseTip = nose[3] ?? nose[0];
  return (noseTip.x - centerX) / eyeSpan;
}

export async function detectFaceFromVideo(
  video: HTMLVideoElement
): Promise<FaceDetectionResult | null> {
  const faceapi = await loadFaceApi();
  const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 });
  const all = await faceapi
    .detectAllFaces(video, options)
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (!all.length) return null;
  const primary = all[0];
  const leftEar = calcEar(primary.landmarks.getLeftEye());
  const rightEar = calcEar(primary.landmarks.getRightEye());
  const ear = (leftEar + rightEar) / 2;
  const yaw = calcYaw(primary.landmarks);

  return {
    descriptor: Array.from(primary.descriptor),
    score: primary.detection.score,
    box: {
      x: primary.detection.box.x,
      y: primary.detection.box.y,
      width: primary.detection.box.width,
      height: primary.detection.box.height,
    },
    ear,
    yaw,
    multipleFaces: all.length > 1,
  };
}

export function euclideanDistance(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 999;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export function matchDescriptor1toN(
  descriptor: number[],
  profiles: CachedFaceProfile[],
  threshold = 0.52
): { profile: CachedFaceProfile | null; distance: number; ambiguous: boolean } {
  let best: CachedFaceProfile | null = null;
  let bestDist = Infinity;
  let secondDist = Infinity;

  for (const p of profiles) {
    if (!p.descriptors?.length) continue;
    let pMin = Infinity;
    for (const d of p.descriptors) {
      const dist = euclideanDistance(descriptor, d);
      if (dist < pMin) pMin = dist;
    }
    if (pMin < bestDist) {
      secondDist = bestDist;
      bestDist = pMin;
      best = p;
    } else if (pMin < secondDist) {
      secondDist = pMin;
    }
  }

  if (!best || bestDist > threshold) {
    return { profile: null, distance: bestDist, ambiguous: false };
  }
  const ambiguous = secondDist < threshold + 0.08 && Math.abs(secondDist - bestDist) < 0.05;
  return { profile: best, distance: Number(bestDist.toFixed(4)), ambiguous };
}

export function captureVideoThumbnail(video: HTMLVideoElement, maxWidth = 240, quality = 0.65): string {
  const w = video.videoWidth || 320;
  const h = video.videoHeight || 240;
  const scale = Math.min(1, maxWidth / w);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

export function getOrCreateDeviceId(prefix = 'dev'): string {
  const key = `hrmain_att_device_${prefix}`;
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const generated = `${prefix}_${crypto.randomUUID ? crypto.randomUUID().slice(0, 12) : Date.now().toString(36)}`;
    localStorage.setItem(key, generated);
    return generated;
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

export function getCurrentPositionAsync(timeoutMs = 8000): Promise<{ lat: number; lng: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation not supported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 999),
        }),
      (err) => reject(new Error(err.message || 'Location access denied')),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 10000 }
    );
  });
}

// --- IndexedDB Offline Cache & Queue for Kiosk ---
const DB_NAME = 'hrmain_attendance_kiosk_v1';
const STORE_PROFILES = 'profiles';
const STORE_QUEUE = 'punchQueue';

function openKioskDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROFILES)) {
        db.createObjectStore(STORE_PROFILES, { keyPath: 'empId' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'offlineId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCachedDescriptors(profiles: CachedFaceProfile[]): Promise<void> {
  const db = await openKioskDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROFILES, 'readwrite');
    const store = tx.objectStore(STORE_PROFILES);
    store.clear();
    for (const p of profiles) {
      store.put(p);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadCachedDescriptors(): Promise<CachedFaceProfile[]> {
  try {
    const db = await openKioskDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PROFILES, 'readonly');
      const req = tx.objectStore(STORE_PROFILES).getAll();
      req.onsuccess = () => resolve((req.result || []) as CachedFaceProfile[]);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function enqueueOfflinePunch(item: OfflinePunchItem): Promise<void> {
  const db = await openKioskDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflinePunches(): Promise<OfflinePunchItem[]> {
  try {
    const db = await openKioskDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => resolve((req.result || []) as OfflinePunchItem[]);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function clearOfflinePunches(ids?: string[]): Promise<void> {
  const db = await openKioskDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_QUEUE);
    if (!ids) {
      store.clear();
    } else {
      for (const id of ids) store.delete(id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// --- Camera Device Preferences & Robust Fallback Opener ---
export interface CameraPreference {
  deviceId: string;
  facingMode: 'user' | 'environment';
  resolution: 'default' | '480p' | '720p';
}

const CAMERA_PREF_KEY = 'hrmain_att_camera_pref_v1';

export function getCameraPreference(): CameraPreference {
  try {
    const raw = localStorage.getItem(CAMERA_PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CameraPreference>;
      return {
        deviceId: typeof parsed.deviceId === 'string' ? parsed.deviceId : '',
        facingMode: parsed.facingMode === 'environment' ? 'environment' : 'user',
        resolution: parsed.resolution === '480p' || parsed.resolution === '720p' ? parsed.resolution : 'default',
      };
    }
  } catch {
    // ignore storage errors
  }
  return { deviceId: '', facingMode: 'user', resolution: 'default' };
}

export function saveCameraPreference(pref: CameraPreference): void {
  try {
    localStorage.setItem(CAMERA_PREF_KEY, JSON.stringify(pref));
  } catch {
    // ignore storage errors
  }
}

export async function listVideoDevices(): Promise<Array<{ deviceId: string; label: string }>> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === 'videoinput')
    .map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label || `Camera ${idx + 1}`,
    }));
}

export async function openCameraStream(
  overridePref?: Partial<CameraPreference>
): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera API is not supported in this browser.');
  }

  const saved = getCameraPreference();
  const pref: CameraPreference = {
    deviceId: overridePref?.deviceId ?? saved.deviceId,
    facingMode: overridePref?.facingMode ?? saved.facingMode,
    resolution: overridePref?.resolution ?? saved.resolution,
  };

  const resConstraints: MediaTrackConstraints =
    pref.resolution === '720p'
      ? { width: { ideal: 1280 }, height: { ideal: 720 } }
      : pref.resolution === '480p'
        ? { width: { ideal: 640 }, height: { ideal: 480 } }
        : {};

  const attempts: MediaStreamConstraints[] = [];

  if (pref.deviceId) {
    attempts.push({ video: { deviceId: { exact: pref.deviceId }, ...resConstraints }, audio: false });
    attempts.push({ video: { deviceId: { exact: pref.deviceId } }, audio: false });
  }
  attempts.push({ video: { facingMode: pref.facingMode, ...resConstraints }, audio: false });
  attempts.push({ video: { facingMode: pref.facingMode }, audio: false });
  attempts.push({ video: true, audio: false });

  let lastError: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Could not start video source.');
}

