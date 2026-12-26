import type { TaxonomyCore } from '../api/content-types';
import { AssessmentEditorPanel } from '../../assessment/components/AssessmentEditorPanel';
import type { CourseAssessmentAuthoring } from '../hooks/useCourseAssessmentAuthoring';

export type CourseAssessmentAuthoringContext = { actorId: string; isAdmin: boolean; taxonomy: TaxonomyCore };
const statuses = { draft: 'مسودة', pending_review: 'بانتظار المراجعة', approved: 'معتمد', rejected: 'مرفوض', archived: 'مؤرشف' };

export function CourseAssessmentAuthoringEditor({ author, model, pathId, subjectId, getCsrfToken }: { author: CourseAssessmentAuthoringContext; model: CourseAssessmentAuthoring; pathId: string; subjectId: string; getCsrfToken(): Promise<string> }) {
  if (!model.editing) return null;
  return <AssessmentEditorPanel key={model.editing.id || model.editing.mode} assessmentId={model.editing.id} embedded taxonomy={author.taxonomy} isAdmin={author.isAdmin} initialPathId={pathId} initialSubjectId={subjectId} initialCode={model.editing.retryCode} lockCode={Boolean(model.editing.retryCode)} initialNormalMode={model.editing.mode} initialAccessType="course_only" lockScope getCsrfToken={getCsrfToken} onCancel={model.cancel} onSaved={model.finish} onPersisted={model.remember} onUncertainCreate={model.uncertain} />;
}
export function CourseAssessmentAuthoringActions({ model, lessonId, validLesson, disabled, onSelect }: { model: CourseAssessmentAuthoring; lessonId: string; validLesson: boolean; disabled: boolean; onSelect(id: string, lessonId: string): void }) {
  if (!model.receipt) return <div className="flex flex-wrap gap-2">
    <button type="button" disabled={disabled || !validLesson} onClick={() => model.begin('practice', lessonId)} className="rounded-xl border px-3 py-2 font-bold disabled:opacity-50">إنشاء تدريب جديد</button>
    <button type="button" disabled={disabled || !validLesson} onClick={() => model.begin('exam', lessonId)} className="rounded-xl border px-3 py-2 font-bold disabled:opacity-50">إنشاء اختبار جديد</button>
  </div>;
  const item = model.detail;
  return <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
    <p className="font-bold">{item ? item.title || item.version.title : model.receipt.code} — {model.published ? 'منشور ومتاح للربط' : item ? statuses[item.workflowStatus] : 'جاري تأكيد الحفظ'}</p>
    <p>حفظ المحتوى في مركز الاختبارات لا يربطه بالدورة. يلزم نشره ثم تفعيل موضعه.</p>
    {model.absent && <p role="status">لم يعثر المركز على اختبار بهذا الكود في نطاق الدورة. يمكنك إعادة المحاولة بالكود نفسه فقط؛ يمنع الخادم تكرار الكود حتى لو اكتمل الطلب السابق متأخرًا.</p>}
    {model.error && <p role="alert" className="text-red-700">{model.error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={disabled || model.busy} onClick={model.reload} className="rounded-lg border px-3 py-2 font-bold">تحديث حالة الاختبار</button>
      {model.absent && <button type="button" disabled={disabled || model.busy} onClick={model.retrySameCode} className="rounded-lg border px-3 py-2 font-bold">إعادة الإنشاء بالكود نفسه</button>}
      {item && <button type="button" disabled={disabled || model.busy} onClick={model.resume} className="rounded-lg border px-3 py-2 font-bold">متابعة تحرير الاختبار المحفوظ</button>}
      {model.published && <button type="button" disabled={disabled} onClick={() => onSelect(model.published!.id, model.receipt!.lessonId)} className="rounded-lg bg-indigo-600 px-3 py-2 font-bold text-white">اختيار الاختبار المنشور للربط</button>}
      {item && <button type="button" disabled={disabled || model.busy} onClick={model.clear} className="rounded-lg border px-3 py-2">ترك الاختبار محفوظًا في المركز</button>}
    </div>
  </div>;
}
