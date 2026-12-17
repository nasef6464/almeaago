import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Crop, FileText, Loader2, Scissors, Sparkles, X } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  computeDHashFromCanvas,
  detectCandidateRegionsFromImageData,
  detectCandidateRegionsFromPdfPage,
  type CandidateQuestionRegion,
  type CropRect,
} from '../utils/smartQuestionFactory';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export const MAX_PDF_BYTES = 15 * 1024 * 1024;
export const MAX_PDF_PAGES = 200;
const MAX_RENDER_DIM = 4096;
const MAX_RENDER_PIXELS = 16_000_000;

export interface CroppedQuestionPayload {
  file: File;
  sourceFile: File;
  questionNumber: number;
  extraSourceMeta: {
    sourcePageSha256: string;
    sourcePageWidth: number;
    sourcePageHeight: number;
    cropRect: CropRect;
    cropEncoding: 'webp_lossless' | 'webp_q100_verified';
    cropSha256: string;
    cropWidth: number;
    cropHeight: number;
    maxPixelDelta: number;
    meanPixelDelta: number;
    dhash?: string;
    detectedText?: string;
    sourcePdfSha256?: string;
    pdfPageNumber?: number;
    pdfPageCount?: number;
    pdfRenderScale?: number;
  };
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function parseWebPChunks(bytes: Uint8Array): { hasVP8L: boolean; hasVP8: boolean } {
  if (bytes.length < 20) {
    throw new Error('ملف WebP الناتج غير مكتمل.');
  }
  const tag = (offset: number) =>
    String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') {
    throw new Error('ترويسة RIFF/WEBP غير صالحة في الملف المقصوص.');
  }
  let offset = 12;
  let hasVP8L = false;
  let hasVP8 = false;
  while (offset + 8 <= bytes.length) {
    const fourCC = tag(offset);
    const size =
      bytes[offset + 4] |
      (bytes[offset + 5] << 8) |
      (bytes[offset + 6] << 16) |
      (bytes[offset + 7] << 24);
    if (fourCC === 'VP8L') hasVP8L = true;
    if (fourCC === 'VP8 ') hasVP8 = true;
    if (size < 0) break;
    offset += 8 + size + (size % 2);
  }
  if (!hasVP8L && !hasVP8) {
    throw new Error('لم يتم العثور على مقطع ترميز WebP صالح (VP8L/VP8).');
  }
  return { hasVP8L, hasVP8 };
}

async function verifyCroppedWebPFidelity(
  sourcePixels: ImageData,
  blob: Blob,
  expectedW: number,
  expectedH: number,
): Promise<{
  cropEncoding: 'webp_lossless' | 'webp_q100_verified';
  cropSha256: string;
  maxPixelDelta: number;
  meanPixelDelta: number;
}> {
  const buf = await blob.arrayBuffer();
  const { hasVP8L } = parseWebPChunks(new Uint8Array(buf));
  const cropSha256 = await computeSha256Hex(buf);

  const bitmap = await createImageBitmap(blob);
  try {
    if (bitmap.width !== expectedW || bitmap.height !== expectedH) {
      throw new Error(`تعارض أبعاد الصورة المقصوصة (${bitmap.width}x${bitmap.height} != ${expectedW}x${expectedH}).`);
    }
    const verifyCanvas = document.createElement('canvas');
    verifyCanvas.width = expectedW;
    verifyCanvas.height = expectedH;
    const vCtx = verifyCanvas.getContext('2d');
    if (!vCtx) {
      throw new Error('تعذر تهيئة سياق التحقق من جودة القص.');
    }
    vCtx.drawImage(bitmap, 0, 0);
    const decoded = vCtx.getImageData(0, 0, expectedW, expectedH).data;
    const src = sourcePixels.data;
    let maxPixelDelta = 0;
    let sumDelta = 0;
    for (let i = 0; i < src.length; i++) {
      const diff = Math.abs(src[i] - decoded[i]);
      if (diff > maxPixelDelta) maxPixelDelta = diff;
      sumDelta += diff;
    }
    const meanPixelDelta = src.length > 0 ? Number((sumDelta / src.length).toFixed(4)) : 0;
    if (!hasVP8L && (maxPixelDelta > 24 || meanPixelDelta > 2.0)) {
      throw new Error(
        `فشل التحقق من جودة القص (انحراف البكسلات max=${maxPixelDelta}, mean=${meanPixelDelta}).`,
      );
    }
    return {
      cropEncoding: hasVP8L && maxPixelDelta === 0 ? 'webp_lossless' : 'webp_q100_verified',
      cropSha256,
      maxPixelDelta,
      meanPixelDelta,
    };
  } finally {
    bitmap.close();
  }
}

export function QuestionPageCropper({
  disabled,
  initialQuestionNumber,
  initialPdfPage = 1,
  expectedResumePdfSha256 = '',
  expectedResumePdfName = '',
  onPdfPageChange,
  onPdfLoaded,
  onCropReady,
}: {
  disabled: boolean;
  initialQuestionNumber: number;
  initialPdfPage?: number;
  expectedResumePdfSha256?: string;
  expectedResumePdfName?: string;
  onPdfPageChange?: (page: number) => void;
  onPdfLoaded?: (meta: { sha256: string; name: string; pageCount: number }) => void;
  onCropReady: (payload: CroppedQuestionPayload) => Promise<void>;
}) {
  const [pageFile, setPageFile] = useState<File | null>(null);
  const [pageUrl, setPageUrl] = useState('');
  const [pageSha256, setPageSha256] = useState('');
  const [pdfSha256, setPdfSha256] = useState('');
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [pdfCurrentPage, setPdfCurrentPage] = useState(initialPdfPage);
  const [pdfScale, setPdfScale] = useState<1.5 | 2 | 3>(2);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, w: 0, h: 0 });
  const [questionNum, setQuestionNum] = useState(initialQuestionNumber);
  const [cropping, setCropping] = useState(false);
  const [cropError, setCropError] = useState('');
  const [candidates, setCandidates] = useState<CandidateQuestionRegion[]>([]);
  const [detectingCandidates, setDetectingCandidates] = useState(false);
  const [selectedCandidateText, setSelectedCandidateText] = useState('');

  const imgRef = useRef<HTMLImageElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const cropLockRef = useRef(false);
  const renderGenerationRef = useRef(0);

  useEffect(() => {
    return () => {
      if (pageUrl) URL.revokeObjectURL(pageUrl);
    };
  }, [pageUrl]);

  useEffect(() => {
    return () => {
      renderGenerationRef.current++;
      void pdfDocRef.current?.loadingTask.destroy();
      pdfDocRef.current = null;
    };
  }, []);

  async function renderPdfPage(doc: pdfjsLib.PDFDocumentProxy, pageNum: number, scale: number, genOverride?: number) {
    const gen = genOverride ?? ++renderGenerationRef.current;
    setPdfLoading(true);
    setCropError('');
    setCandidates([]);
    setSelectedCandidateText('');
    try {
      const clamped = Math.max(1, Math.min(doc.numPages, pageNum));
      const page = await doc.getPage(clamped);
      if (renderGenerationRef.current !== gen) return;
      const baseViewport = page.getViewport({ scale });
      let effectiveScale = scale;
      const maxDim = Math.max(baseViewport.width, baseViewport.height);
      const totalPx = baseViewport.width * baseViewport.height;
      if (maxDim > MAX_RENDER_DIM) {
        effectiveScale *= MAX_RENDER_DIM / maxDim;
      }
      if (totalPx > MAX_RENDER_PIXELS) {
        effectiveScale *= Math.sqrt(MAX_RENDER_PIXELS / totalPx);
      }
      const viewport = effectiveScale === scale ? baseViewport : page.getViewport({ scale: effectiveScale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('تعذر تهيئة سياق تصيير صفحة PDF.');
      await page.render({ canvasContext: ctx, canvas, viewport }).promise;
      if (renderGenerationRef.current !== gen) return;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (renderGenerationRef.current !== gen) return;
      if (!blob) throw new Error('تعذر تحويل صفحة PDF إلى صورة معاينة.');
      const renderedHash = await computeSha256Hex(await blob.arrayBuffer());
      if (renderGenerationRef.current !== gen) return;
      const nextUrl = URL.createObjectURL(blob);
      setPageUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setPageSha256(renderedHash);
      setPdfCurrentPage(clamped);
      setNaturalSize(null);
      onPdfPageChange?.(clamped);
    } catch (err) {
      if (renderGenerationRef.current !== gen) return;
      setCropError(err instanceof Error ? err.message : 'تعذر تصيير صفحة PDF.');
    } finally {
      if (renderGenerationRef.current === gen) {
        setPdfLoading(false);
      }
    }
  }

  async function openPageFile(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf && !file.type.startsWith('image/')) {
      setCropError('اختر ملف صورة (PNG / JPEG / WebP) أو ملف PDF صالحًا لصفحة الأسئلة.');
      return;
    }
    if (isPdf && file.size > MAX_PDF_BYTES) {
      setCropError('حجم ملف PDF يتجاوز الحد الأقصى المسموح به للرفع (15 ميجابايت).');
      return;
    }
    const gen = ++renderGenerationRef.current;
    setCropError('');
    setCandidates([]);
    setSelectedCandidateText('');
    try {
      const buf = await file.arrayBuffer();
      if (renderGenerationRef.current !== gen) return;
      const hash = await computeSha256Hex(buf);
      if (renderGenerationRef.current !== gen) return;
      if (isPdf) {
        if (expectedResumePdfSha256 && hash !== expectedResumePdfSha256) {
          setCropError(
            `بصمة ملف PDF المختار لا تطابق ملف المسودة المستأنفة (${expectedResumePdfName || expectedResumePdfSha256.slice(0, 10)}…).`,
          );
          return;
        }
        await pdfDocRef.current?.loadingTask.destroy();
        pdfDocRef.current = null;
        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(buf),
          disableAutoFetch: true,
          disableStream: true,
        });
        const doc = await loadingTask.promise;
        if (renderGenerationRef.current !== gen) {
          await doc.loadingTask.destroy();
          return;
        }
        if (doc.numPages < 1 || doc.numPages > MAX_PDF_PAGES) {
          await doc.loadingTask.destroy();
          setCropError(`عدد صفحات PDF (${doc.numPages}) خارج النطاق المسموح (1–${MAX_PDF_PAGES}).`);
          return;
        }
        pdfDocRef.current = doc;
        setPageFile(file);
        setPdfSha256(hash);
        setPdfPageCount(doc.numPages);
        setQuestionNum(initialQuestionNumber);
        onPdfLoaded?.({ sha256: hash, name: file.name, pageCount: doc.numPages });
        const target = Math.max(1, Math.min(doc.numPages, initialPdfPage || 1));
        await renderPdfPage(doc, target, pdfScale, gen);
        return;
      }

      await pdfDocRef.current?.loadingTask.destroy();
      pdfDocRef.current = null;
      setPdfSha256('');
      setPdfPageCount(0);
      setPdfCurrentPage(1);
      if (pageUrl) URL.revokeObjectURL(pageUrl);
      const nextUrl = URL.createObjectURL(file);
      setPageFile(file);
      setPageSha256(hash);
      setPageUrl(nextUrl);
      setNaturalSize(null);
      setQuestionNum(initialQuestionNumber);
    } catch {
      if (renderGenerationRef.current === gen) {
        setCropError('تعذر قراءة ملف صفحة الأسئلة أو PDF وحساب بصمته.');
      }
    }
  }

  function closePage() {
    renderGenerationRef.current++;
    if (pageUrl) URL.revokeObjectURL(pageUrl);
    void pdfDocRef.current?.loadingTask.destroy();
    pdfDocRef.current = null;
    setPdfLoading(false);
    setPageFile(null);
    setPageUrl('');
    setPageSha256('');
    setPdfSha256('');
    setPdfPageCount(0);
    setPdfCurrentPage(1);
    setNaturalSize(null);
    setCrop({ x: 0, y: 0, w: 0, h: 0 });
    setCandidates([]);
    setSelectedCandidateText('');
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
    if (disabled || cropping || cropLockRef.current || !imgRef.current || !naturalSize || !pageFile) return;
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
      const sourcePixels = ctx.getImageData(0, 0, crop.w, crop.h);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 1.0));
      if (!blob || blob.type !== 'image/webp') {
        throw new Error('المتصفح لا يدعم ترميز WebP للقص. استخدم متصفحًا داعمًا أو ملف WebP مباشرًا.');
      }
      const { cropEncoding, cropSha256, maxPixelDelta, meanPixelDelta } = await verifyCroppedWebPFidelity(
        sourcePixels,
        blob,
        crop.w,
        crop.h,
      );
      const croppedFile = new File([blob], `crop-q${String(questionNum).padStart(2, '0')}.webp`, {
        type: 'image/webp',
      });
      const dhash = computeDHashFromCanvas(canvas);
      await onCropReady({
        file: croppedFile,
        sourceFile: pageFile,
        questionNumber: questionNum,
        extraSourceMeta: {
          sourcePageSha256: pageSha256,
          sourcePageWidth: naturalSize.w,
          sourcePageHeight: naturalSize.h,
          cropRect: { x: crop.x, y: crop.y, w: crop.w, h: crop.h },
          cropEncoding,
          cropSha256,
          cropWidth: crop.w,
          cropHeight: crop.h,
          maxPixelDelta,
          meanPixelDelta,
          ...(dhash ? { dhash } : {}),
          ...(selectedCandidateText ? { detectedText: selectedCandidateText } : {}),
          ...(pdfSha256
            ? {
                sourcePdfSha256: pdfSha256,
                pdfPageNumber: pdfCurrentPage,
                pdfPageCount,
                pdfRenderScale: pdfScale,
              }
            : {}),
        },
      });
      setQuestionNum((prev) => prev + 1);
      setSelectedCandidateText('');
    } catch (err) {
      setCropError(err instanceof Error ? err.message : 'تعذر قص السؤال ورفعه.');
    } finally {
      cropLockRef.current = false;
      setCropping(false);
    }
  }

  async function detectSmartCandidates() {
    if (!imgRef.current || !naturalSize || detectingCandidates || pdfLoading) return;
    setDetectingCandidates(true);
    setCropError('');
    try {
      const c = document.createElement('canvas');
      c.width = naturalSize.w;
      c.height = naturalSize.h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      const fallbackData = ctx
        ? (() => {
            ctx.drawImage(imgRef.current!, 0, 0, naturalSize.w, naturalSize.h);
            return ctx.getImageData(0, 0, naturalSize.w, naturalSize.h);
          })()
        : undefined;
      let detected: CandidateQuestionRegion[] = [];
      if (pdfDocRef.current) {
        const page = await pdfDocRef.current.getPage(pdfCurrentPage);
        const rawScale = naturalSize.w / Math.max(1, page.getViewport({ scale: 1 }).width);
        detected = await detectCandidateRegionsFromPdfPage(page, rawScale, fallbackData);
      } else if (fallbackData) {
        detected = detectCandidateRegionsFromImageData(fallbackData);
      }
      setCandidates(detected);
      if (detected.length === 0) {
        setCropError('لم يتم العثور على مناطق أسئلة واضحة تلقائيًا؛ يمكنك التحديد بالسحب اليدوي.');
      }
    } catch {
      setCropError('تعذر تحليل الصفحة لاقتراح مناطق الأسئلة.');
    } finally {
      setDetectingCandidates(false);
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
            <span>فتح PDF أو صفحة للقص</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              disabled={disabled || cropping || pdfLoading}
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

      {pdfPageCount > 0 ? (
        <div data-testid="pdf-page-navigator" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5 font-black text-emerald-950">
            <FileText size={14} aria-hidden="true" />
            <span>فهرس PDF: صفحة {pdfCurrentPage} من {pdfPageCount}</span>
            <bdi dir="ltr" className="font-mono text-[11px] text-slate-500">({pdfSha256.slice(0, 10)}…)</bdi>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-label="الصفحة السابقة في PDF"
              disabled={disabled || cropping || pdfLoading || pdfCurrentPage <= 1 || !pdfDocRef.current}
              onClick={() => pdfDocRef.current && void renderPdfPage(pdfDocRef.current, pdfCurrentPage - 1, pdfScale)}
              className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-bold disabled:opacity-40"
            >
              <ChevronRight size={13} aria-hidden="true" />
              <span>السابق</span>
            </button>
            <input
              aria-label="رقم صفحة PDF الحالية"
              type="number"
              min={1}
              max={pdfPageCount}
              value={pdfCurrentPage}
              disabled={disabled || cropping || pdfLoading || !pdfDocRef.current}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (pdfDocRef.current && Number.isInteger(next) && next >= 1 && next <= pdfPageCount) {
                  void renderPdfPage(pdfDocRef.current, next, pdfScale);
                }
              }}
              className="w-16 rounded-lg border bg-white px-2 py-1 text-center font-bold"
            />
            <button
              type="button"
              aria-label="الصفحة التالية في PDF"
              disabled={disabled || cropping || pdfLoading || pdfCurrentPage >= pdfPageCount || !pdfDocRef.current}
              onClick={() => pdfDocRef.current && void renderPdfPage(pdfDocRef.current, pdfCurrentPage + 1, pdfScale)}
              className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-bold disabled:opacity-40"
            >
              <span>التالي</span>
              <ChevronLeft size={13} aria-hidden="true" />
            </button>
            <select
              aria-label="دقة تصيير PDF"
              value={pdfScale}
              disabled={disabled || cropping || pdfLoading || !pdfDocRef.current}
              onChange={(e) => {
                const nextScale = Number(e.target.value) as 1.5 | 2 | 3;
                setPdfScale(nextScale);
                if (pdfDocRef.current) void renderPdfPage(pdfDocRef.current, pdfCurrentPage, nextScale);
              }}
              className="rounded-lg border bg-white px-2 py-1 font-bold"
            >
              <option value={1.5}>1.5x</option>
              <option value={2}>2.0x</option>
              <option value={3}>3.0x</option>
            </select>
          </div>
        </div>
      ) : null}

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
              data-testid="smart-detect-regions-btn"
              disabled={disabled || cropping || pdfLoading || detectingCandidates || !naturalSize}
              onClick={() => void detectSmartCandidates()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-black text-indigo-900 hover:bg-indigo-100 disabled:opacity-40"
            >
              {detectingCandidates ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              <span>اقتراح مناطق الأسئلة ({candidates.length})</span>
            </button>
            <button
              type="button"
              disabled={disabled || cropping || pdfLoading || !naturalSize}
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
              <img loading="lazy" decoding="async"
                ref={imgRef}
                src={pageUrl}
                alt="معاينة صفحة الأسئلة للقص"
                onLoad={handleImageLoad}
                onError={handleImageError}
                draggable={false}
                className="block max-w-full h-auto"
              />
              {naturalSize && candidates.map((cand, idx) => (
                <button
                  key={cand.id}
                  type="button"
                  data-testid="smart-candidate-box"
                  title={cand.textPreview || `منطقة مقترحة ${idx + 1}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setCrop(cand.rect);
                    setSelectedCandidateText(cand.textPreview || '');
                  }}
                  style={{
                    left: `${(cand.rect.x / naturalSize.w) * 100}%`,
                    top: `${(cand.rect.y / naturalSize.h) * 100}%`,
                    width: `${(cand.rect.w / naturalSize.w) * 100}%`,
                    height: `${(cand.rect.h / naturalSize.h) * 100}%`,
                  }}
                  className="absolute border-2 border-dashed border-indigo-500 bg-indigo-400/10 hover:bg-indigo-400/25"
                >
                  <span className="absolute left-0 top-0 rounded-br bg-indigo-700 px-1 text-[10px] font-black text-white">
                    #{idx + 1}
                  </span>
                </button>
              ))}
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
