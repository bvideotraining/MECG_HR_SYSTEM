import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '../../firebase.ts';
import type { Lang } from '../../i18n.ts';
import type { OnboardingCaseStatus, OnboardingDocStatus, OnboardingAssetStatus } from '../../types.ts';

export const STAGE_LABELS: Record<OnboardingCaseStatus, { en: string; ar: string; cls: string }> = {
  PRE_BOARDING: { en: 'Pre-boarding', ar: 'ما قبل المباشرة', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  DOCS_PENDING: { en: 'Docs Pending', ar: 'بانتظار المستندات', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  ORIENTATION: { en: 'Orientation', ar: 'التعريف والتهيئة', cls: 'bg-teal-50 text-[#115E59] border-teal-200' },
  PROBATION: { en: 'Probation', ar: 'فترة التجربة', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  COMPLETED: { en: 'Completed', ar: 'مكتمل', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  ON_HOLD: { en: 'On Hold', ar: 'معلق', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  CANCELLED: { en: 'Cancelled', ar: 'ملغي', cls: 'bg-red-50 text-[#DC2626] border-red-200' },
};

export const DOC_STATUS_LABELS: Record<OnboardingDocStatus, { en: string; ar: string; cls: string }> = {
  MISSING: { en: 'Missing', ar: 'مفقود', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  UPLOADED: { en: 'Waiting Review', ar: 'بانتظار المراجعة', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  VERIFIED: { en: 'Verified', ar: 'معتمد', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  REJECTED: { en: 'Rejected', ar: 'مرفوض', cls: 'bg-red-50 text-[#DC2626] border-red-200' },
  EXPIRED: { en: 'Expired', ar: 'منتهي', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const ASSET_STATUS_LABELS: Record<OnboardingAssetStatus, { en: string; ar: string; cls: string }> = {
  REQUESTED: { en: 'Requested', ar: 'مطلوب', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  READY: { en: 'Ready', ar: 'جاهز', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  HANDED_OVER: { en: 'Handed Over', ar: 'تم التسليم', cls: 'bg-teal-50 text-[#115E59] border-teal-200' },
  RETURNED: { en: 'Returned', ar: 'مرتجع', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
};

export const NEXT_STAGE_MAP: Partial<Record<OnboardingCaseStatus, OnboardingCaseStatus>> = {
  PRE_BOARDING: 'DOCS_PENDING',
  DOCS_PENDING: 'ORIENTATION',
  ORIENTATION: 'PROBATION',
  PROBATION: 'COMPLETED',
  ON_HOLD: 'DOCS_PENDING',
};

export function labelOf(lang: Lang, obj?: { en: string; ar: string } | null): string {
  if (!obj) return '';
  return lang === 'ar' ? obj.ar : obj.en;
}

export function isExpiringSoon(dateStr?: string, days = 30): boolean {
  if (!dateStr) return false;
  const target = new Date(`${dateStr}T00:00:00Z`).getTime();
  if (Number.isNaN(target)) return false;
  const diffDays = (target - Date.now()) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= days;
}

export async function compressImageFile(file: File, maxDimension = 1280, quality = 0.72): Promise<Blob> {
  if (!file.type.startsWith('image/')) {
    return file;
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else resolve(file);
          },
          'image/jpeg',
          quality
        );
      };
      img.onerror = () => resolve(file);
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode file.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Compresses image files in the browser (max 5 MB) and uploads to Firebase Storage
 * under onboarding/{caseId}/. Falls back cleanly to a compact data URL if Storage
 * is not enabled on the project so uploads continue to work reliably.
 */
export async function uploadOnboardingFile(
  caseId: string,
  file: File
): Promise<{ fileUrl: string; fileName: string }> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('File exceeds the 5 MB limit.');
  }
  const processed = await compressImageFile(file);
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);

  try {
    const path = `onboarding/${caseId}/${Date.now()}_${safeName}`;
    const sRef = storageRef(storage, path);
    await uploadBytes(sRef, processed, { contentType: processed.type || file.type });
    const url = await getDownloadURL(sRef);
    return { fileUrl: url, fileName: file.name };
  } catch {
    // Graceful fallback when Firebase Storage bucket isn't provisioned yet
    const smallBlob = file.type.startsWith('image/')
      ? await compressImageFile(file, 960, 0.58)
      : processed;
    if (smallBlob.size > 550 * 1024) {
      throw new Error('Please upload a smaller file or image (Firebase Storage is not configured yet).');
    }
    const dataUrl = await blobToDataUrl(smallBlob);
    return { fileUrl: dataUrl, fileName: file.name };
  }
}
