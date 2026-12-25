import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import Plyr from 'plyr';
import 'plyr/dist/plyr.css';

import { VideoQuestionOverlay, type InteractiveQuestionItem } from './VideoQuestionOverlay';
import { resolveVideoSource } from './videoSource';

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
  onQuestionAnswered?: (questionId: string, isCorrect: boolean, allAnsweredIds: string[]) => void;
  requireControllable?: boolean;
  locale?: 'ar';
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
      onQuestionAnswered,
      requireControllable = false,
      locale,
    },
    ref,
  ) {
    const hostRef = useRef<HTMLDivElement>(null);
    const playerRef = useRef<Plyr | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    const callbacks = useRef({ onTimeUpdate, onPause, onLoaded, onEnded, onQuestionAnswered });
    callbacks.current = { onTimeUpdate, onPause, onLoaded, onEnded, onQuestionAnswered };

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
    const [feedback, setFeedback] = useState<{ isCorrect: boolean; message: string } | null>(null);
    const [rewatchCountdown, setRewatchCountdown] = useState<number | null>(null);

    useEffect(() => {
      if (initialAnsweredQuestionIds && initialAnsweredQuestionIds.length > 0) {
        setAnsweredQuestionIds(new Set(initialAnsweredQuestionIds));
      }
    }, [initialAnsweredQuestionIds]);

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
      setRewatchCountdown(null);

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
          // Bundle the control sprite instead of depending on an external CDN.
          iconUrl: '/vendor/plyr/3.8.4/plyr.svg',
          ...(locale === 'ar' ? {
            i18n: {
              restart: 'البدء من جديد',
              rewind: 'رجوع {seektime} ثوانٍ',
              play: 'تشغيل',
              pause: 'إيقاف مؤقت',
              fastForward: 'تقديم {seektime} ثوانٍ',
              seek: 'التنقل في الفيديو',
              seekLabel: '{currentTime} من {duration}',
              played: 'تم تشغيله',
              buffered: 'تم تحميله',
              currentTime: 'الوقت الحالي',
              duration: 'المدة',
              volume: 'مستوى الصوت',
              mute: 'كتم الصوت',
              unmute: 'تشغيل الصوت',
              enterFullscreen: 'ملء الشاشة',
              exitFullscreen: 'الخروج من ملء الشاشة',
              frameTitle: 'مشغل {title}',
              settings: 'الإعدادات',
              menuBack: 'العودة إلى القائمة السابقة',
              speed: 'سرعة التشغيل',
              normal: 'عادية',
            },
          } : {}),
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
            setRewatchCountdown(null);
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

    // Handle Option Selection
    const handleSelectOption = (idx: number) => {
      if (!activeQuestion || feedback?.isCorrect) return;

      setSelectedOptionIndex(idx);
      const isCorrect = idx === activeQuestion.correctOptionIndex;

      if (isCorrect) {
        setFeedback({
          isCorrect: true,
          message: 'أحسنت! إجابة صحيحة وممتازة.',
        });

        // Add to answered IDs
        const nextAnswered = new Set(answeredQuestionIdsRef.current).add(activeQuestion.id);
        setAnsweredQuestionIds(nextAnswered);
        answeredQuestionIdsRef.current = nextAnswered;
        callbacks.current.onQuestionAnswered?.(
          activeQuestion.id,
          true,
          Array.from(nextAnswered),
        );

        // Resume after short celebratory moment
        setTimeout(() => {
          setActiveQuestion(null);
          setSelectedOptionIndex(null);
          setFeedback(null);
          void playerRef.current?.play();
        }, 1300);
      } else {
        // Wrong Answer
        if (activeQuestion.actionOnFail === 'rewatch') {
          const rewatchTimestamp = Math.max(
            0,
            activeQuestion.rewatchTimestamp ?? (playerRef.current?.currentTime || 15) - 15,
          );
          const rewatchMin = Math.floor(rewatchTimestamp / 60);
          const rewatchSec = String(rewatchTimestamp % 60).padStart(2, '0');

          setFeedback({
            isCorrect: false,
            message: `إجابة غير صحيحة. سيتم الرجوع إلى الدقيقة ${rewatchMin}:${rewatchSec} لمراجعة الشرح وفهم المفهوم جيدًا.`,
          });
          setRewatchCountdown(2);

          setTimeout(() => {
            if (playerRef.current) {
              playerRef.current.currentTime = rewatchTimestamp;
            }
            setActiveQuestion(null);
            setSelectedOptionIndex(null);
            setFeedback(null);
            setRewatchCountdown(null);
            void playerRef.current?.play();
          }, 2200);
        } else {
          // Continue on fail
          setFeedback({
            isCorrect: false,
            message: activeQuestion.mustPass
              ? 'إجابة غير صحيحة. هذا السؤال إلزامي ويجب الإجابة عليه بصورة صحيحة للمتابعة.'
              : 'إجابة غير صحيحة. يمكنك إعادة المحاولة أو المتابعة.',
          });

          // If not mustPass, user can still proceed
          if (!activeQuestion.mustPass) {
            const nextAnswered = new Set(answeredQuestionIdsRef.current).add(activeQuestion.id);
            setAnsweredQuestionIds(nextAnswered);
            answeredQuestionIdsRef.current = nextAnswered;
            callbacks.current.onQuestionAnswered?.(
              activeQuestion.id,
              false,
              Array.from(nextAnswered),
            );
          }
        }
      }
    };

    // Skip question (Allowed only when mustPass is false)
    const handleSkip = () => {
      if (!activeQuestion || activeQuestion.mustPass) return;

      const nextAnswered = new Set(answeredQuestionIdsRef.current).add(activeQuestion.id);
      setAnsweredQuestionIds(nextAnswered);
      answeredQuestionIdsRef.current = nextAnswered;
      callbacks.current.onQuestionAnswered?.(
        activeQuestion.id,
        true,
        Array.from(nextAnswered),
      );

      setActiveQuestion(null);
      setSelectedOptionIndex(null);
      setFeedback(null);
      void playerRef.current?.play();
    };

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
            selectedOptionIndex={selectedOptionIndex}
            feedback={feedback}
            handleSelectOption={handleSelectOption}
            handleSkip={handleSkip}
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
