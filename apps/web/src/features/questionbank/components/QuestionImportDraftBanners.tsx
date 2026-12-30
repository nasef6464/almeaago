import type { ReactNode } from 'react';
import { Loader2, RotateCcw, Search } from 'lucide-react';
import type { SavedImportDraft } from '../hooks/useQuestionImportDraft';
import type { ImportPendingKind } from '../hooks/useQuestionImportUpload';

interface QuestionImportDraftBannersProps {
  savedDraft: SavedImportDraft | null;
  canDiscardEmptyPdfProject: boolean;
  pendingResumePdf: { sha256: string; name: string; pageCount?: number } | null;
  cropper?: ReactNode;
  pdfPage: number;
  batchId: string;
  text: string;
  previewError: string | null;
  draftPersistenceFailed: boolean;
  needsFreshLookup: boolean;
  lookupNotice: string;
  batchError: string;
  allowRepeatedImages: boolean;
  collectionId?: string;
  pending: ImportPendingKind;
  canImport: boolean;
  batchStatus?: string;
  onResumeDraft: () => void;
  onDiscardDraft: () => void;
  onBatchIdChange: (value: string) => void;
  onTextChange: (value: string) => void;
  onAllowRepeatedChange: (checked: boolean) => void;
  onSubmit: (dryRun: boolean) => void;
  onLookupBatch: () => void;
  onRollbackBatch: () => void;
}

export function QuestionImportDraftBanners({
  savedDraft,
  canDiscardEmptyPdfProject,
  pendingResumePdf,
  cropper,
  pdfPage,
  batchId,
  text,
  previewError,
  draftPersistenceFailed,
  needsFreshLookup,
  lookupNotice,
  batchError,
  allowRepeatedImages,
  collectionId,
  pending,
  canImport,
  batchStatus,
  onResumeDraft,
  onDiscardDraft,
  onBatchIdChange,
  onTextChange,
  onAllowRepeatedChange,
  onSubmit,
  onLookupBatch,
  onRollbackBatch,
}: QuestionImportDraftBannersProps) {
  return (
    <>
      {savedDraft ? (
        <div
          data-testid="question-import-resume-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs"
        >
          <span className="font-bold text-amber-950">
            {savedDraft.sourcePdfSha256
              ? `يوجد مشروع استيراد محفوظ (${savedDraft.docCode} · صفحة PDF ${savedDraft.pdfPage}). عند الاستئناف ستتم استعادة الدفعة، ثم أعد اختيار ملف PDF (${savedDraft.sourcePdfName || savedDraft.sourcePdfSha256.slice(0, 10)}…) لمواصلة القص.`
              : `يوجد مشروع استيراد محفوظ (${savedDraft.docCode} · صفحة PDF ${savedDraft.pdfPage}). استأنف دون إعادة رفع الملفات الناجحة.`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pending !== null}
              onClick={onResumeDraft}
              className="rounded-lg bg-amber-700 px-2.5 py-1 font-black text-white hover:bg-amber-800"
            >
              استئناف المشروع
            </button>
            <button
              type="button"
              disabled={pending !== null}
              onClick={onDiscardDraft}
              className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 font-bold text-amber-900 hover:bg-amber-100"
            >
              مسح المسودة
            </button>
          </div>
        </div>
      ) : null}

      {pendingResumePdf ? (
        <div
          data-testid="question-import-reselect-pdf-prompt"
          className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-950"
        >
          بانتظار إعادة اختيار ملف PDF المطابق (<bdi dir="ltr">{pendingResumePdf.name}</bdi> ·{' '}
          <bdi dir="ltr" className="font-mono">{pendingResumePdf.sha256.slice(0, 10)}…</bdi>)
          لمواصلة القص من صفحة {pdfPage} دون إعادة الرفع.
          {canDiscardEmptyPdfProject ? (
            <button type="button" disabled={pending !== null} onClick={onDiscardDraft} className="mt-2 block rounded-lg border border-sky-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50">مسح مشروع PDF الفارغ</button>
          ) : null}
        </div>
      ) : null}

      {cropper}
      {needsFreshLookup && (
        <p role="status" className="rounded-xl bg-amber-50 p-2 text-xs font-bold text-amber-950">تعذّر التأكد من التعديل السابق. أُوقفت إجراءات الدفعة مؤقتًا؛ افحص حالة الدفعة لإظهار البيانات المحفوظة قبل متابعة التعديلات.</p>
      )}
      {lookupNotice && <p role="status" className="rounded-xl bg-sky-50 p-2 text-xs font-bold text-sky-950">{lookupNotice}</p>}
      {batchError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-800">{batchError}</p>}

      <div className="grid gap-3 lg:grid-cols-[1fr_2fr]">
        <label className="min-w-0 space-y-1 text-sm font-bold">
          <span>معرف دفعة الاستيراد</span>
          <input
            dir="ltr"
            placeholder="NAFES-MATH3M-NUM1-001"
            value={batchId}
            onChange={(event) => onBatchIdChange(event.target.value)}
            disabled={pending !== null}
            className="block w-full rounded-xl border p-2.5 text-sm"
          />
          <span className="block text-xs font-normal text-slate-600">8–160 حرفًا: حروف لاتينية كبيرة، أرقام، نقطة أو شرطة أو شرطة سفلية. احتفظ بالمعرف عند إعادة الفحص.</span>
        </label>
        <label className="min-w-0 space-y-1 text-sm font-bold">
          <span>عناصر الدفعة بصيغة JSON</span>
          <textarea
            dir="ltr"
            spellCheck={false}
            value={text}
            aria-invalid={Boolean(previewError)}
            aria-describedby={[previewError?'import-preview-error':'',draftPersistenceFailed?'import-draft-persistence-warning':''].filter(Boolean).join(' ')||undefined}
            onChange={(event) => onTextChange(event.target.value)}
            disabled={pending !== null}
            className="block min-h-40 w-full rounded-xl border p-3 font-mono text-xs"
          />
          {previewError ? <span id="import-preview-error" data-testid="import-preview-error" role="alert" className="block text-xs font-semibold text-rose-800">{previewError}</span> : null}
          {draftPersistenceFailed ? <span id="import-draft-persistence-warning" data-testid="import-draft-persistence-warning" role="alert" className="block rounded-lg bg-amber-50 p-2 text-xs font-bold text-amber-950">لم تُحفظ التعديلات الحالية محليًا. ما زالت في هذه الصفحة؛ انسخ JSON إلى ملف قبل تحديث الصفحة أو مغادرتها.</span> : null}
        </label>
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={allowRepeatedImages}
          disabled={pending !== null}
          onChange={(event) => onAllowRepeatedChange(event.target.checked)}
        />
        <span>السماح بصورة سبق إدراجها من مصدر مختلف. يظل المصدر نفسه غير قابل للتكرار.</span>
      </label>

      {collectionId && <p className="text-xs">تُربط الدفعة بالبنك المحدد في فلتر المركز.</p>}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending !== null || needsFreshLookup || Boolean(previewError)}
          onClick={() => onSubmit(true)}
          className="min-h-11 rounded-xl bg-sky-700 px-4 py-2 text-sm font-black text-white disabled:opacity-50"
        >
          فحص الدفعة قبل الاستيراد
        </button>
        <button
          type="button"
          disabled={!canImport || pending !== null || needsFreshLookup || Boolean(previewError)}
          onClick={() => onSubmit(false)}
          className="min-h-11 rounded-xl bg-slate-950 px-4 py-2 text-sm font-black text-white disabled:opacity-40"
        >
          استيراد الدفعة للمراجعة
        </button>
        <button
          type="button"
          disabled={pending !== null || !batchId.trim()}
          onClick={onLookupBatch}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-black text-slate-800 hover:bg-slate-50 disabled:opacity-40"
        >
          {pending === 'lookup' ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Search size={15} />
          )}
          <span>فحص حالة الدفعة</span>
        </button>
        {batchStatus === 'imported' ? (
          <button
            type="button"
            disabled={pending !== null || needsFreshLookup}
            onClick={onRollbackBatch}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-black text-rose-800 hover:bg-rose-100 disabled:opacity-40"
          >
            {pending === 'rollback' ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <RotateCcw size={15} />
            )}
            <span>التراجع عن الدفعة</span>
          </button>
        ) : null}
      </div>
    </>
  );
}
