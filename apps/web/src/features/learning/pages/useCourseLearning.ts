import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { contentClient } from '../../content/api/content-client';
import type {
  LearnerCourse,
  LearnerLessonDetail,
  LearnerLessonSummary,
} from '../../content/api/content-types';
import { lessonProgressClient, type LessonProgress } from '../api/learning-client';
import type { SharedVideoPlayerHandle } from '../components/SharedVideoPlayer';
import { useCourseCompletion } from '../useCourseCompletion';
import { useServerCheckpointAnswers } from '../useServerCheckpointAnswers';
import { flattenLessons } from './courseLearningPresentation';

export { flattenLessons, progressLabel } from './courseLearningPresentation';

export interface InteractiveVideoQuestion {
  id: string;
  timestamp: number;
  rewatchTimestamp: number;
  actionOnFail: 'continue' | 'rewatch';
  mustPass: boolean;
  inlineQuestion: {
    text: string;
    options: string[];
    correctOptionIndex?: number;
    passage?: string; imageUrl?: string; imageAssetId?: string; imageAlt?: string; optionsEmbeddedInImage?: boolean; optionAssetIds?: string[]; learnerPresentation?: import('../../../shared/questionPresentation').LearnerQuestionPresentation;
  };
}

export function useCourseLearning() {
  const { courseId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const canTrack = Boolean(user?.roles?.includes('student'));

  const [course, setCourse] = useState<LearnerCourse | null>(null);
  const hasAccessibleLessons = useMemo(() => {
    if (!course) return false;
    const all = flattenLessons(course);
    return all.length > 0 && all.some((l) => (!l.isLocked && !l.commerceLocked) || l.isPreview);
  }, [course]);
  const { completedLessonIds, markCompleted } = useCourseCompletion(
    hasAccessibleLessons ? courseId : '',
    user?.roles?.includes('student') ? user.id : '',
  );

  // Keep the loaded course tied to its route, including during failed transitions.
  const [loadedCourseId, setLoadedCourseId] = useState('');
  const [courseError, setCourseError] = useState('');
  const [lessonId, setLessonId] = useState(searchParams.get('lesson') || '');
  const [detail, setDetail] = useState<LearnerLessonDetail | null>(null);
  const [progress, setProgress] = useState<LessonProgress | null>(null);
  const [loadedScope, setLoadedScope] = useState('');
  const [lessonLoading, setLessonLoading] = useState(false);
  const [lessonRetry, setLessonRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [playbackSave, setPlaybackSave] = useState<{ scope: string; status: 'saved' | 'failed' } | null>(null);
  const [error, setError] = useState('');
  const [isDarkMode, setIsDarkMode] = useState(() => {
    try {
      return localStorage.getItem('course_player_night_mode') === 'true';
    } catch {
      return false;
    }
  });
  // The desktop syllabus is in-flow, while the narrow-screen syllabus is a
  // modal-like overlay. Never carry an implicit desktop open state into it.
  const [isDesktopLayout, setIsDesktopLayout] = useState(() =>
    typeof window === 'undefined' || window.matchMedia('(min-width: 1280px)').matches,
  );
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [narrowSidebarOpen, setNarrowSidebarOpen] = useState(false);
  const isSidebarOpen = isDesktopLayout ? desktopSidebarOpen : narrowSidebarOpen;
  const setIsSidebarOpen = isDesktopLayout ? setDesktopSidebarOpen : setNarrowSidebarOpen;
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1280px)');
    const syncLayout = () => {
      if (!query.matches && document.getElementById('course-player-syllabus')?.contains(document.activeElement)) {
        document.querySelector<HTMLButtonElement>('button[aria-controls="course-player-syllabus"]')?.focus();
      }
      setNarrowSidebarOpen(false);
      setIsDesktopLayout(query.matches);
    };
    query.addEventListener('change', syncLayout);
    // Synchronize if the viewport changed between the initial render and effect.
    syncLayout();
    return () => query.removeEventListener('change', syncLayout);
  }, []);
  const [expandedModules, setExpandedModules] = useState<string[]>([]);

  useEffect(() => {
    if (!isSidebarOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isDesktopLayout) setNarrowSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSidebarOpen, isDesktopLayout]);

  const videoRef = useRef<SharedVideoPlayerHandle | null>(null);
  const lastSaved = useRef(0);

  const lessons = useMemo(() => flattenLessons(course), [course]);
  const selectedSummary = lessons.find((item) => item.id === lessonId) || null;
  const selectedIndex = lessons.findIndex((item) => item.id === lessonId);
  const previousLesson = selectedIndex > 0 ? lessons[selectedIndex - 1] : null;
  const nextLesson = selectedIndex >= 0 ? lessons[selectedIndex + 1] || null : null;

  const [bottomTab, setBottomTab] = useState<'notes' | 'files' | 'qa' | 'assessments' | 'certificate'>('notes');
  const context = useMemo(
    () => ({ contextType: 'course' as const, courseId, topicId: '' }),
    [courseId],
  );
  const selectedScope = `${courseId}:${lessonId}`;
  const selectedScopeRef = useRef(selectedScope);
  selectedScopeRef.current = selectedScope;
  // A canonical lesson can be reused in several courses. Match both context and lesson.
  const activeDetail = loadedScope === selectedScope ? detail : null;
  const activeProgress = loadedScope === selectedScope ? progress : null;

  const parsedMeetingInfo = useMemo(() => {
    if (!activeDetail) return null;
    const isLive = ['live_youtube', 'zoom', 'google_meet', 'teams'].includes(activeDetail.type);
    if (!isLive) return null;
    try {
      const obj = JSON.parse(activeDetail.contentText) as { meetingUrl?: string };
      return obj && typeof obj === 'object' ? obj : null;
    } catch {
      return null;
    }
  }, [activeDetail]);

  const coursePresentation = useMemo(() => {
    if (!course) return {} as Record<string, unknown>;
    try {
      const pres = (course as unknown as { presentation?: unknown }).presentation;
      if (typeof pres === 'string') return JSON.parse(pres) as Record<string, unknown>;
      if (typeof pres === 'object' && pres !== null) return pres as Record<string, unknown>;
    } catch {
      // ignore invalid presentation json
    }
    return {} as Record<string, unknown>;
  }, [course]);

  const courseFilesList = useMemo(() => {
    return Array.isArray(coursePresentation.files) ? (coursePresentation.files as Array<Record<string, unknown>>) : [];
  }, [coursePresentation]);

  const completedLessonsCount = useMemo(() => {
    if (completedLessonIds === null) return null;
    const completed = new Set(completedLessonIds);
    return lessons.filter((lesson) => completed.has(lesson.id)).length;
  }, [lessons, completedLessonIds]);
  const completionPercent =
    completedLessonsCount === null ? null : lessons.length ? Math.round((completedLessonsCount / lessons.length) * 100) : 0;

  const interactiveQuestions = useMemo<InteractiveVideoQuestion[]>(() => {
    if (!activeDetail || activeDetail.type !== 'video' || !activeDetail.contentText) {
      return [];
    }
    try {
      const parsed = JSON.parse(activeDetail.contentText) as { interactiveQuestions?: InteractiveVideoQuestion[] };
      if (Array.isArray(parsed.interactiveQuestions)) {
        return parsed.interactiveQuestions;
      }
    } catch {
      // plain text content
    }
    return [];
  }, [activeDetail]);

  const interactiveQuestionIds = useMemo(() => interactiveQuestions.map(({ id }) => id), [interactiveQuestions]);
  const { answeredQuestionIds, answeredIds, recordAnswer, gradeQuestion, loadingAnswers, localOnly } = useServerCheckpointAnswers({
    accountId: user?.id || '',
    canSync: canTrack,
    kind: 'courses',
    contextId: courseId,
    lessonId,
    revision: activeDetail?.checkpointRevision,
    questionIds: interactiveQuestionIds,
    getCsrfToken,
  });

  const requiredVideoQuestionIds = useMemo(() => {
    if (!activeDetail || activeDetail.type !== 'video') return [];
    return interactiveQuestions.filter((q) => q.mustPass).map((q) => q.id);
  }, [activeDetail, interactiveQuestions]);

  const unansweredRequiredVideoQuestionIds = useMemo(() => {
    if (requiredVideoQuestionIds.length === 0) return [];
    return requiredVideoQuestionIds.filter((id) => !answeredQuestionIds.has(id));
  }, [answeredQuestionIds, requiredVideoQuestionIds]);

  const lessonTextDescription = useMemo(() => {
    if (!activeDetail?.contentText) return '';
    try {
      const parsed = JSON.parse(activeDetail.contentText) as { text?: string };
      if (typeof parsed.text === 'string') return parsed.text;
    } catch {
      return activeDetail.contentText;
    }
    return '';
  }, [activeDetail]);

  const playerQuestions = useMemo(() => {
    return interactiveQuestions.map((q) => ({
      id: q.id,
      timestamp: q.timestamp,
      text: q.inlineQuestion.text,
      options: q.inlineQuestion.options,
      correctOptionIndex: q.inlineQuestion.correctOptionIndex,
      passage: q.inlineQuestion.passage,
      imageUrl: q.inlineQuestion.imageUrl,
      imageAssetId: q.inlineQuestion.imageAssetId, imageAlt: q.inlineQuestion.imageAlt,
      optionsEmbeddedInImage: q.inlineQuestion.optionsEmbeddedInImage, optionAssetIds: q.inlineQuestion.optionAssetIds,
      learnerPresentation: q.inlineQuestion.learnerPresentation,
      mustPass: q.mustPass,
      actionOnFail: q.actionOnFail,
      rewatchTimestamp: q.rewatchTimestamp,
    }));
  }, [interactiveQuestions]);

  useEffect(() => {
    try {
      localStorage.setItem('course_player_night_mode', String(isDarkMode));
    } catch {
      // Browser preference persistence is best-effort presentation state.
    }
  }, [isDarkMode]);

  useEffect(() => {
    if (authLoading) return;
    if (!courseId) {
      setCourseError('معرف الدورة غير صالح.');
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setCourse(null);
    setLoadedCourseId('');
    setCourseError('');
    setError('');
    setDetail(null);
    setProgress(null);
    setLoadedScope('');
    setLessonId(searchParams.get('lesson') || '');

    contentClient
      .learnerCourse(courseId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.course.id.toLowerCase() !== courseId.toLowerCase()) {
          throw new Error('تعذر التحقق من سياق الدورة. أعد المحاولة.');
        }
        const allLessons = result.course.modules.flatMap((module) => module.lessons);
        const requested = searchParams.get('lesson');
        const firstAvailable =
          allLessons.find((item) => item.id === requested && ((!item.isLocked && !item.commerceLocked) || item.isPreview)) ||
          allLessons.find((item) => (!item.isLocked && !item.commerceLocked) || item.isPreview);

        const owningModule = firstAvailable
          ? result.course.modules.find((module) => module.lessons.some((item) => item.id === firstAvailable.id))
          : result.course.modules.find((module) => module.lessons.length > 0);
        setExpandedModules(owningModule ? [owningModule.id] : []);
        setLessonId(firstAvailable?.id || '');
        setCourse(result.course);
        setLoadedCourseId(courseId);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setCourseError(reason instanceof Error ? reason.message : 'تعذر تحميل الدورة');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
    // A lesson query update must not refetch the whole course or reset its progress.
  }, [authLoading, courseId, user?.id]);

  useEffect(() => {
    if (!lessonId || !courseId || course?.id !== courseId || !selectedSummary) return;
    setLoadedScope('');
    setDetail(null);
    setProgress(null);
    setNotice('');
    setPlaybackSave(null);
    setError('');

    if ((selectedSummary.isLocked || selectedSummary.commerceLocked) && !selectedSummary.isPreview) {
      setLessonLoading(false);
      return;
    }

    const controller = new AbortController();
    const requestScope = `${courseId}:${lessonId}`;
    setLessonLoading(true);
    Promise.all([
      contentClient.learnerCourseLesson(courseId, lessonId, controller.signal),
      canTrack ? lessonProgressClient.get(lessonId, context, controller.signal) : Promise.resolve(null),
    ])
      .then(([lessonResult, progressResult]) => {
        if (controller.signal.aborted || selectedScopeRef.current !== requestScope) return;
        if (lessonResult.lesson.id.toLowerCase() !== lessonId.toLowerCase()) {
          setError('تعذر التحقق من سياق الدرس. أعد المحاولة.');
          return;
        }
        const scopedProgress =
          progressResult &&
          progressResult.progress.lessonId.toLowerCase() === lessonId.toLowerCase() &&
          progressResult.progress.contextType === 'course' &&
          progressResult.progress.courseId.toLowerCase() === courseId.toLowerCase()
            ? progressResult.progress
            : null;
        setDetail(lessonResult.lesson);
        setProgress(scopedProgress);
        setLoadedScope(requestScope);
        lastSaved.current = scopedProgress?.positionSeconds || 0;
        if (canTrack && !scopedProgress) {
          setNotice('تعذر التحقق من تقدم هذا الدرس؛ لم تُعرض بيانات درس آخر.');
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted && selectedScopeRef.current === requestScope) {
          setError(reason instanceof Error ? reason.message : 'تعذر تحميل الدرس');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && selectedScopeRef.current === requestScope) {
          setLessonLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    context,
    canTrack,
    course?.id,
    courseId,
    lessonId,
    lessonRetry,
    selectedSummary?.commerceLocked,
    selectedSummary?.isLocked,
    selectedSummary?.isPreview,
  ]);

  useEffect(() => {
    if (!lessonId || loadedCourseId !== courseId) return;
    const current = new URLSearchParams(window.location.search);
    if (current.get('learn') === '1' && current.get('lesson') === lessonId) return;
    const next = new URLSearchParams(current);
    next.set('learn', '1');
    next.set('lesson', lessonId);
    setSearchParams(next, { replace: true });
  }, [courseId, lessonId, loadedCourseId, setSearchParams]);

  async function persistVideoPosition(position: number, quiet = false) {
    if (!canTrack || !activeDetail || activeDetail.type !== 'video' || saving) return;
    const writeScope = selectedScope;
    const seconds = Math.max(0, Math.floor(position || 0));
    if (Math.abs(seconds - lastSaved.current) < 1) return;

    setSaving(true);
    try {
      const csrf = await getCsrfToken();
      const result = await lessonProgressClient.saveVideo(activeDetail.id, context, seconds, csrf);
      if (selectedScopeRef.current === writeScope) {
        setProgress(result.progress);
        lastSaved.current = result.progress.positionSeconds;
        if (!quiet) setPlaybackSave({ scope: writeScope, status: 'saved' });
        else setPlaybackSave((previous) => (previous?.status === 'failed' ? null : previous));
      }
    } catch {
      if (!quiet && selectedScopeRef.current === writeScope) {
        setPlaybackSave({ scope: writeScope, status: 'failed' });
      }
    } finally {
      setSaving(false);
    }
  }

  function onTimeUpdate(currentTime: number) {
    const current = Math.floor(currentTime);
    if (current - lastSaved.current >= 15) {
      void persistVideoPosition(current, true);
    }
  }

  async function complete() {
    if (!canTrack || !activeDetail || saving) return;
    if (activeDetail.type === 'video' && unansweredRequiredVideoQuestionIds.length > 0) {
      setError(`يجب إجابة جميع الأسئلة الإلزامية داخل الفيديو لإكمال الدرس (${unansweredRequiredVideoQuestionIds.length} سؤال متبقٍ).`);
      return;
    }
    const writeScope = selectedScope;
    setError('');

    try {
      if (activeDetail.type === 'video' && videoRef.current) {
        await persistVideoPosition(videoRef.current.currentTime, true);
      }
      if (selectedScopeRef.current !== writeScope) return;
      setSaving(true);
      const csrf = await getCsrfToken();
      if (selectedScopeRef.current !== writeScope) return;
      const result = await lessonProgressClient.complete(activeDetail.id, context, csrf);
      if (selectedScopeRef.current === writeScope) {
        if (
          result.progress?.status !== 'completed' ||
          result.progress.contextType !== 'course' ||
          result.progress.lessonId?.toLowerCase() !== activeDetail.id.toLowerCase() ||
          result.progress.courseId?.toLowerCase() !== courseId.toLowerCase()
        ) {
          throw new Error('تعذر تأكيد اكتمال هذا الدرس؛ لم تُستخدم بيانات درس آخر.');
        }
        setProgress(result.progress);
        markCompleted(activeDetail.id);
        setNotice('تم تسجيل الدرس كمكتمل.');
      }
    } catch (reason) {
      if (selectedScopeRef.current === writeScope) {
        setError(reason instanceof Error ? reason.message : 'تعذر إكمال الدرس');
      }
    } finally {
      setSaving(false);
    }
  }

  function selectLesson(lesson: LearnerLessonSummary | null) {
    if (!lesson) return;
    const locked = (lesson.isLocked || lesson.commerceLocked) && !lesson.isPreview;
    if (locked) return;
    setLoadedScope('');
    setLessonId(lesson.id);
    const owningModule = course?.modules.find((module) => module.lessons.some((item) => item.id === lesson.id));
    if (owningModule) {
      setExpandedModules((current) => current.includes(owningModule.id) ? current : [...current, owningModule.id]);
    }
    if (!isDesktopLayout) setNarrowSidebarOpen(false);
  }

  useEffect(
    () => () => {
      const video = videoRef.current;
      if (
        video &&
        detail?.type === 'video' &&
        Math.abs(Math.floor(video.currentTime) - lastSaved.current) >= 1
      ) {
        void persistVideoPosition(video.currentTime, true);
      }
    },
    [detail],
  );

  return {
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
  };
}
