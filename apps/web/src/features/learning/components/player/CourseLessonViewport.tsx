import { Award, BookOpen, CheckCircle2, Download, ExternalLink, FileText, HelpCircle, Loader2, PauseCircle, PlayCircle, Radio } from 'lucide-react';
import { useLayoutEffect, useRef, type MutableRefObject } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { LearnerCourse, LearnerLessonDetail } from '../../../content/api/content-types';
import type { LessonProgress } from '../../api/learning-client';
import type { InteractiveVideoQuestion } from '../../pages/useCourseLearning';
import { CourseAssessmentList } from '../CourseAssessmentList';
import { LazySharedVideoPlayer, type SharedVideoPlayerHandle } from '../LazySharedVideoPlayer';

interface CourseLessonViewportProps {
  course: LearnerCourse;
  courseId: string;
  lessonId: string;
  activeDetail: LearnerLessonDetail;
  activeProgress: LessonProgress | null;
  selectedScope: string;
  userId: string;
  isDarkMode: boolean;
  canTrack: boolean;
  saving: boolean;
  videoRef: MutableRefObject<SharedVideoPlayerHandle | null>;
  loadingAnswers: boolean;
  localOnly: boolean;
  answeredIds: string[];
  answeredQuestionIds: Set<string>;
  interactiveQuestions: InteractiveVideoQuestion[];
  requiredVideoQuestionIds: string[];
  unansweredRequiredVideoQuestionIds: string[];
  playerQuestions: Array<{
    id: string;
    timestamp: number;
    text: string;
    options: string[];
    correctOptionIndex?: number;
    passage?: string;
    imageUrl?: string;
    imageAssetId?: string;
    imageAlt?: string;
    optionsEmbeddedInImage?: boolean;
    optionAssetIds?: string[];
    pathCode?: string;
    learnerPresentation?: import('../../../../shared/questionPresentation').LearnerQuestionPresentation;
    mustPass: boolean;
    actionOnFail: 'continue' | 'rewatch';
    rewatchTimestamp: number;
  }>;
  parsedMeetingInfo: { meetingUrl?: string } | null;
  lessonTextDescription: string;
  onTimeUpdate: (currentTime: number) => void;
  onPauseVideo: (seconds: number) => void;
  gradeQuestion: (questionId: string, selectedOptionIndex?: number) => Promise<{ correct: boolean; completed: boolean }>;
  onQuestionAnswered: (questionId: string, isCorrect: boolean, allAnsweredIds: string[]) => void;
  onComplete: () => void;
}

export function CourseLessonViewport({
  course,
  courseId,
  lessonId,
  activeDetail,
  activeProgress,
  selectedScope,
  userId,
  isDarkMode,
  canTrack,
  saving,
  videoRef,
  loadingAnswers,
  localOnly,
  answeredIds,
  answeredQuestionIds,
  interactiveQuestions,
  requiredVideoQuestionIds,
  unansweredRequiredVideoQuestionIds,
  playerQuestions,
  parsedMeetingInfo,
  lessonTextDescription,
  onTimeUpdate,
  onPauseVideo,
  gradeQuestion,
  onQuestionAnswered,
  onComplete,
}: CourseLessonViewportProps) {
  const location = useLocation();
  const returnParams = new URLSearchParams(location.search);
  returnParams.set('learn', '1');
  returnParams.set('lesson', lessonId);
  const protectedCheckpointLoginUrl = userId ? undefined : `/login?returnTo=${encodeURIComponent(location.pathname + '?' + returnParams.toString() + location.hash)}`;
  const videoStageRef = useRef<HTMLDivElement>(null);
  const hasVideo = activeDetail.type === 'video' && Boolean(activeDetail.videoUrl);

  useLayoutEffect(() => {
    const stage = videoStageRef.current;
    const scrollArea = stage?.closest<HTMLElement>('[data-testid="course-player-scroll"]');
    if (!hasVideo || !stage || !scrollArea) return;

    // Fit the video into the actual remaining viewport, not a fixed estimate
    // of the title, access warning and progress notices. Keep sizing stable
    // while scrolling to the lesson notes or activities.
    const resize = () => {
      const viewport = window.visualViewport;
      const bottom = Math.min(
        scrollArea.getBoundingClientRect().bottom,
        viewport ? viewport.height + viewport.offsetTop : window.innerHeight,
      );
      const topAtStart = stage.getBoundingClientRect().top + scrollArea.scrollTop;
      // On exceptionally short windows keep controls usable; scrolling is
      // preferable to collapsing the video to zero height.
      const availableHeight = Math.max(120, Math.floor(bottom - topAtStart - 2));
      const maxWidth = `${Math.floor(availableHeight * 16 / 9)}px`;
      if (stage.style.maxWidth !== maxWidth) stage.style.maxWidth = maxWidth;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(scrollArea);
    const content = stage.parentElement?.parentElement;
    if (content) observer.observe(content);
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
      stage.style.removeProperty('max-width');
    };
  }, [hasVideo, activeDetail.id]);

  return (
    <>
      {localOnly ? (
        <p className="mb-2 rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900" role="status">
          تقدّم أسئلة الفيديو متاح على هذا الجهاز. لم تُؤكَّد مزامنته بعد.
        </p>
      ) : null}
      <article className={`overflow-hidden rounded-3xl border shadow-sm ${isDarkMode ? 'border-slate-800 bg-[#1e293b]' : 'border-slate-200 bg-white'}`}>
        <div
          ref={videoStageRef}
          className={`relative w-full ${
            hasVideo
              ? 'mx-auto aspect-video bg-black'
              : isDarkMode
              ? 'min-h-56 sm:min-h-72 flex items-center justify-center bg-slate-900'
              : 'min-h-56 sm:min-h-72 flex items-center justify-center bg-slate-100'
          }`}
        >
          {activeDetail.type === 'video' && activeDetail.videoUrl && loadingAnswers ? (
            <div className="absolute inset-0 grid place-items-center text-sm font-bold text-white" role="status">
              جارٍ تحميل تقدّم أسئلة الفيديو…
            </div>
          ) : activeDetail.type === 'video' && activeDetail.videoUrl ? (
            <LazySharedVideoPlayer
              key={`${userId || 'guest'}:${selectedScope}:${activeDetail.videoUrl}`}
              ref={videoRef}
              url={activeDetail.videoUrl}
              title={activeDetail.title}
              locale="ar"
              initialPositionSeconds={activeProgress?.positionSeconds || 0}
              initialAnsweredQuestionIds={answeredIds}
              interactiveQuestions={playerQuestions}
              requireControllable={interactiveQuestions.some((question) => question.mustPass)}
              onTimeUpdate={onTimeUpdate}
              onPause={onPauseVideo}
              onQuestionAnswered={onQuestionAnswered}
              gradeQuestion={gradeQuestion}
              protectedCheckpointLoginUrl={protectedCheckpointLoginUrl}
            />
          ) : activeDetail.type === 'video' ? (
            <div className="max-w-xl p-8 text-center text-white">
              <PlayCircle className="mx-auto text-indigo-300" size={54} />
              <h3 className="mt-4 text-lg font-black">لم يتم إرفاق رابط فيديو</h3>
              <p className="mt-2 text-sm font-bold leading-7 text-slate-300">
                يرجى التواصل مع إدارة المسار أو المدرب لإضافة محتوى الفيديو المعتمد لهذا الدرس.
              </p>
            </div>
          ) : activeDetail.type === 'quiz' ? (
            <div className="p-8 text-center max-w-lg mx-auto">
              <div className="w-16 h-16 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto mb-4 border border-amber-500/20">
                <Award size={36} />
              </div>
              <span className="inline-block px-3 py-1 rounded-full bg-amber-500/10 text-amber-500 text-xs font-black mb-2">
                اختبار تقييمي معتمد
              </span>
              <h3 className={`text-xl font-black mb-2 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>{activeDetail.title}</h3>
              <p className={`text-xs font-bold leading-6 mb-6 ${isDarkMode ? 'text-slate-400' : 'text-gray-500'}`}>
                {activeDetail.description || 'اختبار لقياس فهم واستيعاب المهارات المستهدفة في هذه الوحدة من الدورة.'}
              </p>
              <CourseAssessmentList
                courseId={courseId}
                pathId={course.pathId || ''}
                subjectId={course.subjectId || ''}
                lessonId={lessonId}
                returnTo={`/learning/courses/${encodeURIComponent(courseId)}?lesson=${encodeURIComponent(lessonId)}`}
              />
            </div>
          ) : ['live_youtube', 'zoom', 'google_meet', 'teams'].includes(activeDetail.type) ? (
            <div className="p-8 text-center max-w-lg mx-auto">
              <div className="w-16 h-16 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto mb-4 border border-rose-500/20">
                <Radio size={36} className="animate-pulse" />
              </div>
              <span className="inline-block px-3 py-1 rounded-full bg-rose-500/10 text-rose-500 text-xs font-black mb-2">
                بث تدريبي تفاعلي مباشر
              </span>
              <h3 className={`text-xl font-black mb-2 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>{activeDetail.title}</h3>
              <p className={`text-xs font-bold leading-6 mb-6 ${isDarkMode ? 'text-slate-400' : 'text-gray-500'}`}>
                {activeDetail.description || 'جلسة تدريب وبث مباشر مع المدرب لمناقشة المسائل والشروحات التفاعلية.'}
              </p>
              {parsedMeetingInfo?.meetingUrl ? (
                <a
                  href={parsedMeetingInfo.meetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-600 hover:bg-rose-700 px-6 py-3 text-sm font-black text-white shadow-md transition"
                >
                  الانضمام للبث المباشر
                  <ExternalLink size={17} />
                </a>
              ) : (
                <div className="text-xs font-bold text-slate-400">سيتم إتاحة رابط الاجتماع قبل موعد البث بدقائق.</div>
              )}
            </div>
          ) : activeDetail.type === 'file' ? (
            <div className="p-8 text-center max-w-lg mx-auto">
              <div className="w-16 h-16 rounded-2xl bg-blue-500/10 text-blue-500 flex items-center justify-center mx-auto mb-4 border border-blue-500/20">
                <FileText size={36} />
              </div>
              <span className="inline-block px-3 py-1 rounded-full bg-blue-500/10 text-blue-500 text-xs font-black mb-2">
                مستند / مذكرة تعليمية
              </span>
              <h3 className={`text-xl font-black mb-2 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>{activeDetail.title}</h3>
              <p className={`text-xs font-bold leading-6 mb-6 ${isDarkMode ? 'text-slate-400' : 'text-gray-500'}`}>
                {activeDetail.description || 'مذكرة قابلة للتحميل تحتوي على ملخص شامل للقوانين والتمارين.'}
              </p>
              {activeDetail.videoUrl ? (
                <a
                  href={activeDetail.videoUrl}
                  download
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600 hover:bg-blue-700 px-6 py-3 text-sm font-black text-white shadow-md transition"
                >
                  تحميل الملف المرفق
                  <Download size={17} />
                </a>
              ) : null}
            </div>
          ) : (
            <div className="p-8 text-center">
              <BookOpen className="mx-auto text-indigo-500" size={48} />
              <div className={`mt-3 text-sm font-black ${isDarkMode ? 'text-slate-300' : 'text-gray-600'}`}>
                {activeDetail.title}
              </div>
            </div>
          )}
        </div>

        <div className="p-3 sm:p-6">
          {interactiveQuestions.length > 0 ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-indigo-50/70 p-3.5 text-xs font-bold text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200 border border-indigo-100 dark:border-indigo-900/40">
              <div className="flex items-center gap-2">
                <HelpCircle size={16} className="text-indigo-600 shrink-0" />
                <span>
                  يحتوي هذا الدرس على {interactiveQuestions.length} سؤال تفاعلي ({requiredVideoQuestionIds.length} إلزامي للمتابعة).
                </span>
              </div>
              <span className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-black text-indigo-700 shadow-xs dark:bg-slate-800 dark:text-indigo-300">
                تم إجابة {answeredQuestionIds.size} من {interactiveQuestions.length}
              </span>
            </div>
          ) : null}

          <p className={`text-sm font-medium leading-7 ${isDarkMode ? 'text-slate-300' : 'text-gray-600'}`}>
            {activeDetail.description}
          </p>

          {lessonTextDescription ? (
            <div className={`mt-4 whitespace-pre-wrap rounded-2xl p-4 text-sm leading-8 ${isDarkMode ? 'bg-slate-900 text-slate-200' : 'bg-gray-50 text-gray-800'}`}>
              {lessonTextDescription}
            </div>
          ) : null}

          {canTrack && activeDetail.type === 'video' && activeDetail.videoSource === 'upload' && activeDetail.videoUrl ? (
            <div className={`mt-4 flex items-center gap-2 text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-gray-500'}`}>
              {saving ? <Loader2 size={15} className="animate-spin" /> : <PauseCircle size={15} />}
              موضع الاستئناف يُحفظ دوريًا وعند الإيقاف. تغيير الموضع وحده لا يُكمل الدرس.
            </div>
          ) : null}

          <div className={`mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4 ${isDarkMode ? 'border-slate-800' : 'border-slate-100'}`}>
            <span className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-gray-500'}`}>
              {activeDetail.durationSeconds > 0 ? `مدة مرجعية: ${activeDetail.durationSeconds} ثانية` : 'بدون مدة محددة'}
            </span>
            {canTrack ? (
              <div className="flex flex-col items-end gap-2">
                {activeProgress?.status !== 'completed' && unansweredRequiredVideoQuestionIds.length > 0 ? (
                  <span className="text-xs font-bold text-amber-600 bg-amber-50 rounded-xl px-3 py-1.5 border border-amber-200">
                    يجب إجابة الأسئلة الإلزامية ({unansweredRequiredVideoQuestionIds.length} متبقٍ)
                  </span>
                ) : null}
                <button
                  type="button"
                  disabled={saving || activeProgress?.status === 'completed' || unansweredRequiredVideoQuestionIds.length > 0}
                  onClick={onComplete}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 font-black text-white transition hover:bg-emerald-700 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                >
                  {saving ? <Loader2 size={17} className="animate-spin" /> : <CheckCircle2 size={17} />}
                  تحديد كمكتمل
                </button>
              </div>
            ) : (
              <p className="text-sm leading-6">
                {userId ? (
                  'يمكنك المشاهدة؛ تسجيل الإنجاز يتطلب حساب طالب.'
                ) : (
                  <>
                    سجّل الدخول بحساب طالب لحفظ تقدمك.{' '}
                    <Link className="font-bold text-indigo-600 underline" to={`/login?returnTo=${encodeURIComponent('/course/' + courseId + '?learn=1&lesson=' + lessonId)}`}>
                      تسجيل الدخول
                    </Link>
                  </>
                )}
              </p>
            )}
          </div>
        </div>
      </article>
    </>
  );
}
