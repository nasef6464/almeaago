import { useEffect, useState, useRef } from 'react';
import { AssessmentHttpError, assessmentClient } from '../../../assessment/api/assessment-client';
import { workflowActionFor } from '../supervisorTestsManagerLogic';
import type { SupervisorTestsScope } from './supervisorTestsTypes';
import type { SupervisorUiState } from './useSupervisorUiState';
import type { AssessmentItem, SchoolPublishExam } from './supervisorTestsTypes';

export type SupervisorWorkflowState = ReturnType<typeof useSupervisorWorkflowState>;

export function useSupervisorWorkflowState(scope: SupervisorTestsScope, ui: SupervisorUiState) {
  const { classes, roleMode, teacherAssignments, schoolListReadOnly, directSchoolDraft } = scope;
  const { setReloadTick, setFeedback, setPublicationWarning, getCsrf } = ui;

  const [workflowBusyId, setWorkflowBusyId] = useState('');

  const [workflowConfirm, setWorkflowConfirm] = useState<AssessmentItem | null>(null);

  const [schoolPublishExam, setSchoolPublishExam] = useState<SchoolPublishExam | null>(null);

  const [schoolPublishClasses, setSchoolPublishClasses] = useState<string[]>([]);

  const [schoolPublishBusy, setSchoolPublishBusy] = useState(false);

  const [schoolPublishError, setSchoolPublishError] = useState('');

  const schoolPublishBusyRef = useRef(false);

  const schoolPublishDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
      const dialog = schoolPublishDialogRef.current;
      if (schoolPublishExam && dialog && !dialog.open) dialog.showModal();
    }, [schoolPublishExam]);

  const [supervisorPublishChoices, setSupervisorPublishChoices] = useState<Array<{ id: string; name: string }>>([]);

  const [supervisorPublishLoading, setSupervisorPublishLoading] = useState(false);

  const schoolPublishOptions = (roleMode === 'teacher'
      ? classes.filter(c => teacherAssignments.some(a => a.classId === c.id && a.subjectId === schoolPublishExam?.subjectId))
      : supervisorPublishChoices)
      .filter((c, index, all) => all.findIndex((x) => x.id === c.id) === index);

  useEffect(() => {
      if (!schoolPublishExam || roleMode !== 'supervisor') return;
      const controller = new AbortController();
      setSupervisorPublishLoading(true);
      assessmentClient.schoolPublicationClasses(schoolPublishExam.id, controller.signal)
        .then(({ classes }) => { if (!controller.signal.aborted) setSupervisorPublishChoices(classes); })
        .catch((err) => { if (!controller.signal.aborted) setSchoolPublishError(err instanceof Error ? err.message : 'تعذر تحميل الفصول المتاحة للنشر.'); })
        .finally(() => { if (!controller.signal.aborted) setSupervisorPublishLoading(false); });
      return () => controller.abort();
    }, [schoolPublishExam, roleMode]);

  const runWorkflowAction = async (quiz: AssessmentItem) => {
      const action = workflowActionFor(quiz.workflowStatus);
      if (!action || workflowBusyId) return;
      if (schoolListReadOnly) {
        setFeedback('تعديل اعتماد اختبارات المدرسة من صلاحيات الإدارة.');
        setWorkflowConfirm(null);
        return;
      }
      setWorkflowBusyId(quiz.id);
      setFeedback('');
      setPublicationWarning('');
      try {
        const csrf = await getCsrf();
        if (!csrf) throw new Error('تعذر التحقق من الجلسة؛ حاول تسجيل الدخول مجددًا.');
        const rev = quiz.revision || 1;
        const result = await assessmentClient.workflow(
          quiz.id,
          rev,
          action.nextStatus,
          action.buttonLabel,
          csrf,
        );
        if (action.publish) {
          try {
            await assessmentClient.publication(quiz.id, result.assessment.revision || rev + 1, true, csrf);
          } catch (err) {
            const reason = err instanceof AssessmentHttpError && err.status >= 400 && err.status < 500
              ? err.message
              : 'تعذّر التحقق من نتيجة طلب النشر. راجع الحالة المحدثة للاختبار.';
            setPublicationWarning(`تم اعتماد «${quiz.title}»، لكن لم يُؤكَّد نشره. ${reason}`);
            setWorkflowConfirm(null);
            setReloadTick((t) => t + 1);
            return;
          }
        }
        setFeedback(`✅ ${action.successText(quiz.title)}`);
        setWorkflowConfirm(null);
        setReloadTick((t) => t + 1);
      } catch (err) {
        setFeedback(err instanceof Error ? err.message : 'تعذر تحديث حالة الاعتماد.');
      } finally {
        setWorkflowBusyId('');
      }
    };

  const workflowStatusBadge = (quiz: AssessmentItem) => {
      const approvedUnpublished = !schoolListReadOnly && quiz.workflowStatus === 'approved' && !quiz.isPublished;
      return (
        <span
          data-testid="workflow-status-badge"
          className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-black border ${
            quiz.workflowStatus === 'approved' && !approvedUnpublished
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : quiz.workflowStatus === 'pending_review' || approvedUnpublished
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : quiz.workflowStatus === 'draft'
                  ? 'bg-slate-50 text-slate-700 border-slate-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {quiz.workflowStatus === 'approved'
            ? (approvedUnpublished ? 'معتمد، غير منشور' : 'معتمد')
            : quiz.workflowStatus === 'pending_review'
              ? 'قيد المراجعة'
              : quiz.workflowStatus === 'draft'
                ? 'مسودة'
                : 'مرفوض'}
        </span>
      );
    };

  const openSchoolPublish = (exam: SchoolPublishExam) => {
      setSchoolPublishExam(exam);
      setSchoolPublishClasses([]);
      setSupervisorPublishChoices([]);
      setSupervisorPublishLoading(roleMode === 'supervisor');
      setSchoolPublishError('');
      setFeedback('');
    };

  const confirmSchoolPublish = async () => {
      if (!schoolPublishExam?.revision || schoolPublishClasses.length === 0 || schoolPublishBusyRef.current) return;
      schoolPublishBusyRef.current = true;
      setSchoolPublishBusy(true);
      setSchoolPublishError('');
      try {
        const csrf = await getCsrf();
        if (!csrf) throw new Error('تعذر التحقق من الجلسة؛ حاول تسجيل الدخول مجددًا.');
        const response = await assessmentClient.publishSchoolDraft(schoolPublishExam.id, schoolPublishExam.revision, schoolPublishClasses, csrf);
        if (!response.published) throw new Error('تعذر تأكيد النشر. راجع حالة الاختبار.');
        setFeedback(`✅ تم نشر «${schoolPublishExam.title}» للفصول المحددة.`);
        setSchoolPublishExam(null);
        setReloadTick(value => value + 1);
      } catch (err) {
        setSchoolPublishError(err instanceof Error ? err.message : 'تعذر تأكيد النشر. راجع حالة الاختبار.');
      } finally {
        schoolPublishBusyRef.current = false;
        setSchoolPublishBusy(false);
      }
    };

  const workflowActionButton = (quiz: AssessmentItem) => {
      if (directSchoolDraft && roleMode === 'supervisor' && quiz.workflowStatus === 'draft' && quiz.accessType === 'private') {
        return <button type="button" onClick={() => openSchoolPublish(quiz)} className="rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[10px] font-black text-indigo-800">نشر للفصول</button>;
      }
      const action = workflowActionFor(quiz.workflowStatus);
      if (!action || schoolListReadOnly) return null;
      return (
        <button
          type="button"
          onClick={() => setWorkflowConfirm(quiz)}
          disabled={workflowBusyId === quiz.id}
          className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[10px] font-black text-indigo-700 transition-colors hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {workflowBusyId === quiz.id ? 'جارٍ التنفيذ…' : action.buttonLabel}
        </button>
      );
    };

  const handleRemindAbsent = async (_quiz: AssessmentItem) => {
      setFeedback('تعذر إرسال التذكير: قائمة الطلاب المتأخرين غير متاحة حاليًا.');
    };

  const exportQuizResultsCSV = (_quiz: AssessmentItem) => {
      setFeedback('تصدير النتائج غير متاح حتى تُربط نتائج الطلاب الحقيقية.');
    };

  return {
    workflowBusyId,
    setWorkflowBusyId,
    workflowConfirm,
    setWorkflowConfirm,
    schoolPublishExam,
    setSchoolPublishExam,
    schoolPublishClasses,
    setSchoolPublishClasses,
    schoolPublishBusy,
    setSchoolPublishBusy,
    schoolPublishError,
    setSchoolPublishError,
    schoolPublishBusyRef,
    schoolPublishDialogRef,
    supervisorPublishChoices,
    setSupervisorPublishChoices,
    supervisorPublishLoading,
    setSupervisorPublishLoading,
    schoolPublishOptions,
    runWorkflowAction,
    workflowStatusBadge,
    openSchoolPublish,
    confirmSchoolPublish,
    workflowActionButton,
    handleRemindAbsent,
    exportQuizResultsCSV,
  };
}
