import { AlertTriangle, CheckCircle2, ExternalLink, X } from 'lucide-react';
import type { CourseSummary, TaxonomyCore } from '../api/content-types';
import type { RejectionTarget } from '../utils/contentAdminHelpers';

interface CoursePreviewModalProps {
  previewCourse: CourseSummary;
  taxonomy: TaxonomyCore;
  getCourseReadinessMeta: (course: CourseSummary) => {
    isReady: boolean;
    label: string;
    className: string;
    issues: string[];
  };
  onClose: () => void;
}

export function CoursePreviewModal({
  previewCourse,
  taxonomy,
  getCourseReadinessMeta,
  onClose,
}: CoursePreviewModalProps) {
  const rMeta = getCourseReadinessMeta(previewCourse);
  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      dir="rtl"
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-4">
          <div>
            <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-black text-emerald-700">
              معاينة الدورة (LMS)
            </span>
            <h3 className="mt-2 text-xl font-black text-gray-900">{previewCourse.title}</h3>
            <p className="mt-1 text-xs text-gray-500">ملخص جاهزية الدورة وما يظهر للطالب والزائر.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-gray-100 p-2 text-gray-500 hover:bg-gray-200 cursor-pointer"
            aria-label="إغلاق المعاينة"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 text-right">
          <div className="rounded-2xl bg-slate-50 p-3.5">
            <div className="text-[11px] font-black text-slate-500">المسار</div>
            <div className="mt-1 text-xs font-black text-slate-900 truncate">
              {taxonomy.paths.find((p) => p.id === previewCourse.pathId)?.name || 'غير محدد'}
            </div>
          </div>
          <div className="rounded-2xl bg-indigo-50 p-3.5">
            <div className="text-[11px] font-black text-indigo-500">المادة</div>
            <div className="mt-1 text-xs font-black text-indigo-900 truncate">
              {taxonomy.subjects.find((s) => s.id === previewCourse.subjectId)?.name || 'غير محدد'}
            </div>
          </div>
          <div className="rounded-2xl bg-emerald-50 p-3.5">
            <div className="text-[11px] font-black text-emerald-500">المستوى</div>
            <div className="mt-1 text-xs font-black text-emerald-900">{previewCourse.level || 'مبتدئ'}</div>
          </div>
          <div className="rounded-2xl bg-amber-50 p-3.5">
            <div className="text-[11px] font-black text-amber-500">المدة</div>
            <div className="mt-1 text-xs font-black text-amber-900">{previewCourse.durationMinutes || 0} دقيقة</div>
          </div>
        </div>

        <div className={`mt-5 rounded-2xl border p-4 text-xs font-medium space-y-2 ${rMeta.className}`}>
          <div className="flex items-center gap-2 font-black text-sm">
            {rMeta.isReady ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            <span>جاهزية العرض: {rMeta.label}</span>
          </div>
          {rMeta.issues.length > 0 ? (
            <ul className="list-disc pr-5 space-y-1">
              {rMeta.issues.map((issue, idx) => (
                <li key={idx}>{issue}</li>
              ))}
            </ul>
          ) : (
            <p>الدورة مستوفية لجميع شروط الظهور والاعتماد ويمكن للطلاب الوصول إليها.</p>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-gray-100">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs font-black text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            إغلاق
          </button>
          <a
            href={`/course-preview/${previewCourse.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-black text-white hover:bg-indigo-700 shadow-sm"
          >
            <ExternalLink size={14} />
            فتح صفحة الدورة كطالب
          </a>
        </div>
      </div>
    </div>
  );
}

interface ContentRejectionDialogProps {
  rejectionTarget: RejectionTarget;
  rejectionNotes: string;
  setRejectionNotes: (value: string) => void;
  rejectionSubmitting: boolean;
  onClose: () => void;
  onSubmit: () => Promise<void>;
}

export function ContentRejectionDialog({
  rejectionTarget,
  rejectionNotes,
  setRejectionNotes,
  rejectionSubmitting,
  onClose,
  onSubmit,
}: ContentRejectionDialogProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="رفض مع ملاحظات المراجعة"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-black text-gray-900">رفض مع ملاحظات المراجعة</h3>
            <p className="mt-1 text-sm font-bold text-gray-500">
              {rejectionTarget.kind === 'question'
                ? rejectionTarget.row.text || rejectionTarget.row.questionCode
                : rejectionTarget.row.title}
            </p>
          </div>
          <button
            type="button"
            disabled={rejectionSubmitting}
            onClick={onClose}
            className="rounded-full bg-gray-100 p-2 text-gray-500 hover:bg-gray-200 disabled:opacity-50"
            aria-label="إغلاق حوار الرفض"
          >
            <X size={18} />
          </button>
        </div>
        <label className="mt-4 block text-sm font-black text-gray-800" htmlFor="content-rejection-notes">
          اشرح المطلوب تعديله للمؤلف
        </label>
        <textarea
          id="content-rejection-notes"
          value={rejectionNotes}
          onChange={(event) => setRejectionNotes(event.target.value)}
          rows={5}
          maxLength={4000}
          autoFocus
          placeholder="مثال: راجع صياغة العنوان وأضف الأهداف التعليمية قبل إعادة الإرسال."
          className="mt-2 w-full rounded-2xl border border-gray-200 p-3 text-sm font-bold text-gray-800 outline-none focus:border-rose-300 focus:ring-2 focus:ring-rose-100"
        />
        <p className="mt-2 text-xs font-bold text-gray-400">
          الملاحظات إلزامية، وتصل المؤلف في إشعار داخل المنصة وتبقى ظاهرة له عند فتح العنصر.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={rejectionSubmitting}
            onClick={onClose}
            className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs font-black text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={rejectionSubmitting || !rejectionNotes.trim()}
            onClick={() => void onSubmit()}
            className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {rejectionSubmitting ? 'جاري الرفض...' : 'تأكيد الرفض'}
          </button>
        </div>
      </div>
    </div>
  );
}
