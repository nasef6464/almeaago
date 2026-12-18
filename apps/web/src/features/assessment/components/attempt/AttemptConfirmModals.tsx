import { AlertTriangle } from 'lucide-react';
import type { Attempt } from '../../api/attempt-client';

interface AttemptConfirmModalsProps {
  showConfirmSection: boolean;
  currentSection: NonNullable<Attempt['sections']>[number] | undefined;
  showConfirmSubmit: boolean;
  answeredCount: number;
  unansweredCount: number;
  markedForReviewCount: number;
  busy: boolean;
  isSaving: boolean;
  onCloseSectionModal: () => void;
  onConfirmAdvanceSection: () => void;
  onCloseSubmitModal: () => void;
  onConfirmSubmit: () => void;
}

export function AttemptConfirmModals({
  showConfirmSection,
  currentSection,
  showConfirmSubmit,
  answeredCount,
  unansweredCount,
  markedForReviewCount,
  busy,
  isSaving,
  onCloseSectionModal,
  onConfirmAdvanceSection,
  onCloseSubmitModal,
  onConfirmSubmit,
}: AttemptConfirmModalsProps) {
  return (
    <>
      {showConfirmSection && currentSection ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد إنهاء القسم"
          dir="rtl"
        >
          <div className="w-full max-w-lg space-y-4 rounded-3xl border-2 border-violet-950 bg-white p-6 text-center shadow-2xl">
            <h2 className="text-xl font-black">إنهاء {currentSection.title} والانتقال؟</h2>
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-800">
              بعد تأكيد الانتقال سيُغلق هذا القسم، ولن تتمكن من العودة إليه أو تعديل إجاباته.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onCloseSectionModal}
                className="rounded-xl border border-gray-300 px-4 py-3 font-bold"
              >
                العودة لمراجعة القسم
              </button>
              <button
                type="button"
                onClick={onConfirmAdvanceSection}
                disabled={busy}
                className="rounded-xl bg-indigo-600 px-4 py-3 font-bold text-white disabled:opacity-40"
              >
                تأكيد الانتقال
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showConfirmSubmit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" dir="rtl">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
              <AlertTriangle size={32} />
            </div>
            <h2 className="text-xl font-black text-slate-900">هل أنت متأكد من تسليم الاختبار الآن؟</h2>

            <div className="my-4 space-y-2 text-right">
              <div className="flex items-center justify-between rounded-xl bg-slate-50 p-2.5 text-xs font-bold text-slate-700">
                <span>الأسئلة المجاب عليها:</span>
                <span className="font-black text-emerald-600">{answeredCount}</span>
              </div>
              {unansweredCount > 0 && (
                <div className="flex items-center justify-between rounded-xl bg-rose-50 p-2.5 text-xs font-bold text-rose-700">
                  <span>أسئلة بدون إجابة:</span>
                  <span className="font-black">{unansweredCount}</span>
                </div>
              )}
              {markedForReviewCount > 0 && (
                <div className="flex items-center justify-between rounded-xl bg-amber-50 p-2.5 text-xs font-bold text-amber-700">
                  <span>أسئلة معلّمة للمراجعة:</span>
                  <span className="font-black">{markedForReviewCount}</span>
                </div>
              )}
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={onConfirmSubmit}
                disabled={isSaving}
                className="flex-1 rounded-xl bg-indigo-600 py-3 text-sm font-black text-white hover:bg-indigo-700 shadow-sm"
              >
                نعم، قم بالتسليم
              </button>
              <button
                type="button"
                onClick={onCloseSubmitModal}
                className="flex-1 rounded-xl border border-slate-200 bg-slate-100 py-3 text-sm font-black text-slate-700 hover:bg-slate-200"
              >
                العودة للحل
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
