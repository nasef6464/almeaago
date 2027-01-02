import { Copy, Eye, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useAuth } from '../../../../auth/state/AuthProvider';
import { TruncationNotice } from '../../../../../shared/components/TruncationNotice';
import { WindowedList } from '../../../../../shared/components/WindowedList';
import { useTrainerDashboard } from '../TrainerDashboardContext';

const AssessmentEditorPanel = lazy(() => import('../../../../assessment/components/AssessmentEditorPanel').then(module => ({ default: module.AssessmentEditorPanel })));

export function TrainerQuizzesTab() {
  // Up to 1000 quizzes can be loaded; WindowedList reveals cards in pages
  // instead of mounting every card at once.
  const { showToast, showError, quizzes, quizzesLoading, quizzesTruncated, setShowCreateQuizModal, toggleQuizStatus, handleOpenQuizPreview, handleDeleteQuiz, editingQuiz, setEditingQuiz, taxonomy, trainerScope, canCreateQuiz, loadQuizzes } = useTrainerDashboard();
  const { getCsrfToken } = useAuth();

  if (editingQuiz && taxonomy && trainerScope) {
    const paths = new Set(trainerScope.pathIds);
    const subjects = new Set(trainerScope.subjectIds);
    const allowedSubjects = taxonomy.subjects.filter(s => paths.has(s.pathId) || subjects.has(s.id));
    const allowedPaths = taxonomy.paths.filter(p => paths.has(p.id) || allowedSubjects.some(s => s.pathId === p.id));
    return <Suspense fallback={<div className="p-4"><p role="status">جاري تحميل محرر الاختبار...</p><button type="button" onClick={() => setEditingQuiz(null)}>إلغاء</button></div>}><AssessmentEditorPanel
      key={editingQuiz.id}
      assessmentId={editingQuiz.id}
      taxonomy={{ ...taxonomy, paths: allowedPaths, subjects: allowedSubjects }}
      initialPathId={editingQuiz.pathId}
      initialSubjectId={editingQuiz.subjectId}
      isAdmin={false}
      lockScope={true}
      getCsrfToken={getCsrfToken}
      onCancel={() => setEditingQuiz(null)}
      onSaved={() => { setEditingQuiz(null); loadQuizzes(); }}
    /></Suspense>;
  }

  return (
    <div className="mt-6 space-y-6">
      {quizzesTruncated ? <TruncationNotice shown={quizzes.length} label="الاختبارات" /> : null}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900">اختباراتي وتقييماتي التدريبية</h2>
          <p className="text-xs text-slate-500 mt-0.5">إنشاء الاختبارات وإرسالها للاعتماد ومتابعة حالتها الحقيقية.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateQuizModal(true)}
          disabled={!canCreateQuiz}
          className="flex items-center gap-1.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-xs font-black text-white shadow-sm disabled:opacity-50"
        >
          <Plus size={16} /> إنشاء اختبار / تدريب
        </button>
      </div>

      {quizzesLoading ? (
        <div className="flex items-center justify-center p-10 text-slate-500 text-xs font-bold gap-2">
          <Loader2 size={16} className="animate-spin" /> جارٍ تحميل الاختبارات...
        </div>
      ) : quizzes.length === 0 ? (
        <div className="rounded-3xl border border-slate-100 bg-white p-8 text-center text-xs font-bold text-slate-500">
          لا توجد اختبارات مسجلة لك حتى الآن.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <WindowedList items={quizzes} moreClassName="md:col-span-2 lg:col-span-3">{(quiz) => (
            <div key={quiz.id} className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-black text-indigo-700">
                      {quiz.kind === 'mock' ? 'محاكي' : quiz.normalMode === 'practice' ? 'تدريب' : 'اختبار'}
                    </span>
                    {quiz.workflowStatus === 'approved' ? (
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black text-emerald-700 border border-emerald-100">
                        معتمد
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleQuizStatus(quiz)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-black border transition-colors ${
                          quiz.workflowStatus === 'rejected'
                            ? 'bg-rose-50 text-rose-700 border-rose-100 hover:bg-rose-100'
                            : quiz.workflowStatus === 'pending_review'
                              ? 'bg-amber-50 text-amber-700 border-amber-100 hover:bg-amber-100'
                              : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {quiz.workflowStatus === 'rejected'
                          ? 'مرفوض (إعادة للمراجعة)'
                          : quiz.workflowStatus === 'pending_review'
                            ? 'قيد المراجعة (سحب)'
                            : 'مسودة (إرسال للمراجعة)'}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    {taxonomy && trainerScope && !quiz.schoolDraftSchoolId && ['draft', 'rejected'].includes(quiz.workflowStatus) && (
                      <button type="button" aria-label={'تعديل ' + quiz.title}
                        onClick={() => setEditingQuiz(quiz)} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg">
                        <Pencil size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const value = quiz.code || quiz.title;
                        if (!navigator.clipboard?.writeText) {
                          showError(null, 'الحافظة غير متاحة في هذا المتصفح.');
                          return;
                        }
                        void navigator.clipboard
                          .writeText(value)
                          .then(() => showToast(`✅ تم نسخ رمز الاختبار "${value}"`))
                          .catch(() => showError(null, 'تعذر نسخ رمز الاختبار إلى الحافظة.'));
                      }}
                      className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                      title="نسخ رمز الاختبار"
                    >
                      <Copy size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenQuizPreview(quiz.id)}
                      className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg transition-colors"
                      title="معاينة الاختبار"
                    >
                      <Eye size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteQuiz(quiz)}
                      className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                      title="حذف"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <h3 className="mt-3 font-black text-slate-900 text-sm leading-snug">{quiz.title}</h3>
                <p className="text-xs text-slate-500 font-bold mt-1" dir="ltr">
                  {quiz.code} · الإصدار {quiz.currentVersion}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] font-bold text-slate-500">
                <span>{quiz.isPublished ? 'منشور للطلاب' : quiz.workflowStatus === 'approved' ? 'معتمد — النشر بيد الإدارة' : 'غير منشور'}</span>
                <span>المراجعة #{quiz.revision}</span>
              </div>
            </div>
          )}</WindowedList>
        </div>
      )}
    </div>
  );
}
