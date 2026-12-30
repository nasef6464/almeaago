import { matchesSupportAssessment, type TeacherSupportGroup } from '../utils/teacherSupportGroup';
import { lazy, Suspense, useEffect, useState } from 'react';
import { SchoolDraftEditDialog } from './SchoolDraftEditDialog';
import { assessmentClient } from '../../assessment/api/assessment-client';
import type { AssessmentPage, AssessmentSummary, AssessmentWorkflowStatus } from '../../assessment/api/assessment-types';

const TeacherWorksheetDialog=lazy(()=>import('./TeacherWorksheetDialog').then(module=>({default:module.TeacherWorksheetDialog})));

const workflowLabels: Record<AssessmentWorkflowStatus, string> = {
  draft: 'مسودة',
  pending_review: 'قيد المراجعة',
  approved: 'معتمد',
  rejected: 'مرفوض',
  archived: 'مؤرشف',
};

type Props = { schoolId?: string; onPublish: (exam: AssessmentSummary) => void; onAnalyze?: (exam: AssessmentSummary) => void; onAssign?: (exam: AssessmentSummary) => void; supportGroup?: TeacherSupportGroup; teacherAssignments?: Array<{classId?:string; subjectId?:string|null}>; onAssignGroup?: (exam: AssessmentSummary) => void };

export function TeacherOwnedAssessments({ schoolId, onPublish, onAnalyze, onAssign, supportGroup, teacherAssignments=[], onAssignGroup }: Props) {
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<AssessmentPage>();
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState<AssessmentSummary>();
  const [worksheet,setWorksheet]=useState<AssessmentSummary>();
  useEffect(() => {setEditing(undefined);setWorksheet(undefined)}, [schoolId]);

  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    setError(false);
    assessmentClient.list({ ownedByMe: true, limit: 20, page }, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult(data); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [page, retry]);

  return (
    <section aria-labelledby="teacher-owned-assessments-title" className="rounded-2xl border border-indigo-100 bg-white p-4 text-sm">
      {worksheet&&schoolId&&worksheet.schoolDraftSchoolId===schoolId&&<Suspense fallback={<p role="status">جارٍ فتح معاينة ورقة العمل…</p>}><TeacherWorksheetDialog key={worksheet.id} draft={worksheet} schoolId={schoolId} onClose={()=>setWorksheet(undefined)}/></Suspense>}
      {editing && schoolId && editing.schoolDraftSchoolId === schoolId && <SchoolDraftEditDialog key={editing.id} draft={editing} schoolId={schoolId} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); setRetry(value=>value+1); }} />}
      <h3 id="teacher-owned-assessments-title" className="text-lg font-black text-gray-900">اختباراتي الشخصية</h3>
      <p className="mb-3 text-gray-600">اختباراتك المملوكة لحسابك، منفصلة عن اختبارات المدرسة المختارة.</p>
      {error ? (
        <div role="alert" className="text-rose-700">
          تعذر تحميل اختباراتك الشخصية.{' '}
          <button type="button" className="font-bold underline" onClick={() => setRetry((value) => value + 1)}>حاول مرة أخرى</button>
        </div>
      ) : !result ? (
        <p role="status">جاري تحميل اختباراتك الشخصية…</p>
      ) : (
        <>
          {result.items.length > 0 ? (
            <ul className="divide-y divide-gray-100">
              {result.items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="font-bold text-gray-900">{item.title}</span>
                  <span className="text-gray-700">{item.schoolDraftSchoolId && item.isPublished ? 'منشور للفصول' : workflowLabels[item.workflowStatus] ?? 'الحالة غير متاحة'} · <bdi>{item.code}</bdi></span>
                  {schoolId && item.schoolDraftSchoolId === schoolId && item.isPublished && onAssignGroup && matchesSupportAssessment(supportGroup,item.subjectId,teacherAssignments) && <button type="button" onClick={()=>onAssignGroup(item)} className="rounded-xl bg-indigo-700 px-3 py-2 font-bold text-white">اختيار لمجموعة الدعم</button>}
                  {schoolId && item.schoolDraftSchoolId === schoolId && item.isPublished && onAssign && <button type="button" onClick={()=>onAssign(item)} className="rounded-xl border px-3 py-2 font-bold text-indigo-800">تكليف إضافي</button>}
                  {schoolId && item.schoolDraftSchoolId === schoolId && item.isPublished && onAnalyze && <button type="button" onClick={() => onAnalyze(item)} className="rounded-xl border border-indigo-200 px-3 py-2 font-bold text-indigo-800">تحليل النتائج</button>}
                  {schoolId && item.schoolDraftSchoolId === schoolId && item.workflowStatus === 'draft' && (
                    <div className="flex flex-wrap gap-2">
                      {item.ownerType==='teacher'&&item.kind==='normal'&&!item.isPublished&&item.isVisible===false&&<button type="button" onClick={()=>setWorksheet(item)} className="min-h-10 rounded-xl border px-3 font-bold text-indigo-800">معاينة ورقة عمل</button>}
                      <button type="button" onClick={() => setEditing(item)} className="min-h-10 rounded-xl border px-3 font-bold text-indigo-800">تعديل المسودة</button>
                      <button type="button" onClick={() => onPublish(item)} className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 font-bold text-indigo-800">نشر للفصول</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : <p>لا توجد اختبارات شخصية في هذه الصفحة.</p>}
          {(page > 1 || result.hasMore) && (
            <div className="mt-3 flex gap-3">
              <button type="button" className="font-bold text-indigo-700 disabled:text-gray-400" disabled={page === 1} onClick={() => setPage(page - 1)}>السابق</button>
              <button type="button" className="font-bold text-indigo-700 disabled:text-gray-400" disabled={!result.hasMore} onClick={() => setPage(page + 1)}>التالي</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
