import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import Plyr from 'plyr';
import 'plyr/dist/plyr.css';

import { VideoQuestionOverlay, type InteractiveQuestionItem } from './VideoQuestionOverlay';
import { checkpointNeedsSignIn } from './checkpointAssets';
import { checkpointOutcome } from '../../../shared/studentGrade';
import { resolveVideoSource } from './videoSource';
import { PLYR_ARABIC_LABELS, PLYR_ICON_URL } from './videoPlayerLocale';

export { resolveVideoSource };
export type { InteractiveQuestionItem };

export interface SharedVideoPlayerHandle {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  readonly currentTime: number;
  readonly duration: number;
}

export interface SharedVideoPlayerProps {
  url: string;
  title: string;
  initialPositionSeconds?: number;
  initialAnsweredQuestionIds?: string[];
  interactiveQuestions?: InteractiveQuestionItem[];
  onTimeUpdate?: (seconds: number, duration: number) => void;
  onPause?: (seconds: number) => void;
  onLoaded?: (duration: number) => void;
  onEnded?: () => void;
  gradeQuestion?: (questionId: string, selectedOptionIndex?: number) => Promise<import('../../../shared/studentGrade').StudentGradeResult>;
  onQuestionAnswered?: (questionId: string, isCorrect: boolean, allAnsweredIds: string[]) => void;
  requireControllable?: boolean;
  locale?: 'ar';
  protectedCheckpointLoginUrl?: string;
}

export const SharedVideoPlayer = forwardRef<SharedVideoPlayerHandle, SharedVideoPlayerProps>(
  function SharedVideoPlayer(
    {
      url,
      title,
      initialPositionSeconds = 0,
      initialAnsweredQuestionIds = [],
      interactiveQuestions = [],
      onTimeUpdate,
      onPause,
      onLoaded,
      onEnded,
      gradeQuestion,
      onQuestionAnswered,
      requireControllable = false,
      locale,
      protectedCheckpointLoginUrl,
    },
    ref,
  ) {
    const hostRef = useRef<HTMLDivElement>(null);
    const playerRef = useRef<Plyr | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    const callbacks = useRef({ onTimeUpdate, onPause, onLoaded, onEnded, onQuestionAnswered, gradeQuestion });
    callbacks.current = { onTimeUpdate, onPause, onLoaded, onEnded, onQuestionAnswered, gradeQuestion };

    const initialRef = useRef(initialPositionSeconds);
    initialRef.current = initialPositionSeconds;

    const [error, setError] = useState('');
    const [duration, setDuration] = useState(0);
    const [currentTime, setCurrentTime] = useState(0);

    // Interactive Question State
    const [activeQuestion, setActiveQuestion] = useState<InteractiveQuestionItem | null>(null);
    const [answeredQuestionIds, setAnsweredQuestionIds] = useState<Set<string>>(
      () => new Set(initialAnsweredQuestionIds || []),
    );
    const [selectedOptionIndex, setSelectedOptionIndex] = useState<number | null>(null);
    const [feedback, setFeedback] = useState<{ isCorrect: boolean; neutral?: boolean; message: string; correctOptionIndex?: number; explanation?: string } | null>(null);
    const [answerError, setAnswerError] = useState('');
    const [pending, setPending] = useState(false);
    const gate = useRef({ busy: false, epoch: 0, timer: 0 });
    useEffect(() => () => { gate.current.epoch++; gate.current.busy = false; window.clearTimeout(gate.current.timer); }, [url]);

    const initialIdsKey = JSON.stringify(initialAnsweredQuestionIds);
    useEffect(() => {
      setAnsweredQuestionIds(new Set(JSON.parse(initialIdsKey)));
    }, [initialIdsKey]);

    const answeredQuestionIdsRef = useRef(answeredQuestionIds);
    answeredQuestionIdsRef.current = answeredQuestionIds;

    const questionsRef = useRef(interactiveQuestions);
    questionsRef.current = interactiveQuestions;

    const activeQuestionRef = useRef<InteractiveQuestionItem | null>(null);
    activeQuestionRef.current = activeQuestion;

    useImperativeHandle(
      ref,
      () => ({
        play: () => {
          void playerRef.current?.play();
        },
        pause: () => playerRef.current?.pause(),
        seek: (seconds) => {
          if (playerRef.current && Number.isFinite(seconds)) {
            playerRef.current.currentTime = Math.max(0, seconds);
          }
        },
        get currentTime() {
          return playerRef.current?.currentTime || 0;
        },
        get duration() {
          return playerRef.current?.duration || 0;
        },
      }),
      [],
    );

    // Timeline Markers: Percentages where questions appear
    const questionMarkers = useMemo(() => {
      if (duration <= 0 || !interactiveQuestions || interactiveQuestions.length === 0) return [];
      return interactiveQuestions.map((q) => ({
        id: q.id,
        percent: Math.min(100, Math.max(0, (q.timestamp / duration) * 100)),
        mustPass: q.mustPass,
        isAnswered: answeredQuestionIds.has(q.id),
      }));
    }, [duration, interactiveQuestions, answeredQuestionIds]);

    // Setup Video Player
    useEffect(() => {
      const host = hostRef.current;
      const source = resolveVideoSource(url);
      setError('');
      setActiveQuestion(null);
      setSelectedOptionIndex(null);
      setFeedback(null);
      setAnswerError(''); setPending(false);

      if (!host || !source) {
        setError('تعذر فتح رابط الفيديو. يرجى التحقق من صحة الرابط.');
        return;
      }

      // If iframe provider (Vimeo / Google Drive) and lesson strictly requires mustPass control
      if ((source.kind === 'vimeo' || source.kind === 'drive') && requireControllable) {
        setError(
          'هذا المصدر (Iframe) لا يدعم التحكم الإلزامي بالأسئلة التفاعلية ومواضع المشاهدة. يرجى استخدام YouTube أو رفع ملف فيديو مباشر.',
        );
        return;
      }

      // If generic iframe preview (e.g. Google Drive / Vimeo without mustPass)
      if (source.kind === 'vimeo' || source.kind === 'drive') {
        const iframe = document.createElement('iframe');
        iframe.src = source.url;
        iframe.title = title || 'مشغل منصة المئة';
        iframe.className = 'h-full w-full border-0';
        iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
        iframe.allowFullscreen = true;
        host.replaceChildren(iframe);
        return () => {
          host.replaceChildren();
        };
      }

      // Plyr initialization for YouTube & direct Video files
      const element = document.createElement(source.kind === 'youtube' ? 'div' : 'video');
      if (source.kind === 'youtube') {
        element.setAttribute('data-plyr-provider', 'youtube');
        element.setAttribute('data-plyr-embed-id', source.id);
      } else {
        const video = element as HTMLVideoElement;
        video.src = source.url;
        video.dataset.testid = 'lesson-video';
        video.setAttribute('data-testid', 'lesson-video');
        video.playsInline = true;
        video.preload = 'metadata';
        video.controls = false;
        video.setAttribute('controlsList', 'nodownload');
      }
      host.replaceChildren(element);

      let player: Plyr;
      try {
        player = new Plyr(element, {
          iconUrl: PLYR_ICON_URL,
          ...(locale === 'ar' ? { i18n: PLYR_ARABIC_LABELS } : {}),
          controls: [
            'play-large',
            'restart',
            'rewind',
            'play',
            'fast-forward',
            'progress',
            'current-time',
            'duration',
            'mute',
            'volume',
            'settings',
            'fullscreen',
          ],
          settings: ['speed'],
          speed: { selected: 1, options: [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] },
          seekTime: 10,
          autoplay: false,
          fullscreen: { enabled: true, fallback: true, iosNative: false },
          youtube: {
            noCookie: true,
            rel: 0,
            showinfo: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            controls: 0,
            disablekb: 1,
            playsinline: 1,
          },
        } as Plyr.Options);
      } catch {
        setError('تعذر تهيئة مشغل الفيديو.');
        return;
      }

      playerRef.current = player;

      player.once('ready', () => {
        if (Number.isFinite(initialRef.current) && initialRef.current > 0) {
          player.currentTime = initialRef.current;
        }
        const initialDuration = Number(player.duration || 0);
        if (initialDuration > 0) {
          setDuration(initialDuration);
          callbacks.current.onLoaded?.(initialDuration);
        }
      });

      player.on('timeupdate', () => {
        const currTime = Number(player.currentTime || 0);
        setCurrentTime(currTime);

        const currentDuration = Number(player.duration || 0);
        if (currentDuration > 0 && currentDuration !== duration) {
          setDuration(currentDuration);
        }

        callbacks.current.onTimeUpdate?.(currTime, currentDuration);

        // Check for Due Interactive Question (Codax Contract)
        if (!activeQuestionRef.current && questionsRef.current.length > 0) {
          const due = questionsRef.current
            .filter(
              (q) =>
                !answeredQuestionIdsRef.current.has(q.id) &&
                currTime >= q.timestamp,
            )
            .sort((a, b) => a.timestamp - b.timestamp)[0];

          if (due) {
            player.pause();
            setActiveQuestion(due);
            setSelectedOptionIndex(null);
            setFeedback(null);
            setAnswerError('');
          }
        }
      });

      player.on('pause', () => callbacks.current.onPause?.(player.currentTime || 0));
      player.on('ended', () => callbacks.current.onEnded?.());
      player.on('error', () => setError('تعذر تشغيل الفيديو. يرجى التأكد من الرابط وصلاحية المصدر.'));

      return () => {
        try {
          player.destroy();
        } catch {}
        if (playerRef.current === player) playerRef.current = null;
      };
    }, [url, requireControllable, locale]);

    async function resolveQuestion(index?: number) {
      const question = activeQuestion;
      const lock = gate.current;
      if (!question || lock.busy || feedback?.isCorrect || (index === undefined && question.mustPass) ||
        (protectedCheckpointLoginUrl && checkpointNeedsSignIn(question))) return;
      lock.busy = true; setPending(true); setAnswerError('');
      const epoch = lock.epoch;
      try {
        const grader = callbacks.current.gradeQuestion;
        if (!grader) throw new Error('Server grading required');
        const result = await grader(question.id, index);
        if (lock.epoch !== epoch || activeQuestionRef.current?.id !== question.id) return;
        setSelectedOptionIndex(index ?? null);
        if (result.completed) {
          const next = new Set(answeredQuestionIdsRef.current).add(question.id);
          setAnsweredQuestionIds(next); answeredQuestionIdsRef.current = next;
          callbacks.current.onQuestionAnswered?.(question.id, result.correct, Array.from(next));
        }
        function resume(rewatch?: number) {
          if (lock.epoch !== epoch) return;
          if (rewatch !== undefined && playerRef.current) playerRef.current.currentTime = rewatch;
          setActiveQuestion(null); setSelectedOptionIndex(null); setFeedback(null);
          lock.busy = false; setPending(false); void playerRef.current?.play();
        }
        const outcome = checkpointOutcome(result, question.actionOnFail, index === undefined);
        if (outcome === 'dismiss') { resume(); return; }
        if (outcome === 'ungraded') {
          setFeedback({ isCorrect: false, neutral: true, message: result.explanation || 'معاينة فقط.', explanation: result.explanation });
          lock.timer = window.setTimeout(() => resume(), 2200);
        } else if (outcome === 'correct') {
          setFeedback({ isCorrect: true, message: result.explanation || 'أحسنت! إجابة صحيحة وممتازة.', correctOptionIndex: result.correctOptionIndex, explanation: result.explanation });
          lock.timer = window.setTimeout(() => resume(), 1300);
        } else if (outcome === 'rewatch') {
          const rewatch = Math.max(0, question.rewatchTimestamp ?? (playerRef.current?.currentTime || 15) - 15);
          setFeedback({ isCorrect: false, message: 'إجابة غير صحيحة. ستعود لمراجعة الشرح ثم تعيد المحاولة.', correctOptionIndex: result.correctOptionIndex, explanation: result.explanation });
          lock.timer = window.setTimeout(() => resume(rewatch), 2200);
        } else {
          setFeedback({ isCorrect: false, message: result.explanation || (question.mustPass ? 'إجابة غير صحيحة. هذا السؤال إلزامي ويجب الإجابة عليه بصورة صحيحة للمتابعة.' : 'إجابة غير صحيحة. يمكنك إعادة المحاولة أو المتابعة.'), correctOptionIndex: result.correctOptionIndex, explanation: result.explanation });
          lock.busy = false; setPending(false);
        }
      } catch {
        if (lock.epoch === epoch) { setAnswerError('تعذر التحقق من الإجابة. أعد المحاولة أو أعد تحميل الدرس.'); lock.busy = false; setPending(false); }
      }
    }

    // Keyboard Shortcuts (Space for pause/play, Arrows for seek)
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        // Do not intercept if focus is inside an input or if active question is showing
        if (
          activeQuestion ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)
        ) {
          return;
        }

        const player = playerRef.current;
        if (!player) return;

        if (e.code === 'Space') {
          e.preventDefault();
          if (player.paused) void player.play();
          else player.pause();
        } else if (e.code === 'ArrowRight') {
          e.preventDefault();
          player.currentTime = Math.min(player.duration || 0, (player.currentTime || 0) + 10);
        } else if (e.code === 'ArrowLeft') {
          e.preventDefault();
          player.currentTime = Math.max(0, (player.currentTime || 0) - 10);
        } else if (e.key === 'm' || e.key === 'M' || e.key === 'ة') {
          player.muted = !player.muted;
        } else if (e.key === 'f' || e.key === 'F' || e.key === 'ب') {
          player.fullscreen.toggle();
        }
      };

      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, [activeQuestion]);

    return (
      <div
        ref={containerRef}
        className="almeaa-video-player group relative aspect-video w-full overflow-hidden rounded-3xl bg-black"
        dir="ltr"
        aria-label={title || 'مشغل فيديو منصة المئة'}
      >
        <div ref={hostRef} className="h-full w-full" />

        {/* Canonical Floating Title Pill */}
        {title ? (
          <div
            className="pointer-events-none absolute left-4 right-4 top-4 z-20 max-w-fit rounded-2xl border border-white/15 bg-slate-950/75 px-4 py-2 text-right text-xs sm:text-sm font-bold text-white opacity-0 shadow-xl backdrop-blur-md transition-opacity duration-300 group-hover:opacity-100"
            dir="rtl"
          >
            {title}
          </div>
        ) : null}

        {/* Interactive Question Overlay */}
        {activeQuestion ? (
          <VideoQuestionOverlay
            activeQuestion={activeQuestion}
            protectedCheckpointLoginUrl={protectedCheckpointLoginUrl}
            selectedOptionIndex={selectedOptionIndex}
            feedback={feedback}
            handleSelectOption={index => void resolveQuestion(index)}
            handleSkip={() => void resolveQuestion()}
            pending={pending}
            error={answerError}
          />
        ) : null}

        {/* Error Fallback Overlay */}
        {error ? (
          <div
            role="alert"
            className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-slate-950 p-6 text-center text-white"
            dir="rtl"
          >
            <p className="text-base font-black">{error}</p>
            <p className="max-w-md text-xs font-medium text-slate-400">
              تأكد من إعدادات المشغل أو الرابط المرفق لهذا الدرس في لوحة المحتوى.
            </p>
          </div>
        ) : null}

        {/* Plyr & Custom Theme Styling */}
        <style>{`
          .almeaa-video-player .plyr,
          .almeaa-video-player .plyr__video-wrapper {
            width: 100%;
            height: 100%;
            border-radius: 1.5rem;
          }
          .almeaa-video-player .plyr__video-embed iframe {
            pointer-events: none;
          }
          .almeaa-video-player .plyr {
            --plyr-color-main: #14b8a6;
          }
          .almeaa-video-player .plyr--full-ui input[type='range'] {
            color: #14b8a6;
          }
          .almeaa-video-player .plyr__control--overlaid,
          .almeaa-video-player .plyr--video .plyr__control:hover,
          .almeaa-video-player .plyr--video .plyr__control[aria-expanded='true'] {
            background: #14b8a6;
          }
        `}</style>
      </div>
    );
  },
);
