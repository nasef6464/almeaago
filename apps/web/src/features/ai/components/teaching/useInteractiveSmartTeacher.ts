import { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../../../shared/api/http';
import { useAuth } from '../../../auth/state/AuthProvider';
import { BrowserNarrationEngine } from './narrationEngine';
import { validateTeachingStoryboard } from './teachingStoryboard';
import { useTeachingPlayback } from './useTeachingPlayback';
import {
  buildInstantQuestionStoryboard,
  type InteractiveSmartTeacherProps,
  type SmartTeacherTurn,
  type TeacherLesson,
} from './instantStoryboardBuilder';
import { useSmartTeacherVoiceInput } from './useSmartTeacherVoiceInput';

export function useInteractiveSmartTeacher({
  isOpen,
  onClose,
  questionId,
  reviewCardId,
  questionText = '',
  hideQuestionTextFromDisplay = false,
  explanation = '',
  solvingStrategy = '',
  options = [],
  selectedOptionIndex,
  correctOptionIndex,
  resultId,
  context = 'result_review',
  tutorSessionId = 'smart-tutor-session',
}: InteractiveSmartTeacherProps) {
  const { getCsrfToken } = useAuth();
  const [turns, setTurns] = useState<SmartTeacherTurn[]>([]);
  const [lesson, setLesson] = useState<TeacherLesson | null>(null);
  const [reply, setReply] = useState<TeacherLesson | null>(null);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [autoVoice, setAutoVoice] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);
  const [boardTheme, setBoardTheme] = useState<'dark' | 'light'>('dark');
  const [scratchpadOpen, setScratchpadOpen] = useState(false);

  const requestRef = useRef(false);
  const generation = useRef(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const legacyNarrator = useMemo(() => new BrowserNarrationEngine(), []);

  // Placeholder listening state synced via voice hook below; main/branch depend on listening
  const [listeningProxy, setListeningProxy] = useState(false);

  const main = useTeachingPlayback(
    lesson?.plan || null,
    autoVoice,
    isOpen && !reply && !pending && !listeningProxy,
  );
  const branch = useTeachingPlayback(
    reply?.plan || null,
    autoVoice,
    isOpen && !pending && !listeningProxy,
    false,
  );

  const active = reply ? branch : main;
  const activeLesson = reply || lesson;

  const stopListeningRef = useRef<() => void>(() => {});

  const interrupt = () => {
    main.pause();
    branch.pause();
    legacyNarrator.cancel();
  };

  const ask = async (
    studentText: string,
    helpLevel: 'concept' | 'steps' | 'follow_up' = 'follow_up',
    replaceLesson = false,
    silent = false,
  ) => {
    const clean = studentText.trim();
    if (!clean || requestRef.current) return;
    const interruptedContext = active.context || activeLesson?.text.slice(0, 1000) || '';
    if (!silent) {
      interrupt();
      stopListeningRef.current();
    }
    requestRef.current = true;
    const requestGeneration = generation.current;

    if (!silent) {
      setTurns((current) => [...current, { id: `student-${Date.now()}`, role: 'student', text: clean }]);
      if (lesson && !replaceLesson) setChatOpen(true);
    }
    setPending(true);
    setError('');
    setMessage('');

    try {
      const csrf = await getCsrfToken();
      const resp = await apiFetch('/api/v1/ai/question-assistant', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({
          questionId,
          reviewCardId: resultId ? undefined : reviewCardId || questionId,
          attemptId: resultId || '',
          resultId: resultId || '',
          context,
          helpLevel,
          message: clean.slice(0, 800),
          boardMode: 'storyboard_v1',
          boardContext: interruptedContext,
          tutorSessionId,
          questionText,
          userSelectedAnswer: selectedOptionIndex ?? undefined,
          correctAnswer: correctOptionIndex ?? undefined,
        }),
      });

      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body.message || 'تعذر تشغيل المعلم الذكي الآن.');
      }

      const data = await resp.json();
      if (requestGeneration !== generation.current) return;

      const resultPayload = data.result || data;
      const text = String(resultPayload.text || '').trim();
      const plan = validateTeachingStoryboard(resultPayload.storyboard || data.storyboard) || lesson?.plan || null;

      const next: TeacherLesson = {
        text: text || 'هذا الشرح التوضيحي للخطوة.',
        plan,
      };

      if (!silent) {
        setTurns((current) => [
          ...current,
          { id: `teacher-${Date.now()}`, role: 'teacher', text: next.text },
        ]);
      }

      if (!lesson || replaceLesson) {
        if (!silent || !lesson) {
          setLesson(next);
          setReply(null);
        }
      } else {
        setReply(next);
      }

      if (!next.plan && autoVoice) {
        legacyNarrator.speak(next.text, 'ar-SA', () => {});
      }
      return true;
    } catch (requestError) {
      if (requestGeneration === generation.current) {
        setError(requestError instanceof Error ? requestError.message : 'تعذر تشغيل المعلم الذكي الآن.');
      }
      return false;
    } finally {
      if (requestGeneration === generation.current) {
        requestRef.current = false;
        setPending(false);
      }
    }
  };

  const attemptStep = async (answer: string) => {
    if (!main.checkpoint) return false;
    const result = await ask(
      `راجع محاولتي لهذه الخطوة: ${main.checkpoint.prompt}\nإجابتي: ${answer.slice(
        0,
        350,
      )}\nوضح صحة الخطوة من المرجع المعتمد؛ إن أخطأت أعطني تلميحاً ذكياً دون حرق الحل بالكامل.`,
    );
    if (result) main.completeCheckpoint();
    return result;
  };

  const { listening, stopListening, toggleListening } = useSmartTeacherVoiceInput({
    language: activeLesson?.plan?.language || 'ar-SA',
    isBusy: () => requestRef.current,
    onBeforeStart: interrupt,
    onOpenChat: () => setChatOpen(true),
    onError: setError,
    onTranscript: (transcript) => {
      void (main.checkpoint && !reply ? attemptStep(transcript) : ask(transcript));
    },
  });

  stopListeningRef.current = stopListening;

  useEffect(() => {
    setListeningProxy(listening);
  }, [listening]);

  // On Open: Immediate Zero-Delay Initialization
  useEffect(() => {
    if (!isOpen) return;

    setLesson(null);
    setReply(null);
    setTurns([]);
    setMessage('');
    setError('');
    setChatOpen(false);
    setScratchpadOpen(false);
    requestRef.current = false;

    const instantPlan = buildInstantQuestionStoryboard({
      isOpen,
      onClose,
      questionId,
      questionText,
      hideQuestionTextFromDisplay,
      explanation,
      solvingStrategy,
      options,
      selectedOptionIndex,
      correctOptionIndex,
    });

    if (instantPlan) {
      setLesson({
        text: explanation || 'شرح السؤال والخطوات المعتمدة للحل.',
        plan: instantPlan,
      });
    }

    void ask(
      'اشرح حل هذا السؤال بخطوات واضحة واكتب الرموز والمعادلات على السبورة.',
      'steps',
      !instantPlan,
      true,
    );

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      generation.current += 1;
      requestRef.current = false;
      stopListeningRef.current();
      legacyNarrator.cancel();
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, questionId, reviewCardId, resultId, context, tutorSessionId, hideQuestionTextFromDisplay]);

  useEffect(() => {
    if (!autoVoice) legacyNarrator.cancel();
  }, [autoVoice, legacyNarrator]);

  const handleQuickLocalAction = (kind: 'wrong_choice' | 'fast_way' | 'simplify') => {
    interrupt();
    if (kind === 'fast_way' && activeLesson?.plan) {
      const idx = activeLesson.plan.scenes.findIndex((s) => s.id === 'scene_strategy' || s.id === 'scene_steps');
      if (idx >= 0) {
        active.seek(idx);
        setChatOpen(false);
        return;
      }
    }
    if (kind === 'wrong_choice' && (explanation || solvingStrategy)) {
      const selectedLabel =
        selectedOptionIndex !== null && selectedOptionIndex !== undefined
          ? options?.[selectedOptionIndex]?.label || String(selectedOptionIndex + 1)
          : '';
      const correctLabel =
        correctOptionIndex !== undefined
          ? options?.[correctOptionIndex]?.label || String(correctOptionIndex + 1)
          : '';
      const localReply = [
        selectedLabel && correctLabel && selectedOptionIndex !== correctOptionIndex
          ? `اخترت (${selectedLabel})، بينما الإجابة الصحيحة هي (${correctLabel}).`
          : 'دعنا نراجع سبب صحة هذه الإجابة:',
        solvingStrategy ? `القاعدة: ${solvingStrategy}` : '',
        explanation ? `التعليل: ${explanation}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      setTurns((current) => [
        ...current,
        { id: `student-${Date.now()}`, role: 'student', text: 'ليش هذا هو الاختيار الصحيح؟' },
        { id: `teacher-${Date.now() + 1}`, role: 'teacher', text: localReply },
      ]);
      setChatOpen(true);
      if (autoVoice) legacyNarrator.speak(localReply, 'ar-SA', () => {});
      return;
    }
    const promptMap = {
      wrong_choice: 'لماذا هذا هو الاختيار الصحيح وما الفخ في بقية الخيارات؟',
      fast_way: 'أعطني أسرع طريقة للحل في اختبار القدرات أو التحصيلي.',
      simplify: 'اشرح لي هذه الخطوة بأسلوب أبسط وبخطوات أقصر.',
    };
    void ask(promptMap[kind], kind === 'fast_way' ? 'steps' : 'follow_up');
  };

  const returnToMainLesson = () => {
    branch.pause();
    legacyNarrator.cancel();
    setReply(null);
    setChatOpen(false);
    main.toggle();
  };

  return {
    turns,
    reply,
    message,
    setMessage,
    pending,
    error,
    autoVoice,
    setAutoVoice,
    listening,
    chatOpen,
    setChatOpen,
    boardTheme,
    setBoardTheme,
    scratchpadOpen,
    setScratchpadOpen,
    dialogRef,
    main,
    active,
    activeLesson,
    interrupt,
    ask,
    attemptStep,
    toggleListening,
    handleQuickLocalAction,
    returnToMainLesson,
  };
}
