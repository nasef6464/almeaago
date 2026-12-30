import { TrainerCreateQuizModal } from './TrainerCreateQuizModal';
import { TrainerScheduleModal } from './TrainerScheduleModal';
import { FilePlus2, X } from 'lucide-react';
import { useTrainerDashboard } from './TrainerDashboardContext';
import { statusLabel } from './trainerDashboardUtils';
import { TrainerQuestionPreviewModal } from './TrainerQuestionPreviewModal';

export function TrainerDashboardModals() {
  const { previewLoading, submitting, taxonomy, scopedPaths, selectedPathId, setSelectedPathId, selectedSubjectId, setSelectedSubjectId, scopedSubjects, subjectSkills, showCreateCourseModal, setShowCreateCourseModal, courseSkillId, setCourseSkillId, courseFormError, setCourseFormError, newCourseTitle, setNewCourseTitle, newCourseDescription, setNewCourseDescription, newCourseLevel, setNewCourseLevel, newCourseDuration, setNewCourseDuration, handleCreateCourse, previewQuiz, setPreviewQuiz, previewQuestion } = useTrainerDashboard();

  return (
    <>
    {showCreateCourseModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl">
              <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <FilePlus2 className="text-indigo-600" size={18} /> إنشاء دورة تدريبية جديدة
                  </h3>
                  <button type="button" onClick={() => setShowCreateCourseModal(false)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                    <X size={18} />
                  </button>
                </div>
                <form onSubmit={handleCreateCourse} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">عنوان الدورة التدريبية</label>
                    <input
                      type="text"
                      required
                      value={newCourseTitle}
                      onChange={(e) => setNewCourseTitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المسار</label>
                      <select
                        value={selectedPathId}
                        onChange={(e) => setSelectedPathId(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        {scopedPaths.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المادة</label>
                      <select
                        value={selectedSubjectId}
                        onChange={(e) => setSelectedSubjectId(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        {scopedSubjects.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المهارة</label>
                    <select
                      value={courseSkillId}
                      onChange={(e) => {
                        setCourseSkillId(e.target.value);
                        setCourseFormError('');
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                    >
                      <option value="">اختر المهارة المرتبطة بالدورة</option>
                      {subjectSkills.map((skill) => (
                        <option key={skill.id} value={skill.id}>{skill.name}</option>
                      ))}
                    </select>
                  </div>
                  {!taxonomy ? (
                    <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500">جارٍ تحميل المسارات والمواد...</p>
                  ) : null}
                  {courseFormError ? (
                    <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-black text-rose-700">{courseFormError}</p>
                  ) : null}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المستوى</label>
                      <select
                        value={newCourseLevel}
                        onChange={(e) => setNewCourseLevel(e.target.value as typeof newCourseLevel)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        <option value="beginner">مبتدئ</option>
                        <option value="intermediate">متوسط</option>
                        <option value="advanced">متقدم</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المدة (دقائق)</label>
                      <input
                        type="number"
                        min="10"
                        value={newCourseDuration}
                        onChange={(e) => setNewCourseDuration(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">وصف مختصر</label>
                    <textarea
                      rows={2}
                      value={newCourseDescription}
                      onChange={(e) => setNewCourseDescription(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setShowCreateCourseModal(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
                      إلغاء
                    </button>
                    <button type="submit" disabled={submitting} className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50">
                      {submitting ? 'جارٍ الحفظ...' : 'حفظ في الخادم'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

    <TrainerScheduleModal />
    <TrainerCreateQuizModal />

    {previewQuiz && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl">
              <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">{previewQuiz.title}</h3>
                    <span className="text-[11px] font-bold text-slate-500" dir="ltr">
                      {previewQuiz.code} · {statusLabel(previewQuiz.workflowStatus)}
                    </span>
                  </div>
                  <button type="button" onClick={() => setPreviewQuiz(null)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                    <X size={18} />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs font-bold text-slate-700">
                  <div className="rounded-xl bg-slate-50 p-3">عدد الأسئلة: {previewQuiz.questions.length}</div>
                  <div className="rounded-xl bg-slate-50 p-3">درجة النجاح: {previewQuiz.version?.passingScore ?? 60}%</div>
                </div>
                <div className="flex justify-end pt-2">
                  <button type="button" onClick={() => setPreviewQuiz(null)} className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-black text-white">
                    إغلاق
                  </button>
                </div>
              </div>
            </div>
          )}

    {(previewQuestion || previewLoading) && <TrainerQuestionPreviewModal/>}
    </>
  );
}
