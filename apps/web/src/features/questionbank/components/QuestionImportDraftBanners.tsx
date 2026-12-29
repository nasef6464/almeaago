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
              onClick={onResumeDraft}
              className="rounded-lg bg-amber-700 px-2.5 py-1 font-black text-white hover:bg-amber-800"
            >
              استئناف المشروع
            </button>
            <button
              type="button"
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
            onChange={(event) => onTextChange(event.target.value)}
            disabled={pending !== null}
            className="block min-h-40 w-full rounded-xl border p-3 font-mono text-xs"
          />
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
          disabled={pending !== null}
          onClick={() => onSubmit(true)}
          className="min-h-11 rounded-xl bg-sky-700 px-4 py-2 text-sm font-black text-white disabled:opacity-50"
        >
          فحص الدفعة قبل الاستيراد
        </button>
        <button
          type="button"
          disabled={!canImport || pending !== null}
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
            disabled={pending !== null}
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
