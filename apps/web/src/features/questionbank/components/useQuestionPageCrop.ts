import { useEffect, useEffectEvent, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
    computeDHashFromCanvas,
    detectCandidateRegionsFromImageData,
    detectCandidateRegionsFromPdfPage,
    type CandidateQuestionRegion,
    type CropRect,
} from '../utils/smartQuestionFactory';
import { computeSha256Hex, verifyCroppedWebPFidelity } from '../utils/webpCropFidelity';
import { bookCandidatesForPage, type BookImportHandoff } from '../utils/questionBookHandoff';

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

export interface QuestionPageCropProps {
  disabled: boolean;
  bookHandoff?: BookImportHandoff;
  onPdfClosed?: () => void;
  initialQuestionNumber: number;
  initialPdfPage?: number;
  expectedResumePdfSha256?: string;
  expectedResumePdfName?: string;
  onPdfPageChange?: (page: number) => void;
  onPdfLoaded?: (meta: { sha256: string; name: string; pageCount: number }) => void;
  onCropReady: (payload: CroppedQuestionPayload) => Promise<void>;
}

export function useQuestionPageCrop({
  disabled,
  bookHandoff,
  onPdfClosed,
  initialQuestionNumber,
  initialPdfPage = 1,
  expectedResumePdfSha256 = '',
  expectedResumePdfName = '',
  onPdfPageChange,
  onPdfLoaded,
  onCropReady,
}: QuestionPageCropProps) {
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
  const loadingTaskRef = useRef<ReturnType<typeof pdfjsLib.getDocument> | null>(null);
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
      void (loadingTaskRef.current ?? pdfDocRef.current?.loadingTask)?.destroy().catch(() => undefined);
      loadingTaskRef.current = null;
      pdfDocRef.current = null;
    };
  }, []);

  async function renderPdfPage(doc: pdfjsLib.PDFDocumentProxy, pageNum: number, scale: number, genOverride?: number) {
    const gen = genOverride ?? ++renderGenerationRef.current;
    setPdfLoading(true);
    setPageUrl('');
    setPageSha256('');
    setNaturalSize(null);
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
      return true;
    } catch (err) {
      if (renderGenerationRef.current !== gen) return;
      setCropError(err instanceof Error ? err.message : 'تعذر تصيير صفحة PDF.');
    } finally {
      if (renderGenerationRef.current === gen) {
        setPdfLoading(false);
      }
    }
  }

  const openInitialBook = useEffectEvent((book: BookImportHandoff) => {
    void openPageFile(book.file, book);
  });
  useEffect(() => {
    if (bookHandoff) openInitialBook(bookHandoff);
  }, [bookHandoff]);

  async function openPageFile(file: File | null | undefined, book?: BookImportHandoff) {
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
    setPdfLoading(true);
    setCropError('');
    setCandidates([]);
    setSelectedCandidateText('');
    try {
      const buf = await file.arrayBuffer();
      if (renderGenerationRef.current !== gen) return;
      const hash = await computeSha256Hex(buf);
      if (renderGenerationRef.current !== gen) return;
      if (expectedResumePdfSha256 && (!isPdf || hash !== expectedResumePdfSha256)) {
        setCropError(
          `اختر ملف PDF المطابق؛ بصمة الملف المختار لا تطابق ملف المسودة المستأنفة (${expectedResumePdfName || expectedResumePdfSha256.slice(0, 10)}…).`,
        );
        return;
      }
      if (isPdf) {
        if (book && book.sha256 !== hash) {
          setCropError('بصمة الكتاب لا تطابق الملف المحلل. أعد تحليل المصدر.');
          return;
        }
        await pdfDocRef.current?.loadingTask.destroy();
        if (renderGenerationRef.current !== gen) return;
        pdfDocRef.current = null;
        setPageUrl('');
        setPageFile(null);
        setNaturalSize(null);
        setPdfPageCount(0);
        setPdfSha256('');
        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(buf),
          disableAutoFetch: true,
          disableStream: true,
        });
        loadingTaskRef.current = loadingTask;
        const doc = await loadingTask.promise;
        if (loadingTaskRef.current === loadingTask) loadingTaskRef.current = null;
        if (renderGenerationRef.current !== gen) {
          await doc.loadingTask.destroy().catch(() => undefined);
          return;
        }
        if (doc.numPages < 1 || doc.numPages > MAX_PDF_PAGES) {
          await doc.loadingTask.destroy();
          setCropError(`عدد صفحات PDF (${doc.numPages}) خارج النطاق المسموح (1–${MAX_PDF_PAGES}).`);
          return;
        }
        if (book && doc.numPages !== book.pageCount) {
          await doc.loadingTask.destroy();
          setCropError('عدد صفحات الكتاب لا يطابق التحليل السابق. أعد تحليل المصدر.');
          return;
        }
        pdfDocRef.current = doc;
        setPageFile(file);
        setPdfSha256(hash);
        setPdfPageCount(doc.numPages);
        setQuestionNum(initialQuestionNumber);
        const target = Math.max(1, Math.min(doc.numPages, expectedResumePdfSha256 ? initialPdfPage : (book?.selectedPage ?? initialPdfPage)));
        if (await renderPdfPage(doc, target, pdfScale, gen) && renderGenerationRef.current === gen) {
          onPdfLoaded?.({ sha256: hash, name: file.name, pageCount: doc.numPages });
        }
        return;
      }

      await pdfDocRef.current?.loadingTask.destroy();
      if (renderGenerationRef.current !== gen) return;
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
        void loadingTaskRef.current?.destroy().catch(() => undefined);
        loadingTaskRef.current = null;
        setCropError('تعذر قراءة ملف صفحة الأسئلة أو PDF وحساب بصمته.');
      }
    } finally {
      if (renderGenerationRef.current === gen) setPdfLoading(false);
    }
  }

  function closePage() {
    renderGenerationRef.current++;
    if (pageUrl) URL.revokeObjectURL(pageUrl);
    void (loadingTaskRef.current ?? pdfDocRef.current?.loadingTask)?.destroy().catch(() => undefined);
    loadingTaskRef.current = null;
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
    onPdfClosed?.();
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
    setCandidates(bookCandidatesForPage(bookHandoff, pdfSha256, pdfPageCount, pdfCurrentPage, { w: nw, h: nh }));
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
    if (disabled || pdfLoading || cropping || cropLockRef.current || !imgRef.current || !naturalSize || !pageFile) return;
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

    const gen = renderGenerationRef.current;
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
      if (renderGenerationRef.current !== gen) return;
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
    const gen = renderGenerationRef.current;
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
      if (renderGenerationRef.current !== gen) return;
      setCandidates(detected);
      if (detected.length === 0) {
        setCropError('لم يتم العثور على مناطق أسئلة واضحة تلقائيًا؛ يمكنك التحديد بالسحب اليدوي.');
      }
    } catch {
      if (renderGenerationRef.current === gen) setCropError('تعذر تحليل الصفحة لاقتراح مناطق الأسئلة.');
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

  return {
    pageUrl, pageSha256, pdfSha256, pdfPageCount, pdfCurrentPage,
    pdfScale, setPdfScale, pdfLoading, naturalSize, crop,
    setCrop, questionNum, setQuestionNum, cropping, cropError,
    candidates, detectingCandidates, setSelectedCandidateText, imgRef, pdfDocRef,
    renderPdfPage, openPageFile, closePage, handleImageLoad, handleImageError,
    handlePointerDown, handlePointerMove, handlePointerUpOrCancel, cropAndUpload, detectSmartCandidates,
    overlayStyle,
  };
}
