import { mapAssessmentSummary } from '../supervisorTestsManagerLogic';
import { TeacherOwnedAssessments } from '../TeacherOwnedAssessments';
import { useSupervisorTestsModel } from './SupervisorTestsContext';

export function SupervisorTestsNotices() {
  const { user, reloadTick, feedback, publicationWarning, publicationWarningRef, assignQuiz, openSchoolPublish, schoolId, roleMode, openResultReport, handleOpenAssign } = useSupervisorTestsModel();

  return (
    <>
      {feedback && !assignQuiz && (
        <div className={`rounded-2xl px-5 py-3 text-xs sm:text-sm font-bold border transition-all ${
          feedback.startsWith('✅') ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          {feedback}
        </div>
      )}

      {publicationWarning && (
        <div ref={publicationWarningRef} tabIndex={-1} role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-xs font-bold text-amber-900 sm:text-sm">
          {publicationWarning}
        </div>
      )}

      {roleMode === 'teacher' && user?.id && (
        <TeacherOwnedAssessments key={`${user.id}:${reloadTick}`} schoolId={schoolId} onPublish={openSchoolPublish} onAnalyze={openResultReport} onAssign={exam=>handleOpenAssign(mapAssessmentSummary(exam))} />
      )}
      {roleMode === 'teacher' && <h3 className="text-lg font-black text-gray-900">اختبارات المدرسة المسندة إليّ</h3>}
    </>
  );
}
