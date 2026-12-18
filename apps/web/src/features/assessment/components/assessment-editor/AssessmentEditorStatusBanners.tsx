import { CheckCircle2, AlertCircle } from 'lucide-react';
import { useAssessmentEditorModel } from './AssessmentEditorContext';

export function AssessmentEditorStatusBanners() {
  const { p, detail, isVisible, error, successNotice } = useAssessmentEditorModel();

  return (
    <>
      {detail?.workflowStatus === 'approved' ? (
        <div data-testid="assessment-approved-edit-warning" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold leading-7 text-amber-900">
          {detail.isPublished
            ? (detail.isVisible ? 'الاختبار منشور وظاهر للطلاب.' : 'الاختبار منشور لكنه مخفي عن الطلاب.')
            : 'الاختبار معتمد لكنه غير منشور.'}
          {' '}تعديل المحتوى يتطلب إعادته إلى المسودة أولًا (وسيُلغى النشر)، ثم إعادة اعتماده ونشره. لن يستطيع الطلاب بدء محاولات جديدة أثناء ذلك.
        </div>
      ) : null}
      {error ? (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 font-bold text-rose-800">
          <AlertCircle size={18} /> {error}
        </div>
      ) : null}
      {successNotice ? (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 font-bold text-emerald-800">
          <CheckCircle2 size={18} /> {successNotice}
        </div>
      ) : null}
    </>
  );
}
