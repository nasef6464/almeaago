import { Check, Eye, FilePlus2, Loader2, Video, X } from 'lucide-react';
import { useTrainerDashboard } from './TrainerDashboardContext';
import { statusLabel } from './trainerDashboardUtils';

export function TrainerDashboardModals() {
  const { previewLoading, submitting, taxonomy, scopedPaths, selectedPathId, setSelectedPathId, selectedSubjectId, setSelectedSubjectId, scopedSubjects, subjectSkills, showCreateCourseModal, setShowCreateCourseModal, courseSkillId, setCourseSkillId, courseFormError, setCourseFormError, newCourseTitle, setNewCourseTitle, newCourseDescription, setNewCourseDescription, newCourseLevel, setNewCourseLevel, newCourseDuration, setNewCourseDuration, handleCreateCourse, showScheduleLiveModal, setShowScheduleLiveModal, sessionPathId, setSessionPathId, sessionSubjectId, setSessionSubjectId, sessionSkillId, setSessionSkillId, sessionFormError, setSessionFormError, sessionSubjects, sessionSkills, newSessionTitle, setNewSessionTitle, newSessionType, setNewSessionType, newSessionMeetingUrl, setNewSessionMeetingUrl, newSessionMeetingAt, setNewSessionMeetingAt, newSessionDuration, setNewSessionDuration, handleScheduleLiveSession, previewQuiz, setPreviewQuiz, quizFormError, showCreateQuizModal, setShowCreateQuizModal, newQuizTitle, setNewQuizTitle, newQuizKind, setNewQuizKind, newQuizPassingScore, setNewQuizPassingScore, newQuizTimeMinutes, setNewQuizTimeMinutes, handleCreateQuiz, previewQuestion, setPreviewQuestion, showCreateQuestionModal, setShowCreateQuestionModal, newQuestionText, setNewQuestionText, newQuestionDifficulty, setNewQuestionDifficulty, newQuestionSkillId, setNewQuestionSkillId, newQuestionOptions, setNewQuestionOptions, newQuestionCorrectIdx, setNewQuestionCorrectIdx, newQuestionExplanation, setNewQuestionExplanation, handleCreateQuestion } = useTrainerDashboard();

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

    {showScheduleLiveModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl">
              <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <Video className="text-amber-500" size={18} /> جدولة لقاء تدريبي حي
                  </h3>
                  <button type="button" onClick={() => setShowScheduleLiveModal(false)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                    <X size={18} />
                  </button>
                </div>
                <form onSubmit={handleScheduleLiveSession} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">عنوان اللقاء</label>
                    <input
                      type="text"
                      required
                      value={newSessionTitle}
                      onChange={(e) => setNewSessionTitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المسار</label>
                      <select
                        value={sessionPathId}
                        onChange={(e) => {
                          setSessionPathId(e.target.value);
                          setSessionSubjectId('');
                          setSessionFormError('');
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        {scopedPaths.length === 0 ? <option value="">لا توجد مسارات متاحة</option> : null}
                        {scopedPaths.map((path) => (
                          <option key={path.id} value={path.id}>{path.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المادة</label>
                      <select
                        value={sessionSubjectId}
                        onChange={(e) => {
                          setSessionSubjectId(e.target.value);
                          setSessionSkillId('');
                          setSessionFormError('');
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        {sessionSubjects.length === 0 ? <option value="">لا توجد مواد متاحة</option> : null}
                        {sessionSubjects.map((subject) => (
                          <option key={subject.id} value={subject.id}>{subject.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المهارة</label>
                    <select
                      value={sessionSkillId}
                      onChange={(e) => {
                        setSessionSkillId(e.target.value);
                        setSessionFormError('');
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                    >
                      <option value="">اختر المهارة المرتبطة باللقاء</option>
                      {sessionSkills.map((skill) => (
                        <option key={skill.id} value={skill.id}>{skill.name}</option>
                      ))}
                    </select>
                  </div>
                  {!taxonomy ? (
                    <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500">جارٍ تحميل المسارات والمواد...</p>
                  ) : null}
                  {sessionFormError ? (
                    <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-black text-rose-700">{sessionFormError}</p>
                  ) : null}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المنصة</label>
                      <select
                        value={newSessionType}
                        onChange={(e) => setNewSessionType(e.target.value as typeof newSessionType)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        <option value="zoom">Zoom</option>
                        <option value="google_meet">Google Meet</option>
                        <option value="teams">Microsoft Teams</option>
                        <option value="live_youtube">YouTube Live</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المدة (دقائق)</label>
                      <input
                        type="number"
                        min="15"
                        value={newSessionDuration}
                        onChange={(e) => setNewSessionDuration(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">الموعد</label>
                      <input
                        type="datetime-local"
                        value={newSessionMeetingAt}
                        onChange={(e) => setNewSessionMeetingAt(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">رابط البث (اختياري)</label>
                      <input
                        type="url"
                        value={newSessionMeetingUrl}
                        onChange={(e) => setNewSessionMeetingUrl(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                        dir="ltr"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setShowScheduleLiveModal(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
                      إلغاء
                    </button>
                    <button type="submit" disabled={submitting} className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-black text-white hover:bg-amber-600 disabled:opacity-50">
                      {submitting ? 'جارٍ الحفظ...' : 'تأكيد الجدولة'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

    {showCreateQuizModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl">
              <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-base font-black text-slate-900">إنشاء اختبار تدريبي جديد</h3>
                  <button type="button" onClick={() => setShowCreateQuizModal(false)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                    <X size={18} />
                  </button>
                </div>
                <form onSubmit={handleCreateQuiz} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">عنوان الاختبار</label>
                    <input
                      type="text"
                      required
                      value={newQuizTitle}
                      onChange={(e) => setNewQuizTitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">النوع</label>
                      <select
                        value={newQuizKind}
                        onChange={(e) => setNewQuizKind(e.target.value as typeof newQuizKind)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        <option value="exam">اختبار</option>
                        <option value="practice">تدريب</option>
                        <option value="mock">محاكي</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">نسبة النجاح %</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={newQuizPassingScore}
                        onChange={(e) => setNewQuizPassingScore(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المدة (دقائق)</label>
                      <input
                        type="number"
                        min="5"
                        value={newQuizTimeMinutes}
                        onChange={(e) => setNewQuizTimeMinutes(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      />
                    </div>
                  </div>
                  {!taxonomy ? (
                    <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500">جارٍ تحميل المسارات والمواد...</p>
                  ) : null}
                  {quizFormError ? (
                    <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-black text-rose-700">{quizFormError}</p>
                  ) : null}
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setShowCreateQuizModal(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
                      إلغاء
                    </button>
                    <button type="submit" disabled={submitting} className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50">
                      {submitting ? 'جارٍ الحفظ...' : 'إنشاء الاختبار'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

    {showCreateQuestionModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto" dir="rtl">
              <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-base font-black text-slate-900">إضافة سؤال جديد</h3>
                  <button type="button" onClick={() => setShowCreateQuestionModal(false)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                    <X size={18} />
                  </button>
                </div>
                <form onSubmit={handleCreateQuestion} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">نص السؤال</label>
                    <textarea
                      rows={2}
                      required
                      value={newQuestionText}
                      onChange={(e) => setNewQuestionText(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المهارة الرئيسية</label>
                      <select
                        value={newQuestionSkillId}
                        onChange={(e) => setNewQuestionSkillId(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        {subjectSkills.map((sk) => (
                          <option key={sk.id} value={sk.id}>{sk.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">الصعوبة</label>
                      <select
                        value={newQuestionDifficulty}
                        onChange={(e) => setNewQuestionDifficulty(e.target.value as typeof newQuestionDifficulty)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        <option value="easy">سهل</option>
                        <option value="medium">متوسط</option>
                        <option value="hard">صعب</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-700">الخيارات الأربعة (حدد الإجابة الصحيحة)</label>
                    {newQuestionOptions.map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="correctOpt"
                          checked={newQuestionCorrectIdx === idx}
                          onChange={() => setNewQuestionCorrectIdx(idx)}
                        />
                        <input
                          type="text"
                          required
                          value={opt}
                          onChange={(e) =>
                            setNewQuestionOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                          }
                          placeholder={`الخيار ${idx + 1}`}
                          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800"
                        />
                      </div>
                    ))}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">الشرح التوضيحي (اختياري)</label>
                    <input
                      type="text"
                      value={newQuestionExplanation}
                      onChange={(e) => setNewQuestionExplanation(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setShowCreateQuestionModal(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
                      إلغاء
                    </button>
                    <button type="submit" disabled={submitting} className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50">
                      {submitting ? 'جارٍ الحفظ...' : 'حفظ السؤال'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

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

    {(previewQuestion || previewLoading) && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl">
              <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                      <Eye size={18} />
                    </span>
                    <div>
                      <h3 className="text-base font-black text-slate-900">معاينة السؤال التدريبي</h3>
                      {previewQuestion && (
                        <span className="text-[10px] text-slate-400 font-bold" dir="ltr">
                          {previewQuestion.questionCode} · v{previewQuestion.currentVersion}
                        </span>
                      )}
                    </div>
                  </div>
                  <button type="button" onClick={() => setPreviewQuestion(null)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                    <X size={18} />
                  </button>
                </div>

                {previewLoading ? (
                  <div className="flex items-center justify-center py-8 text-xs font-bold text-slate-500 gap-2">
                    <Loader2 size={16} className="animate-spin" /> جارٍ جلب خيارات السؤال...
                  </div>
                ) : previewQuestion ? (
                  <>
                    <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                      <p className="text-sm font-black text-slate-900 leading-relaxed">
                        {previewQuestion.version?.text || previewQuestion.text || previewQuestion.questionCode}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-black text-slate-700">خيارات الإجابة:</div>
                      {previewQuestion.options && previewQuestion.options.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-bold">
                          {previewQuestion.options.map((opt) => {
                            const isCorrect =
                              previewQuestion.version?.correctOptionIndex !== null &&
                              previewQuestion.version?.correctOptionIndex !== undefined &&
                              opt.index === previewQuestion.version.correctOptionIndex;
                            return (
                              <div
                                key={opt.index}
                                className={`rounded-xl border p-2.5 flex items-center justify-between ${
                                  isCorrect
                                    ? 'border-emerald-300 bg-emerald-50/70 text-emerald-800'
                                    : 'border-slate-200 bg-white text-slate-700'
                                }`}
                              >
                                <span>{opt.text}</span>
                                {isCorrect && <Check size={14} className="text-emerald-600 shrink-0" />}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500 font-bold">لا توجد خيارات نصية مسجلة لهذا السؤال.</p>
                      )}
                    </div>

                    {previewQuestion.version?.explanation && (
                      <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3 text-xs text-indigo-900 font-bold">
                        الشرح: {previewQuestion.version.explanation}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-black text-slate-700">
                        {statusLabel(previewQuestion.workflowStatus)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreviewQuestion(null)}
                        className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-black text-white hover:bg-slate-800"
                      >
                        إغلاق المعاينة
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          )}
    </>
  );
}
