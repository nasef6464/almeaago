import { AlertCircle, ArrowRight, CheckCircle2, ChevronLeft, Loader2, ShoppingCart } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { CourseAssessmentList } from '../components/CourseAssessmentList';
import { CourseLessonViewport } from '../components/player/CourseLessonViewport';
import { CoursePlayerBottomTabs } from '../components/player/CoursePlayerBottomTabs';
import { CoursePlayerHeader } from '../components/player/CoursePlayerHeader';
import { CourseSyllabusSidebar } from '../components/player/CourseSyllabusSidebar';
import { progressLabel, useCourseLearning, type InteractiveVideoQuestion } from './useCourseLearning';

export type { InteractiveVideoQuestion };

export function CourseLearningPage() {
  const { user, loading } = useAuth();
  return <CourseLearningWorkspace key={JSON.stringify([loading, user?.id || '', user?.roles || []])} />;
}

function CourseLearningWorkspace() {
  const {
    courseId,
    navigate,
    user,
    authLoading,
    getCsrfToken,
    canTrack,
    course,
    loadedCourseId,
    courseError,
    lessonId,
    lessonLoading,
    setLessonRetry,
    loading,
    saving,
    notice,
    playbackSave,
    error,
    isDarkMode,
    setIsDarkMode,
    isSidebarOpen,
    setIsSidebarOpen,
    expandedModules,
    setExpandedModules,
    videoRef,
    lessons,
    selectedSummary,
    selectedIndex,
    previousLesson,
    nextLesson,
    bottomTab,
    setBottomTab,
    selectedScope,
    activeDetail,
    activeProgress,
    parsedMeetingInfo,
    courseFilesList,
    completedLessonIds,
    completedLessonsCount,
    completionPercent,
    interactiveQuestions,
    checkpointDecodeError,
    answeredQuestionIds,
    answeredIds,
    recordAnswer,
    gradeQuestion,
    loadingAnswers,
    localOnly,
    requiredVideoQuestionIds,
    unansweredRequiredVideoQuestionIds,
    lessonTextDescription,
    playerQuestions,
    persistVideoPosition,
    onTimeUpdate,
    complete,
    selectLesson,
  } = useCourseLearning();

  if (authLoading || loading || (loadedCourseId !== courseId && !courseError)) {
    return (
      <div data-testid="course-loading" className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <Loader2 className="w-12 h-12 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (courseError) {
    return (
      <main dir="rtl" className="min-h-screen flex flex-col items-center justify-center bg-gray-50 p-4 text-center">
        <div className="max-w-md rounded-3xl border border-amber-100 bg-white p-8 shadow-sm">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <AlertCircle size={32} />
          </div>
          <h1 className="mb-3 text-xl sm:text-2xl font-black leading-tight text-gray-900">لم نتمكن من فتح الدورة</h1>
          <p className="mb-6 text-sm leading-7 text-gray-500">{courseError}</p>
          <button
            type="button"
            onClick={() => window.history.back()}
            className="w-full rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-black text-white hover:bg-indigo-700 sm:w-auto"
          >
            العودة للخلف
          </button>
        </div>
      </main>
    );
  }

  if (!course || loadedCourseId !== courseId) {
    return (
      <main dir="rtl" className="min-h-screen flex flex-col items-center justify-center bg-gray-50 p-4 text-center">
        <h1 className="text-xl sm:text-2xl font-bold text-gray-800 mb-4 leading-tight">الدورة غير متاحة حاليًا</h1>
        <button
          type="button"
          onClick={() => window.history.back()}
          className="bg-indigo-600 text-white px-6 py-2 rounded-lg font-bold w-full sm:w-auto"
        >
          العودة للخلف
        </button>
      </main>
    );
  }

  const totalLessons = lessons.length;
  const currentNumber = selectedIndex >= 0 ? selectedIndex + 1 : 0;
  const lockedCurrent =
    (selectedSummary?.isLocked || selectedSummary?.commerceLocked) && !selectedSummary?.isPreview;

  return (
    <main
      dir="rtl"
      data-testid="legacy-course-player"
      className={`h-dvh flex flex-col overflow-hidden w-full max-w-full transition-colors duration-300 ${
        isDarkMode ? 'bg-[#0f172a] text-slate-100' : 'bg-[#f6f8fc] text-slate-900'
      }`}
    >
      <CoursePlayerHeader
        courseTitle={course.title}
        currentNumber={currentNumber}
        totalLessons={totalLessons}
        isDarkMode={isDarkMode}
        isSidebarOpen={isSidebarOpen}
        onBack={() => (courseId ? navigate(`/course/${courseId}`) : navigate('/learning'))}
        onToggleDarkMode={() => setIsDarkMode((value) => !value)}
        onToggleSidebar={() => setIsSidebarOpen((value) => !value)}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden relative w-full max-w-full">
        {isSidebarOpen ? (
          <button
            type="button"
            aria-label="إغلاق خلفية قائمة الدروس"
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 z-[80] bg-black/40 xl:hidden"
          />
        ) : null}

        <CourseSyllabusSidebar
          course={course}
          lessonId={lessonId}
          activeProgress={activeProgress}
          canTrack={canTrack}
          isDarkMode={isDarkMode}
          isSidebarOpen={isSidebarOpen}
          expandedModules={expandedModules}
          completedLessonIds={completedLessonIds}
          completedLessonsCount={completedLessonsCount}
          completionPercent={completionPercent}
          totalLessons={totalLessons}
          onCloseSidebar={() => setIsSidebarOpen(false)}
          onToggleModule={(moduleId) =>
            setExpandedModules((current) =>
              current.includes(moduleId) ? current.filter((id) => id !== moduleId) : [...current, moduleId],
            )
          }
          onSelectLesson={selectLesson}
        />

        <section data-testid="course-player-scroll" className="flex-1 min-h-0 min-w-0 overflow-y-auto p-2 sm:p-4 lg:p-5 w-full max-w-full overflow-x-hidden">
          <div className="max-w-7xl mx-auto w-full min-w-0 space-y-4 sm:space-y-5">
            <div className={`rounded-2xl border p-4 shadow-sm sm:p-5 ${isDarkMode ? 'border-slate-800 bg-[#1e293b]' : 'border-slate-200 bg-white'}`}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-xs font-medium text-indigo-500">{course.title}</div>
                  <h2 className={`mt-1 text-xl font-bold leading-relaxed sm:text-2xl ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    {activeDetail?.title || selectedSummary?.title || 'اختر درسًا'}
                  </h2>
                  <p className={`mt-1 text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-gray-500'}`}>
                    {canTrack ? progressLabel(activeProgress) : 'وضع المشاهدة'}
                  </p>
                </div>

                {activeProgress?.status === 'completed' ? (
                  <span data-testid="active-lesson-completed" className="inline-flex items-center gap-1 self-start rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-black text-emerald-700">
                    <CheckCircle2 size={15} />
                    مكتمل
                  </span>
                ) : null}
              </div>
            </div>

            {error ? <div className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">{error}</div> : null}
            {notice ? <div className="rounded-xl bg-emerald-50 p-3 font-bold text-emerald-700">{notice}</div> : null}

            {playbackSave?.scope === selectedScope ? (
              playbackSave.status === 'failed' ? (
                <div role="status" className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">
                  تعذّر حفظ موضع المشاهدة.
                </div>
              ) : (
                <div role="status" className="rounded-xl bg-emerald-50 p-3 font-bold text-emerald-700">
                  تم حفظ موضع المشاهدة.
                </div>
              )
            ) : null}

            {!course.access?.allowed ? (
              <div data-testid="course-commerce-lock" className="rounded-2xl border border-amber-100 bg-amber-50 p-4 text-sm font-bold leading-7 text-amber-900">
                <div>
                  {course.access?.configured
                    ? 'هذه الدورة مدفوعة وتحتاج صلاحية وصول فعالة. يمكنك مشاهدة المعاينات المجانية فقط.'
                    : 'سياسة الوصول التجارية لهذه الدورة غير مكتملة؛ تم قفل المحتوى غير المجاني احترازيًا.'}
                </div>
                {course.access?.configured && course.access.reason === 'paid_required' ? (
                  <Link
                    to={course.access.productId ? `/checkout?productId=${encodeURIComponent(course.access.productId)}` : `/checkout?courseId=${encodeURIComponent(courseId)}`}
                    className="mt-3 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 font-black text-slate-950"
                  >
                    <ShoppingCart size={17} />
                    شراء الدورة
                  </Link>
                ) : null}
              </div>
            ) : null}

            {lockedCurrent ? (
              <div className="rounded-2xl border border-amber-100 bg-amber-50 p-5 font-bold text-amber-900">
                {selectedSummary?.commerceLocked
                  ? 'هذا الدرس يحتاج شراءً أو منحة وصول فعالة من Commerce.'
                  : 'هذا الدرس مقفول بسياسة المحتوى الحالية.'}
              </div>
            ) : activeDetail ? (
              <>
                <CourseLessonViewport
                  course={course}
                  courseId={courseId}
                  lessonId={lessonId}
                  activeDetail={activeDetail}
                  activeProgress={activeProgress}
                  selectedScope={selectedScope}
                  userId={user?.id || ''}
                  isDarkMode={isDarkMode}
                  canTrack={canTrack}
                  saving={saving}
                  videoRef={videoRef}
                  loadingAnswers={loadingAnswers}
                  localOnly={localOnly}
                  answeredIds={answeredIds}
                  answeredQuestionIds={answeredQuestionIds}
                  interactiveQuestions={interactiveQuestions}
                  checkpointDecodeError={checkpointDecodeError}
                  requiredVideoQuestionIds={requiredVideoQuestionIds}
                  unansweredRequiredVideoQuestionIds={unansweredRequiredVideoQuestionIds}
                  playerQuestions={playerQuestions}
                  parsedMeetingInfo={parsedMeetingInfo}
                  lessonTextDescription={lessonTextDescription}
                  onTimeUpdate={onTimeUpdate}
                  onPauseVideo={(seconds) => void persistVideoPosition(seconds)}
                  onQuestionAnswered={recordAnswer}
                  gradeQuestion={gradeQuestion}
                  onComplete={() => void complete()}
                />

                {activeDetail.type !== 'quiz' && (
                  <CourseAssessmentList
                    courseId={courseId}
                    pathId={course.pathId || ''}
                    subjectId={course.subjectId || ''}
                    lessonId={lessonId}
                    hideIfEmpty
                    returnTo={`/learning/courses/${encodeURIComponent(courseId)}?lesson=${encodeURIComponent(lessonId)}`}
                  />
                )}

                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  <button
                    type="button"
                    disabled={!previousLesson || ((previousLesson.isLocked || previousLesson.commerceLocked) && !previousLesson.isPreview)}
                    onClick={() => selectLesson(previousLesson)}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold disabled:opacity-50 ${
                      isDarkMode ? 'border-slate-800 bg-[#1e293b] text-slate-200' : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <ArrowRight size={17} />
                    الدرس السابق
                  </button>
                  <button
                    type="button"
                    disabled={!nextLesson || ((nextLesson.isLocked || nextLesson.commerceLocked) && !nextLesson.isPreview)}
                    onClick={() => selectLesson(nextLesson)}
                    className="flex items-center justify-center gap-2 rounded-xl bg-indigo-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
                  >
                    الدرس التالي
                    <ChevronLeft size={17} />
                  </button>
                </div>

                <CoursePlayerBottomTabs
                  bottomTab={bottomTab}
                  onSelectTab={setBottomTab}
                  isDarkMode={isDarkMode}
                  activeDetail={activeDetail}
                  course={course}
                  courseId={courseId}
                  lessonId={lessonId}
                  courseFilesList={courseFilesList}
                  user={user}
                  canTrack={canTrack}
                  completionPercent={completionPercent}
                  completedLessonsCount={completedLessonsCount}
                  totalLessons={totalLessons}
                  getCsrfToken={getCsrfToken}
                />
              </>
            ) : (
              <div
                className={`rounded-2xl border border-dashed p-8 text-center font-bold ${
                  isDarkMode ? 'border-slate-700 bg-[#1e293b] text-slate-400' : 'border-slate-200 bg-white text-gray-500'
                }`}
              >
                <p>{lessonLoading ? 'جاري تحميل الدرس...' : error ? 'لم يُحمّل هذا الدرس. يمكنك إعادة المحاولة.' : 'اختر درسًا متاحًا.'}</p>
                {!lessonLoading && error && selectedSummary ? (
                  <button
                    type="button"
                    onClick={() => setLessonRetry((value) => value + 1)}
                    className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-black text-white"
                  >
                    إعادة محاولة تحميل الدرس
                  </button>
                ) : null}
              </div>
            )}

            {canTrack && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <Link to="/review" className="inline-flex items-center gap-1 text-sm font-black text-indigo-600">
                  المراجعة الذكية <ChevronLeft size={16} />
                </Link>
                <Link to="/plan" className="text-sm font-black text-amber-600">
                  خطة الدراسة
                </Link>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
