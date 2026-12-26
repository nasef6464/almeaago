import type { CourseDetail, CourseModule, TaxonomyCore } from '../api/content-types';
import type { useCourseNewLesson } from '../hooks/useCourseNewLesson';
import { LessonEditorPanel } from './LessonEditorPanel';

type Creation = ReturnType<typeof useCourseNewLesson>;

export function CourseNewLessonEditor({ course, coreTaxonomy, getCsrfToken, creation }: { course: CourseDetail; coreTaxonomy: TaxonomyCore; getCsrfToken(): Promise<string>; creation: Creation }) {
  return <LessonEditorPanel coreTaxonomy={coreTaxonomy} initialPathId={course.pathId} initialSubjectId={course.subjectId} initialSkillIds={course.skillIds} lockScope scopeContext="course" getCsrfToken={getCsrfToken} onCancel={creation.cancel} onSaved={creation.onSaved} onPersisted={creation.onPersisted} onCreateDispatched={creation.onCreateDispatched} onCreateRejected={creation.onCreateRejected} onInspectCreation={() => void creation.inspect()} />;
}

export function PendingCourseLesson({ creation, modules, mutating }: { creation: Creation; modules: CourseModule[]; mutating: boolean }) {
  if (!creation.pending) return null;
  const module = modules.find(item => item.id === creation.pending?.moduleId);
  return <section className="mx-4 mt-4 space-y-3 rounded-xl border border-indigo-100 bg-indigo-50 p-4">
    <p className="font-bold">الدرس المحفوظ: {creation.pending.title} • القسم: {module?.title || 'القسم السابق غير متاح'}</p>
    <p className="text-sm">الدرس محفوظ مستقلًا في مركز الدروس. الربط بالقسم خطوة منفصلة؛ لا يعيد إنشاء الدرس.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={mutating} onClick={() => void creation.attach()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">ربط الدرس المحفوظ بالقسم</button>
      <button type="button" disabled={mutating} onClick={creation.dismiss} className="rounded-lg border bg-white px-4 py-2 text-sm font-bold disabled:opacity-50">تركه في مركز الدروس</button>
    </div>
  </section>;
}


export function UncertainCourseLesson({ creation, modules }: { creation: Creation; modules: CourseModule[] }) {
  const attempt = creation.uncertain;
  if (!attempt || creation.pending) return null;
  const module = modules.find(item => item.id === attempt.moduleId);
  return <section className="mx-4 mt-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4" role="status">
    <p className="font-black">نتيجة إنشاء الدرس غير مؤكدة: {attempt.title} • القسم: {module?.title || 'القسم السابق غير متاح'}</p>
    <p className="text-xs">وقت إرسال الطلب: {attempt.startedAt}</p>
    <p className="text-sm">ربما حُفظ الدرس في مركز الدروس قبل انقطاع الاستجابة. تحقق من الدروس المحفوظة قبل إنشاء نسخة أخرى. لا يُعتبر غيابه عن نتائج البحث دليلًا على عدم حفظه.</p>
    <button type="button" disabled={creation.inspection === 'loading' || Boolean(creation.creatingModuleId)} onClick={() => void creation.inspect()} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">فحص الدروس المحفوظة</button>
    {creation.inspection === 'loading' && <p>جارٍ التحقق من مركز الدروس…</p>}
    {creation.inspectionError && <p role="alert" className="text-rose-700">{creation.inspectionError}</p>}
    {creation.inspection === 'done' && !creation.candidates.length && <p>لم يظهر درس مطابق ضمن النتائج المفحوصة. أعد الفحص لاحقًا؛ لن تُعاد محاولة الإنشاء تلقائيًا.</p>}
    {creation.more && <p>لم تُفحص كل النتائج؛ ضيّق البحث في مركز الدروس للتأكد يدويًا.</p>}
    {creation.canAbandon && <div className="space-y-2 rounded-lg border border-amber-300 bg-white p-3">
      <p className="text-sm font-bold">لم يظهر درس مطابق بعد فحص نتائج البحث في نطاق الدورة. قد يكتمل الطلب السابق لاحقًا؛ وبالتالي قد ينتج درس مكرر. ننصح بإعادة البحث في مركز الدروس أولًا.</p>
      <button type="button" onClick={creation.abandonUncertain} className="rounded-lg border border-amber-300 px-4 py-2 text-sm font-bold text-amber-900">أقرّ بالمخاطرة وأترك المحاولة السابقة</button>
      <p className="text-xs">هذا الإجراء يزيل نقطة الاسترداد فقط، ولا يحذف أي درس ولا يعيد إرسال الطلب.</p>
    </div>}
    {creation.candidates.map(lesson => <button key={lesson.id} type="button" onClick={() => void creation.previewCandidate(lesson.id)} className="block w-full rounded-lg border bg-white p-3 text-right">
      معاينة الدرس الموجود: {lesson.title} <span className="block text-xs">{lesson.id} • {lesson.updatedAt}</span>
    </button>)}
    {creation.candidate && <div className="rounded-lg border border-indigo-100 bg-white p-3">
      <p className="font-bold">معاينة الدرس الموجود: {creation.candidate.title}</p>
      <p className="text-sm">{creation.candidate.description}</p>
      <p className="text-xs">المعرف: {creation.candidate.id} • تاريخ الإنشاء: {creation.candidate.createdAt} • الإصدار: {creation.candidate.revision}</p>
      <button type="button" onClick={creation.confirmCandidate} className="mt-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white">هذا هو الدرس الذي أنشأته</button>
    </div>}
  </section>;
}
