import { useQuestionPageCrop, type QuestionPageCropProps } from './useQuestionPageCrop';
import { ChevronLeft, ChevronRight, Crop, FileText, Loader2, Scissors, Sparkles, X } from 'lucide-react';

export { MAX_PDF_BYTES, MAX_PDF_PAGES, type CroppedQuestionPayload } from './useQuestionPageCrop';

export function QuestionPageCropper(props: QuestionPageCropProps) {
  const { disabled } = props;
  const {
    pageUrl, pageSha256, pdfSha256, pdfPageCount, pdfCurrentPage,
    pdfScale, setPdfScale, pdfLoading, naturalSize, crop,
    setCrop, questionNum, setQuestionNum, cropping, cropError,
    candidates, detectingCandidates, setSelectedCandidateText, imgRef, pdfDocRef,
    renderPdfPage, openPageFile, closePage, handleImageLoad, handleImageError,
    handlePointerDown, handlePointerMove, handlePointerUpOrCancel, cropAndUpload, detectSmartCandidates,
    overlayStyle,
  } = useQuestionPageCrop(props);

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
                void openPageFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          {pageUrl || pdfLoading || pdfPageCount > 0 ? (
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
