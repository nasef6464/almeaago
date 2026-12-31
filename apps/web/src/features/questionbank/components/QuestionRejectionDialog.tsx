import { X } from 'lucide-react';

type RejectionTarget = { ids: string[]; label: string };

type QuestionRejectionDialogProps = {
  rejectionTarget: RejectionTarget;
  rejectionNotes: string;
  rejectionSubmitting: boolean;
  error?: string | null;
  setRejectionTarget: (value: RejectionTarget | null) => void;
  setRejectionNotes: (value: string) => void;
  submitRejection: () => void | Promise<void>;
};

export function QuestionRejectionDialog({
  rejectionTarget,
  rejectionNotes,
  rejectionSubmitting,
  error,
  setRejectionTarget,
  setRejectionNotes,
  submitRejection,
}: QuestionRejectionDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-label="رفض سؤال مع ملاحظات المراجعة">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-black text-gray-900">رفض مع ملاحظات المراجعة</h3>
            <p className="mt-1 text-sm font-bold text-gray-500">{rejectionTarget.label}</p>
          </div>
          <button
            type="button"
            disabled={rejectionSubmitting}
            onClick={() => setRejectionTarget(null)}
            className="rounded-full bg-gray-100 p-2 text-gray-500 hover:bg-gray-200 disabled:opacity-50"
            aria-label="إغلاق حوار الرفض"
          >
            <X size={18} />
          </button>
        </div>
        {error ? (
          <div role="alert" data-testid="question-rejection-dialog-error" className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
            {error}
          </div>
        ) : null}
        <label className="mt-4 block text-sm font-black text-gray-800" htmlFor="question-rejection-notes">
          اشرح المطلوب تعديله للمؤلف
        </label>
        <textarea
          id="question-rejection-notes"
          value={rejectionNotes}
          onChange={(event) => setRejectionNotes(event.target.value)}
          rows={5}
          maxLength={4000}
          autoFocus
          placeholder="مثال: راجع صياغة السؤال ووضّح المطلوب للطالب قبل إعادة الإرسال."
          className="mt-2 w-full rounded-2xl border border-gray-200 p-3 text-sm font-bold text-gray-800 outline-none focus:border-rose-300 focus:ring-2 focus:ring-rose-100"
        />
        <p className="mt-2 text-xs font-bold text-gray-600">الملاحظات إلزامية، وتصل المؤلف في إشعار داخل المنصة وتبقى ظاهرة له عند فتح السؤال.</p>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={rejectionSubmitting}
            onClick={() => setRejectionTarget(null)}
            className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs font-black text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={rejectionSubmitting || !rejectionNotes.trim()}
            onClick={() => void submitRejection()}
            className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {rejectionSubmitting ? 'جاري الرفض...' : 'تأكيد الرفض'}
          </button>
        </div>
      </div>
    </div>
  );
}
