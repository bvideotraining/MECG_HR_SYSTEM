import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import QRCode from 'qrcode';
import { Camera, Eraser, ImagePlus, Keyboard, RefreshCw, X } from 'lucide-react';
import type { Lang } from '../../i18n.ts';

export async function compressPhotoToDataUrl(file: File, maxWidth = 800, quality = 0.7): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(String(reader.result));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function QrImage({ value, size = 84 }: { value: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value || 'ASSET', { width: size * 2, margin: 1 })
      .then((url) => { if (active) setSrc(url); })
      .catch(() => {});
    return () => { active = false; };
  }, [value, size]);
  if (!src) return <div style={{ width: size, height: size }} className="bg-slate-100 rounded animate-pulse" />;
  return <img src={src} alt={value} width={size} height={size} className="rounded border border-[#E2E8F0] bg-white" />;
}

export function SignaturePad({
  lang,
  value,
  onChange,
}: {
  lang: Lang;
  value: string;
  onChange: (dataUrl: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (e.currentTarget.width / rect.width),
      y: (e.clientY - rect.top) * (e.currentTarget.height / rect.height),
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawing.current = true;
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleUp = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (canvasRef.current) {
      onChange(canvasRef.current.toDataURL('image/png'));
    }
  };

  const clear = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx?.clearRect(0, 0, c.width, c.height);
    onChange('');
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#0F172A]">
          {lang === 'ar' ? 'توقيع المستلم (بالإصبع أو الفأرة)' : 'Recipient Signature (touch or mouse)'}
        </span>
        <button
          type="button"
          onClick={clear}
          className="inline-flex items-center gap-1 text-xs text-[#64748B] hover:text-[#DC2626] min-h-[36px] px-2"
        >
          <Eraser className="w-3.5 h-3.5" />
          {lang === 'ar' ? 'مسح' : 'Clear'}
        </button>
      </div>
      <canvas
        ref={canvasRef}
        width={520}
        height={160}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerLeave={handleUp}
        className="w-full h-36 bg-white border-2 border-dashed border-[#CBD5E1] rounded-xl touch-none cursor-crosshair"
      />
      {value && (
        <div className="text-[11px] text-[#0F766E] font-medium">
          {lang === 'ar' ? 'تم التقاط التوقيع' : 'Signature captured'}
        </div>
      )}
    </div>
  );
}

export function QrScannerModal({
  lang,
  title,
  onScan,
  onClose,
}: {
  lang: Lang;
  title?: string;
  onScan: (value: string) => void;
  onClose: () => void;
}) {
  const [manual, setManual] = useState('');
  const [camError, setCamError] = useState('');
  const [mode, setMode] = useState<'CAMERA' | 'MANUAL'>('CAMERA');
  const [attempt, setAttempt] = useState(0);
  const scannerId = useRef(`qr-reader-${Math.random().toString(36).slice(2, 8)}`);

  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (mode !== 'CAMERA') return;
    let instance: Html5Qrcode | null = null;
    let stopped = false;

    const safeStop = (sc: Html5Qrcode | null) => {
      if (!sc) return;
      try {
        if (sc.isScanning) {
          sc.stop()
            .then(() => {
              try { sc.clear(); } catch { /* ignore */ }
            })
            .catch(() => { /* ignore */ });
        } else {
          try { sc.clear(); } catch { /* ignore */ }
        }
      } catch {
        // html5-qrcode throws synchronously if scanner is not running or paused
      }
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!stopped) {
          setCamError(
            lang === 'ar'
              ? 'هذا المتصفح لا يدعم الوصول المباشر للكاميرا. استخدم المسح من صورة أو الإدخال اليدوي.'
              : 'Live camera API is unavailable in this browser/frame. Use Scan from Photo or manual entry.'
          );
          setMode('MANUAL');
        }
        return;
      }

      const config = { fps: 10, qrbox: { width: 220, height: 220 } };
      const onSuccess = (decoded: string) => {
        if (!stopped) {
          stopped = true;
          safeStop(instance);
          onScanRef.current(decoded.trim());
        }
      };

      let preferredCameraId = '';
      let preferredFacing: 'environment' | 'user' = 'environment';
      try {
        const raw = localStorage.getItem('hrmain_global_device_prefs_v1');
        if (raw) {
          const prefs = JSON.parse(raw) as { defaultCameraId?: string; defaultCameraFacing?: 'environment' | 'user' };
          if (prefs.defaultCameraId) preferredCameraId = prefs.defaultCameraId;
          if (prefs.defaultCameraFacing === 'user' || prefs.defaultCameraFacing === 'environment') {
            preferredFacing = prefs.defaultCameraFacing;
          }
        }
      } catch {
        // ignore storage errors
      }

      const targets: Array<string | MediaTrackConstraints> = [];
      if (preferredCameraId) targets.push(preferredCameraId);
      targets.push({ facingMode: preferredFacing });
      targets.push({ facingMode: preferredFacing === 'environment' ? 'user' : 'environment' });

      try {
        const cams = await Html5Qrcode.getCameras();
        if (Array.isArray(cams) && cams.length > 0) {
          const back = cams.find((c) => /back|rear|environment/i.test(c.label));
          if (back?.id && !targets.includes(back.id)) {
            if (preferredCameraId) {
              targets.splice(1, 0, back.id);
            } else {
              targets.unshift(back.id);
            }
          }
          cams.forEach((c) => {
            if (c.id && !targets.includes(c.id)) targets.push(c.id);
          });
        }
      } catch {
        // Continue with facingMode fallbacks
      }

      let lastErr: unknown = null;
      for (const target of targets) {
        if (stopped) return;
        try {
          instance = new Html5Qrcode(scannerId.current);
          await instance.start(target, config, onSuccess, () => {});
          if (stopped) {
            safeStop(instance);
          } else {
            setCamError('');
          }
          return;
        } catch (err) {
          lastErr = err;
          safeStop(instance);
          instance = null;
        }
      }

      if (!stopped) {
        const msg = lastErr instanceof Error ? lastErr.message : String(lastErr || '');
        const denied = /notallowed|permission|denied/i.test(msg);
        setCamError(
          denied
            ? lang === 'ar'
              ? 'تم رفض إذن الكاميرا. اسمح بالكاميرا من إعدادات المتصفح ثم اضغط إعادة المحاولة، أو استخدم صورة / إدخال يدوي.'
              : 'Camera permission was denied. Allow camera access in your browser settings and tap Retry, or use Scan from Photo / manual entry.'
            : lang === 'ar'
              ? 'تعذر فتح الكاميرا على هذا الجهاز. جرّب المسح من صورة أو الإدخال اليدوي.'
              : 'No usable camera was found or it is busy in another app. Try Scan from Photo or manual entry.'
        );
        setMode('MANUAL');
      }
    };
    void start();

    return () => {
      stopped = true;
      safeStop(instance);
    };
  }, [mode, lang, attempt]);

  const handlePhotoScan = async (file: File) => {
    try {
      const tempId = `${scannerId.current}-file`;
      let el = document.getElementById(tempId);
      if (!el) {
        el = document.createElement('div');
        el.id = tempId;
        el.style.display = 'none';
        document.body.appendChild(el);
      }
      const fileScanner = new Html5Qrcode(tempId);
      const decoded = await fileScanner.scanFile(file, false);
      try { fileScanner.clear(); } catch { /* ignore */ }
      onScanRef.current(decoded.trim());
    } catch {
      setCamError(
        lang === 'ar'
          ? 'لم يتم العثور على رمز QR واضح في الصورة.'
          : 'No readable QR code found in that image.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-[#E2E8F0] w-full max-w-md p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#0F172A]">
            {title || (lang === 'ar' ? 'مسح رمز QR / الباركود' : 'Scan QR / Barcode')}
          </h3>
          <button type="button" onClick={onClose} className="p-2 text-[#64748B] hover:text-[#0F172A] min-h-[44px] min-w-[44px] flex items-center justify-center">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => { setCamError(''); setAttempt((a) => a + 1); setMode('CAMERA'); }}
            className={`flex-1 min-h-[44px] rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 border ${mode === 'CAMERA' ? 'bg-[#0F766E] text-white border-[#0F766E]' : 'bg-white text-[#0F172A] border-[#E2E8F0]'}`}
          >
            <Camera className="w-4 h-4" />
            {lang === 'ar' ? 'الكاميرا' : 'Camera'}
          </button>
          <label className="flex-1 min-h-[44px] rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 border border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-slate-50 cursor-pointer">
            <ImagePlus className="w-4 h-4 text-[#0F766E]" />
            <span>{lang === 'ar' ? 'من صورة' : 'Photo'}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) void handlePhotoScan(e.target.files[0]);
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => setMode('MANUAL')}
            className={`flex-1 min-h-[44px] rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 border ${mode === 'MANUAL' ? 'bg-[#0F766E] text-white border-[#0F766E]' : 'bg-white text-[#0F172A] border-[#E2E8F0]'}`}
          >
            <Keyboard className="w-4 h-4" />
            {lang === 'ar' ? 'يدوي' : 'Manual'}
          </button>
        </div>

        {camError && (
          <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
            <div>{camError}</div>
            <button
              type="button"
              onClick={() => { setCamError(''); setAttempt((a) => a + 1); setMode('CAMERA'); }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E] hover:underline"
            >
              <RefreshCw className="w-3 h-3" />
              {lang === 'ar' ? 'إعادة محاولة تشغيل الكاميرا' : 'Retry Camera'}
            </button>
          </div>
        )}

        {mode === 'CAMERA' && (
          <div id={scannerId.current} className="w-full rounded-xl overflow-hidden bg-slate-900 min-h-[240px]" />
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manual.trim()) onScan(manual.trim());
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder={lang === 'ar' ? 'AST-TOL-0001 أو الرقم التسلسلي' : 'AST-TOL-0001 or serial'}
            className="flex-1 min-h-[44px] px-3 text-sm border border-[#E2E8F0] rounded-xl"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 bg-[#0F766E] text-white text-sm font-medium rounded-xl hover:bg-[#0D9488]"
          >
            {lang === 'ar' ? 'تأكيد' : 'Go'}
          </button>
        </form>
      </div>
    </div>
  );
}

export async function printLabelSheet(
  items: Array<{ assetTag: string; name: string; serial?: string }>,
  companyName: string
) {
  const qrList = await Promise.all(
    items.map(async (it) => ({
      ...it,
      qr: await QRCode.toDataURL(it.assetTag || it.serial || 'ASSET', { width: 160, margin: 1 }),
    }))
  );
  const w = window.open('', '_blank');
  if (!w) return;
  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>Asset Labels</title>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap" rel="stylesheet"/>
  <style>
    body{font-family:'IBM Plex Sans Arabic',sans-serif;margin:16px;background:#fff;color:#0f172a}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
    .card{border:1.5px solid #0f172a;border-radius:8px;padding:10px;display:flex;gap:10px;align-items:center;break-inside:avoid}
    img{width:72px;height:72px;flex-shrink:0}
    .tag{font-size:14px;font-weight:700;letter-spacing:.3px}
    .name{font-size:11px;margin-top:2px}
    .sub{font-size:10px;color:#475569}
    @media print{.no-print{display:none}}
  </style></head><body>
  <button class="no-print" onclick="window.print()" style="margin-bottom:12px;padding:8px 16px;cursor:pointer">Print Labels</button>
  <div class="grid">
    ${qrList
      .map(
        (it) => `<div class="card"><img src="${it.qr}" /><div><div class="sub">${companyName}</div><div class="tag">${it.assetTag}</div><div class="name">${it.name}</div><div class="sub">${it.serial || ''}</div></div></div>`
      )
      .join('')}
  </div></body></html>`;
  w.document.open();
  w.document.write(html);
  w.document.close();
}

export async function printCustodyReceipt(
  custody: Record<string, any>,
  companyName: string,
  lang: Lang
) {
  const isAr = lang === 'ar';
  const qr = await QRCode.toDataURL(custody.assetTag || custody.itemId || 'CUSTODY', { width: 160, margin: 1 });
  const w = window.open('', '_blank');
  if (!w) return;
  const html = `<!doctype html><html lang="${lang}" dir="${isAr ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"/>
  <title>${isAr ? 'إيصال استلام عهدة' : 'Custody Receipt'}</title>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap" rel="stylesheet"/>
  <style>
    body{font-family:'IBM Plex Sans Arabic',sans-serif;max-width:740px;margin:24px auto;padding:24px;color:#0f172a;background:#fff}
    .head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f766e;padding-bottom:12px;margin-bottom:20px}
    .title{font-size:20px;font-weight:700;color:#0f766e}
    table{width:100%;border-collapse:collapse;margin:16px 0}
    th,td{border:1px solid #cbd5e1;padding:10px;text-align:${isAr ? 'right' : 'left'};font-size:13px}
    th{background:#f1f5f9;width:32%}
    .sig{margin-top:32px;display:flex;justify-content:space-between;gap:24px}
    .sig-box{flex:1;border-top:1px solid #0f172a;padding-top:8px;font-size:12px;text-align:center}
    @media print{.no-print{display:none}}
  </style></head><body>
  <button class="no-print" onclick="window.print()" style="margin-bottom:12px;padding:8px 16px;cursor:pointer">${isAr ? 'طباعة / حفظ PDF' : 'Print / Save PDF'}</button>
  <div class="head">
    <div><div style="font-weight:700;font-size:16px">${companyName}</div><div class="title">${isAr ? 'إيصال تسليم واستلام عهدة' : 'Asset Custody Receipt'}</div></div>
    <img src="${qr}" width="80" height="80" />
  </div>
  <table>
    <tr><th>${isAr ? 'رقم الأصل' : 'Asset Tag'}</th><td>${custody.assetTag || '-'}</td></tr>
    <tr><th>${isAr ? 'اسم الأصل / الأداة' : 'Item Name'}</th><td>${custody.itemName || '-'}</td></tr>
    <tr><th>${isAr ? 'المستلم' : 'Holder'}</th><td>${custody.holderName || custody.holderId || '-'} (${custody.holderType || 'PERSON'})</td></tr>
    <tr><th>${isAr ? 'تاريخ التسليم' : 'Issued At'}</th><td>${String(custody.issuedAt || '').slice(0, 16).replace('T', ' ')}</td></tr>
    <tr><th>${isAr ? 'تاريخ الإرجاع المتوقع' : 'Due Return'}</th><td>${custody.dueReturnAt || '-'}</td></tr>
    <tr><th>${isAr ? 'الحالة عند التسليم' : 'Condition Out'}</th><td>${custody.conditionOut || 'GOOD'}</td></tr>
    <tr><th>${isAr ? 'طريقة الإقرار' : 'Acknowledgment'}</th><td>${custody.ackMethod || 'PENDING'}</td></tr>
  </table>
  <p style="font-size:12px;color:#475569">${isAr ? 'أقر أنا المستلم باستلام الأصل الموضح أعلاه بحالة جيدة وأتعهد بالمحافظة عليه وإرجاعه عند الطلب أو انتهاء الخدمة.' : 'I acknowledge receiving the above asset in good condition and agree to safeguard it and return it upon request or end of assignment.'}</p>
  <div class="sig">
    <div class="sig-box">${custody.signatureUrl ? `<img src="${custody.signatureUrl}" style="max-height:70px;margin:0 auto 6px;display:block"/>` : '<div style="height:60px"></div>'}${isAr ? 'توقيع المستلم' : 'Recipient Signature'}</div>
    <div class="sig-box"><div style="height:60px"></div>${isAr ? 'توقيع أمين المخزن / العهد' : 'Custodian / Store Keeper'}</div>
  </div>
  </body></html>`;
  w.document.open();
  w.document.write(html);
  w.document.close();
}

export async function printBadgeCard(badge: Record<string, any>, companyName: string) {
  const qr = await QRCode.toDataURL(badge.badgeNo || badge.holderId || 'BADGE', { width: 120, margin: 1 });
  const w = window.open('', '_blank');
  if (!w) return;
  const color = badge.type === 'CONTRACTOR' ? '#B45309' : badge.type === 'VISITOR' ? '#475569' : '#0F766E';
  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>${badge.badgeNo}</title>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap" rel="stylesheet"/>
  <style>
    body{font-family:'IBM Plex Sans Arabic',sans-serif;display:flex;justify-content:center;padding:30px;background:#f1f5f9}
    .card{width:300px;background:#fff;border-radius:14px;overflow:hidden;border:2px solid ${color}}
    .top{background:${color};color:#fff;padding:12px 16px;text-align:center}
    .body{padding:16px;text-align:center}
    .name{font-size:18px;font-weight:700;margin-top:8px}
    .type{display:inline-block;margin-top:6px;padding:2px 10px;border-radius:99px;background:#f1f5f9;font-size:11px;font-weight:700}
    @media print{.no-print{display:none}body{background:#fff}}
  </style></head><body>
  <div>
    <button class="no-print" onclick="window.print()" style="margin-bottom:12px;padding:8px 16px">Print Badge</button>
    <div class="card">
      <div class="top"><div style="font-size:12px;opacity:.9">${companyName}</div><div style="font-weight:700;font-size:16px">${badge.badgeNo}</div></div>
      <div class="body">
        <div class="name">${badge.holderNameEn}</div>
        <div style="font-size:14px;color:#475569">${badge.holderNameAr || ''}</div>
        <div class="type">${badge.type}</div>
        <div style="margin:14px auto"><img src="${qr}" width="96" height="96"/></div>
        <div style="font-size:11px;color:#475569">Zones: ${(badge.accessZones || []).join(', ')}</div>
        <div style="font-size:11px;color:#475569;margin-top:4px">Valid: ${badge.validFrom || '-'} → ${badge.validTo || 'Open'}</div>
      </div>
    </div>
  </div></body></html>`;
  w.document.open();
  w.document.write(html);
  w.document.close();
}
