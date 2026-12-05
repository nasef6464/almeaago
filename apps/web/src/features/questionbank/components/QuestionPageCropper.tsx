import { useEffect, useRef, useState } from 'react';
import { Crop, Loader2, Scissors, X } from 'lucide-react';

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CroppedQuestionPayload {
  file: File;
  questionNumber: number;
  extraSourceMeta: {
    sourcePageSha256: string;
    sourcePageWidth: number;
    sourcePageHeight: number;
    cropRect: CropRect;
    cropEncoding: 'webp_lossless' | 'webp_q100_verified';
  };
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function detectWebPEncoding(blob: Blob): Promise<'webp_lossless' | 'webp_q100_verified'> {
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  if (head.length >= 16 && head[12] === 0x56 && head[13] === 0x50 && head[14] === 0x38 && head[15] === 0x4c) {
    return 'webp_lossless';
  }
  return 'webp_q100_verified';
}

export function QuestionPageCropper({
  disabled,
  initialQuestionNumber,
  onCropReady,
}: {
  disabled: boolean;
  initialQuestionNumber: number;
  onCropReady: (payload: CroppedQuestionPayload) => Promise<void>;
}) {
  const [pageUrl, setPageUrl] = useState('');
  const [pageSha256, setPageSha256] = useState('');
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, w: 0, h: 0 });
  const [questionNum, setQuestionNum] = useState(initialQuestionNumber);
  const [cropping, setCropping] = useState(false);
  const [cropError, setCropError] = useState('');

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const cropLockRef = useRef(false);

  useEffect(() => {
    return () => {
      if (pageUrl) URL.revokeObjectURL(pageUrl);
    };
  }, [pageUrl]);

  async function openPageFile(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setCropError('اختر ملف صورة صالحًا لصفحة الأسئلة (PNG / JPEG / WebP).');
      return;
    }
    setCropError('');
    try {
      const hash = await computeSha256Hex(await file.arrayBuffer());
      if (pageUrl) URL.revokeObjectURL(pageUrl);
      const nextUrl = URL.createObjectURL(file);
      setPageSha256(hash);
      setPageUrl(nextUrl);
      setNaturalSize(null);
      setQuestionNum(initialQuestionNumber);
    } catch {
      setCropError('تعذر قراءة ملف صفحة الأسئلة وحساب بصمته.');
    }
  }

  function closePage() {
    if (pageUrl) URL.revokeObjectURL(pageUrl);
    setPageUrl('');
    setPageSha256('');
    setNaturalSize(null);
    setCrop({ x: 0, y: 0, w: 0, h: 0 });
    setCropError('');
  }

  function handleImageLoad() {
    const el = imgRef.current;
    if (!el) return;
    const nw = el.naturalWidth || 0;
    const nh = el.naturalHeight || 0;
    if (nw < 1 || nh < 1) {
      setNaturalSize(null);
      setCropError('أبعاد صورة الصفحة غير صالحة.');
      return;
    }
    setNaturalSize({ w: nw, h: nh });
    setCrop({
      x: 0,
      y: 0,
      w: Math.max(1, Math.round(nw * 0.8)),
      h: Math.max(1, Math.round(nh * 0.35)),
    });
  }

  function handleImageError() {
    setNaturalSize(null);
    setCropError('تعذر فك تشفير صورة الصفحة. تحقق من سلامة الملف.');
  }

  function clientToNatural(clientX: number, clientY: number): { x: number; y: number } | null {
    const el = imgRef.current;
    if (!el || !naturalSize) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = Math.max(0, Math.min(naturalSize.w, Math.round(((clientX - rect.left) / rect.width) * naturalSize.w)));
    const ny = Math.max(0, Math.min(naturalSize.h, Math.round(((clientY - rect.top) / rect.height) * naturalSize.h)));
    return { x: nx, y: ny };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (disabled || cropping) return;
    const pt = clientToNatural(e.clientX, e.clientY);
    if (!pt) return;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic pointer events without an active pointer id
    }
    dragStartRef.current = pt;
    setCrop({ x: pt.x, y: pt.y, w: 0, h: 0 });
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragStartRef.current) return;
    const pt = clientToNatural(e.clientX, e.clientY);
    if (!pt) return;
    const sx = dragStartRef.current.x;
    const sy = dragStartRef.current.y;
    setCrop({
      x: Math.min(sx, pt.x),
      y: Math.min(sy, pt.y),
      w: Math.abs(pt.x - sx),
      h: Math.abs(pt.y - sy),
    });
  }

  function handlePointerUpOrCancel() {
    dragStartRef.current = null;
  }

  async function cropAndUpload() {
    if (disabled || cropping || cropLockRef.current || !imgRef.current || !naturalSize) return;
    setCropError('');
    if (
      !Number.isSafeInteger(questionNum) ||
      questionNum < 0 ||
      !Number.isSafeInteger(crop.x) ||
      !Number.isSafeInteger(crop.y) ||
      !Number.isSafeInteger(crop.w) ||
      !Number.isSafeInteger(crop.h) ||
      crop.w < 1 ||
      crop.h < 1 ||
      crop.x < 0 ||
      crop.y < 0 ||
      crop.x + crop.w > naturalSize.w ||
      crop.y + crop.h > naturalSize.h
    ) {
      setCropError('حدد منطقة قص صحيحة وأعدادًا صحيحة داخل حدود الصفحة (العرض والارتفاع أكبر من 0).');
      return;
    }

    cropLockRef.current = true;
    setCropping(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = crop.w;
      canvas.height = crop.h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('تعذر تهيئة أداة القص.');
      ctx.drawImage(imgRef.current, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 1.0));
      if (!blob || blob.type !== 'image/webp') {
        throw new Error('المتصفح لا يدعم ترميز WebP للقص. استخدم متصفحًا داعمًا أو ملف WebP مباشرًا.');
      }
      const cropEncoding = await detectWebPEncoding(blob);
      const croppedFile = new File([blob], `crop-q${String(questionNum).padStart(2, '0')}.webp`, {
        type: 'image/webp',
      });
      await onCropReady({
        file: croppedFile,
        questionNumber: questionNum,
        extraSourceMeta: {
          sourcePageSha256: pageSha256,
          sourcePageWidth: naturalSize.w,
          sourcePageHeight: naturalSize.h,
          cropRect: { x: crop.x, y: crop.y, w: crop.w, h: crop.h },
          cropEncoding,
        },
      });
      setQuestionNum((prev) => prev + 1);
    } catch (err) {
      setCropError(err instanceof Error ? err.message : 'تعذر قص السؤال ورفعه.');
    } finally {
      cropLockRef.current = false;
      setCropping(false);
    }
  }

  const overlayStyle =
    naturalSize && naturalSize.w > 0 && naturalSize.h > 0
      ? {
          left: `${(crop.x / naturalSize.w) * 100}%`,
          top: `${(crop.y / naturalSize.h) * 100}%`,
          width: `${(crop.w / naturalSize.w) * 100}%`,
          height: `${(crop.h / naturalSize.h) * 100}%`,
        }
      : undefined;

  return (
    <div data-testid="question-page-cropper" className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-black text-emerald-950">
          <Scissors size={14} aria-hidden="true" />
          <span>استوديو قص الأسئلة من الصفحة (WebP + حفظ بصمة الأصل وإحداثيات القص)</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-black text-white hover:bg-emerald-800">
            <Crop size={14} aria-hidden="true" />
            <span>فتح صفحة للقص</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={disabled || cropping}
              className="hidden"
              onChange={(e) => {
                void openPageFile(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          {pageUrl ? (
            <button
              type="button"
              onClick={closePage}
              disabled={disabled || cropping}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <X size={13} aria-hidden="true" />
              <span>إغلاق صفحة القص</span>
            </button>
          ) : null}
        </div>
      </div>

      {pageUrl ? (
        <div className="space-y-3">
          {naturalSize ? (
            <div className="text-[11px] font-bold text-emerald-900">
              أبعاد الأصل: <bdi dir="ltr">{naturalSize.w}×{naturalSize.h}px</bdi> · بصمة الأصل: <bdi dir="ltr" className="font-mono">{pageSha256.slice(0, 12)}…</bdi>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1 font-bold">
              <span>رقم السؤال المقصوص</span>
              <input
                aria-label="رقم السؤال المقصوص"
                type="number"
                min={0}
                step={1}
                value={questionNum}
                disabled={disabled || cropping}
                onChange={(e) => setQuestionNum(Number(e.target.value))}
                className="w-16 rounded-lg border bg-white px-2 py-1 text-xs"
              />
            </label>
            <label className="inline-flex items-center gap-1 font-bold">
              <span>X</span>
              <input
                aria-label="إحداثي X للقص"
                type="number"
                min={0}
                step={1}
                value={crop.x}
                disabled={disabled || cropping}
                onChange={(e) => setCrop((c) => ({ ...c, x: Number(e.target.value) }))}
                className="w-16 rounded-lg border bg-white px-2 py-1 text-xs"
              />
            </label>
            <label className="inline-flex items-center gap-1 font-bold">
              <span>Y</span>
              <input
                aria-label="إحداثي Y للقص"
                type="number"
                min={0}
                step={1}
                value={crop.y}
                disabled={disabled || cropping}
                onChange={(e) => setCrop((c) => ({ ...c, y: Number(e.target.value) }))}
                className="w-16 rounded-lg border bg-white px-2 py-1 text-xs"
              />
            </label>
            <label className="inline-flex items-center gap-1 font-bold">
              <span>W</span>
              <input
                aria-label="عرض القص"
                type="number"
                min={0}
                step={1}
                value={crop.w}
                disabled={disabled || cropping}
                onChange={(e) => setCrop((c) => ({ ...c, w: Number(e.target.value) }))}
                className="w-16 rounded-lg border bg-white px-2 py-1 text-xs"
              />
            </label>
            <label className="inline-flex items-center gap-1 font-bold">
              <span>H</span>
              <input
                aria-label="ارتفاع القص"
                type="number"
                min={0}
                step={1}
                value={crop.h}
                disabled={disabled || cropping}
                onChange={(e) => setCrop((c) => ({ ...c, h: Number(e.target.value) }))}
                className="w-16 rounded-lg border bg-white px-2 py-1 text-xs"
              />
            </label>
            <button
              type="button"
              disabled={disabled || cropping || !naturalSize}
              onClick={() => void cropAndUpload()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-3 py-1.5 text-xs font-black text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {cropping ? <Loader2 size={13} className="animate-spin" /> : <Scissors size={13} />}
              <span>قص وإضافة إلى الدفعة (WebP)</span>
            </button>
          </div>
          <div dir="ltr" className="max-h-96 overflow-auto rounded-xl border bg-slate-900/5">
            <div
              data-testid="question-crop-surface"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUpOrCancel}
              onPointerCancel={handlePointerUpOrCancel}
              className="relative inline-block max-w-full select-none touch-none"
            >
              <img
                ref={imgRef}
                src={pageUrl}
                alt="معاينة صفحة الأسئلة للقص"
                onLoad={handleImageLoad}
                onError={handleImageError}
                draggable={false}
                className="block max-w-full h-auto"
              />
              {overlayStyle && crop.w > 0 && crop.h > 0 ? (
                <div
                  data-testid="question-crop-overlay"
                  style={overlayStyle}
                  className="pointer-events-none absolute border-2 border-emerald-500 bg-emerald-400/20"
                />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {cropError ? (
        <p role="alert" className="rounded-xl bg-rose-50 p-2.5 text-xs font-bold text-rose-800">
          {cropError}
        </p>
      ) : null}
    </div>
  );
}
