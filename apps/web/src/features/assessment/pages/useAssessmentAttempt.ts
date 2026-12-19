import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { attemptClient, AttemptHttpError, type Attempt, type Result } from '../api/attempt-client';
import { returnPathLabel, safeReturnPath } from '../navigation/returnPath';
import { readSavedAttempts, removeAttemptBookmark, saveAttemptBookmark } from '../navigation/savedAttempts';
import { useQuestionActiveTime } from '../useQuestionActiveTime';
import { attemptStorageKey, isTahsiliAttemptQuestion, resolveQuestionImageUrl } from './attemptHelpers';

export function useAssessmentAttempt() {
  const { assessmentId = '', attemptId = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTo = safeReturnPath(searchParams.get('returnTo'));
  const returnLabel = returnPathLabel(returnTo);
  const { user, loading, getCsrfToken } = useAuth();

  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [draftChoice, setDraftChoice] = useState<{ attemptId: string; questionId: string; option: number } | null>(null);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [showConfirmSection, setShowConfirmSection] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [sectionSecondsLeft, setSectionSecondsLeft] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  const actionRef = useRef('');
  const autoFinishedAttemptRef = useRef('');
  const deadlineRef = useRef<number | null>(null);
  const scopeKey = `${user?.id || ''}:${assessmentId}:${attemptId}`;
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;
  const getCsrfRef = useRef(getCsrfToken);
  getCsrfRef.current = getCsrfToken;

  useEffect(() => {
    if (loading || !user) return;
    let active = true;
    setAttempt(null);
    setResult(null);
    setIndex(0);
    setDraftChoice(null);
    setShowConfirmSection(false);
    setSavingAnswer(false);
    actionRef.current = '';
    setError('');
    setBusy(true);
    const run = async () => {
      try {
        if (attemptId) {
          const response = await attemptClient.get(attemptId);
          if (!active) return;
          setAttempt(response.attempt);
          if (response.attempt.status === 'in_progress') {
            const bookmark = readSavedAttempts(user.id).find((item) => item.id === attemptId);
            const savedIndex = response.attempt.questions.findIndex((item) => item.id === bookmark?.questionId);
            if (savedIndex >= 0) setIndex(savedIndex);
          } else if (response.attempt.status === 'abandoned') {
            removeAttemptBookmark(user.id, attemptId);
          }
          if (response.attempt.status === 'submitted') {
            // Retry the same submission key to finish any interrupted evidence
            // handoff; another browser can still read the already saved result.
            let submitted: { result: Result };
            try {
              const csrf = await getCsrfRef.current();
              if (!active) return;
              submitted = await attemptClient.submit(
                attemptId,
                attemptStorageKey('assessment-submit', `${user.id}:${attemptId}`),
                csrf,
              );
            } catch {
              if (!active) return;
              submitted = await attemptClient.result(attemptId);
            }
            if (active) {
              removeAttemptBookmark(user.id, attemptId);
              finishAttempt(response.attempt, submitted.result);
            }
          }
        } else if (assessmentId) {
          const csrf = await getCsrfRef.current();
          if (!active) return;
          const response = await attemptClient.start(
            assessmentId,
            attemptStorageKey('assessment-start', `${user.id}:${assessmentId}`),
            csrf,
          );
          if (active) setAttempt(response.attempt);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'تعذر فتح الاختبار');
      } finally {
        if (active) setBusy(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [assessmentId, attemptId, loading, returnTo, user?.id]);

  useEffect(() => {
    if (!attempt || result) return;
    if (attempt.expiresAt) {
      const serverNow = attempt.serverTime ? new Date(attempt.serverTime).getTime() : Date.now();
      const remaining = new Date(attempt.expiresAt).getTime() - serverNow;
      deadlineRef.current = performance.now() + Math.max(0, remaining);
      setSecondsLeft(Math.max(0, Math.ceil(remaining / 1000)));
    } else {
      deadlineRef.current = null;
      setSecondsLeft(null);
    }
  }, [attempt?.id, attempt?.expiresAt, attempt?.serverTime, result]);

  useEffect(() => {
    if (!attempt || result) return;
    const interval = setInterval(() => {
      if (attempt.expiresAt) {
        const diff = Math.max(0, Math.ceil(((deadlineRef.current ?? performance.now()) - performance.now()) / 1000));
        setSecondsLeft(diff);
        if (diff === 0 && !busy && !actionRef.current) {
          if (draftChoice?.attemptId === attempt.id) {
            // A disconnected, unsaved draft cannot be accepted after the
            // deadline. Let submission use the server's last saved answer.
            setDraftChoice(null);
            return;
          }
          clearInterval(interval);
          void submit();
        }
      } else {
        setElapsedSeconds((prev) => prev + 1);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [attempt?.id, attempt?.expiresAt, result, busy, draftChoice?.attemptId]);

  useEffect(() => {
    const progress = attempt?.sectionProgress;
    if (!attempt || !progress?.deadline || !progress.serverTime || result) {
      setSectionSecondsLeft(null);
      return;
    }
    const remaining = new Date(progress.deadline).getTime() - new Date(progress.serverTime).getTime();
    if (!Number.isFinite(remaining)) {
      setSectionSecondsLeft(null);
      return;
    }
    const localDeadline = Date.now() + Math.max(0, remaining);
    const scope = scopeKey;
    let active = true;
    let refreshing = false;
    let retryAt = 0;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((localDeadline - Date.now()) / 1000));
      setSectionSecondsLeft(seconds);
      if (seconds || refreshing || actionRef.current || Date.now() < retryAt) return;
      refreshing = true;
      attemptClient
        .get(attempt.id)
        .then((response) => {
          if (!active || scopeRef.current !== scope) return;
          if (response.attempt.sectionProgress?.currentSectionId !== progress.currentSectionId) {
            setIndex(0);
            setShowConfirmSection(false);
          }
          setAttempt(response.attempt);
        })
        .catch((cause) => {
          if (active && scopeRef.current === scope) {
            setError(cause instanceof Error ? cause.message : 'تعذر تحديث وقت القسم');
          }
          retryAt = Date.now() + 5000;
        })
        .finally(() => {
          refreshing = false;
        });
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [
    attempt?.id,
    attempt?.sectionProgress?.currentSectionId,
    attempt?.sectionProgress?.deadline,
    attempt?.sectionProgress?.serverTime,
    result,
    scopeKey,
  ]);

  const answers = useMemo(
    () => new Map((attempt?.answers || []).map((answer) => [answer.questionId, answer])),
    [attempt],
  );
  const question = attempt?.questions?.[index];
  const currentSection = attempt?.sections?.find((section) => section.id === attempt.sectionProgress?.currentSectionId);
  // The legacy runner applies this setting to ordinary tests, not mock exams.
  const requireAnswerBeforeNext = attempt?.kind !== 'mock' && attempt?.requireAnswerBeforeNext === true;
  const saved = question ? answers.get(question.id) : undefined;
  const currentAnswered = saved?.selectedOptionIndex != null || Boolean(saved?.textAnswer?.trim());
  const questionTime = useQuestionActiveTime(
    user?.id || '',
    attempt?.id || '',
    question?.id || '',
    saved?.timeSpentSeconds || 0,
    Boolean(attempt && !result && attempt.status === 'in_progress'),
  );
  const resolvedImageUrl = useMemo(
    () => resolveQuestionImageUrl(question?.imageUrl, question?.text),
    [question?.imageUrl, question?.text],
  );
  const hasImage = Boolean(resolvedImageUrl || question?.imageAssetId);
  const isTahsili = isTahsiliAttemptQuestion(attempt?.title, question?.id);
  const imageEmbeddedOptions = question?.optionsEmbeddedInImage === true; // only legacy clipped questions hide written content

  const answeredCount = Array.from(answers.values()).filter(
    (a) => a.selectedOptionIndex != null || Boolean(a.textAnswer?.trim()),
  ).length;
  const totalQuestions = attempt?.totalQuestions ?? attempt?.questions?.length ?? 0;
  const unansweredCount = Math.max(0, totalQuestions - answeredCount);
  const markedForReviewCount = useMemo(
    () => Array.from(answers.values()).filter((a) => a.markedForReview).length,
    [answers],
  );

  const isSaving = savingAnswer || busy || draftChoice?.attemptId === attempt?.id;

  async function choose(option: number) {
    if (!attempt || !question || busy || actionRef.current) return;
    const actionScope = scopeKey;
    const selectedQuestionId = question.id;
    actionRef.current = actionScope;
    setDraftChoice({ attemptId: attempt.id, questionId: selectedQuestionId, option });
    setSavingAnswer(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (scopeRef.current !== actionScope) return;
      const response = await attemptClient.save(
        attempt.id,
        selectedQuestionId,
        option,
        saved?.markedForReview || false,
        csrf,
        questionTime(),
      );
      if (scopeRef.current !== actionScope) return;
      setAttempt(response.attempt);
      setDraftChoice(null);
    } catch (cause) {
      if (scopeRef.current === actionScope) {
        // A late answer cannot be saved; unblock automatic finalization of the
        // answers the server accepted before the deadline.
        if (cause instanceof Error && cause.message === 'Attempt expired') setDraftChoice(null);
        setError(cause instanceof Error ? cause.message : 'تعذر حفظ الإجابة');
      }
    } finally {
      if (actionRef.current === actionScope) actionRef.current = '';
      if (scopeRef.current === actionScope) setSavingAnswer(false);
    }
  }

  async function persistCurrentTime(csrf: string) {
    if (!attempt || !question) return;
    const seconds = questionTime();
    if (seconds <= (saved?.timeSpentSeconds || 0)) return;
    const response = await attemptClient.recordTime(attempt.id, question.id, seconds, csrf);
    if (scopeRef.current === scopeKey)
      setAttempt((current) => {
        if (!current || current.id !== attempt.id) return current;
        const existing = current.answers.find((answer) => answer.questionId === question.id);
        const updated = existing
          ? { ...existing, timeSpentSeconds: response.timeSpentSeconds }
          : {
              questionId: question.id,
              selectedOptionIndex: null,
              textAnswer: '',
              timeSpentSeconds: response.timeSpentSeconds,
              markedForReview: false,
              lastSavedAt: new Date().toISOString(),
            };
        return {
          ...current,
          answers: existing
            ? current.answers.map((answer) => (answer.questionId === question.id ? updated : answer))
            : [...current.answers, updated],
        };
      });
  }

  async function changeQuestion(nextIndex: number) {
    if (!attempt || !question || nextIndex === index || busy || savingAnswer || actionRef.current || draftChoice?.attemptId === attempt.id)
      return;
    if (
      requireAnswerBeforeNext &&
      nextIndex > index &&
      attempt.questions.slice(index, nextIndex).some((item) => {
        const answer = answers.get(item.id);
        return answer?.selectedOptionIndex == null && !answer?.textAnswer?.trim();
      })
    )
      return;
    const actionScope = scopeKey;
    actionRef.current = actionScope;
    setSavingAnswer(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (scopeRef.current !== actionScope) return;
      await persistCurrentTime(csrf);
      if (scopeRef.current === actionScope) setIndex(nextIndex);
    } catch (cause) {
      if (scopeRef.current === actionScope) setError(cause instanceof Error ? cause.message : 'تعذر حفظ وقت السؤال');
    } finally {
      if (actionRef.current === actionScope) actionRef.current = '';
      if (scopeRef.current === actionScope) setSavingAnswer(false);
    }
  }

  async function saveForLater() {
    if (
      !user ||
      !attempt ||
      !question ||
      attempt.status !== 'in_progress' ||
      busy ||
      savingAnswer ||
      actionRef.current ||
      draftChoice?.attemptId === attempt.id
    )
      return;
    const actionScope = scopeKey;
    actionRef.current = actionScope;
    setBusy(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (scopeRef.current !== actionScope) return;
      await persistCurrentTime(csrf);
      if (scopeRef.current !== actionScope) return;
      saveAttemptBookmark(user.id, { id: attempt.id, title: attempt.title, questionId: question.id, returnTo });
      navigate('/dashboard?tab=platform-assessments');
    } catch {
      if (scopeRef.current === actionScope) setError('تعذر الحفظ والاستكمال لاحقًا. ابقَ في المحاولة وأعد المحاولة.');
    } finally {
      if (actionRef.current === actionScope) actionRef.current = '';
      if (scopeRef.current === actionScope) setBusy(false);
    }
  }

  async function advanceSection() {
    const expected = attempt?.sectionProgress?.currentSectionId;
    if (!attempt || !expected || busy || savingAnswer || actionRef.current || draftChoice?.attemptId === attempt.id) return;
    const actionScope = scopeKey;
    actionRef.current = actionScope;
    setBusy(true);
    setShowConfirmSection(false);
    setError('');
    try {
      const csrf = await getCsrfToken();
      try {
        await persistCurrentTime(csrf);
      } catch (cause) {
        if (!(cause instanceof Error && (cause.message === 'Attempt conflicts with assessment state' || cause.message === 'Attempt expired')))
          throw cause;
      }
      if (scopeRef.current !== actionScope) return;
      const response = await attemptClient.advanceSection(attempt.id, expected, csrf);
      if (scopeRef.current !== actionScope) return;
      setAttempt(response.attempt);
      setIndex(0);
    } catch (cause) {
      if (scopeRef.current === actionScope) setError(cause instanceof Error ? cause.message : 'تعذر الانتقال للقسم التالي');
    } finally {
      if (scopeRef.current === actionScope) {
        actionRef.current = '';
        setBusy(false);
      }
    }
  }

  async function toggleReview() {
    if (!attempt || !question || busy || actionRef.current || draftChoice?.attemptId === attempt.id) return;
    const actionScope = scopeKey;
    actionRef.current = actionScope;
    setSavingAnswer(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (scopeRef.current !== actionScope) return;
      const response = await attemptClient.save(
        attempt.id,
        question.id,
        saved?.selectedOptionIndex ?? null,
        !saved?.markedForReview,
        csrf,
        questionTime(),
      );
      if (scopeRef.current !== actionScope) return;
      setAttempt(response.attempt);
    } catch (cause) {
      if (scopeRef.current === actionScope) {
        setError(cause instanceof Error ? cause.message : 'تعذر تحديث علامة المراجعة');
      }
    } finally {
      if (actionRef.current === actionScope) actionRef.current = '';
      if (scopeRef.current === actionScope) setSavingAnswer(false);
    }
  }

  function finishAttempt(completedAttempt: Attempt, completedResult: Result) {
    if (completedAttempt.showResultsReport === true) {
      const resultPath = `/assessment-results/${encodeURIComponent(completedResult.attemptId)}`;
      navigate(returnTo ? `${resultPath}?${new URLSearchParams({ returnTo })}` : resultPath, { replace: true });
    } else if (completedAttempt.showResultsReport === false && returnTo) {
      navigate(returnTo, { replace: true });
    } else {
      setResult(completedResult);
    }
  }

  async function submit() {
    if (!attempt || busy || actionRef.current || draftChoice?.attemptId === attempt.id) return;
    const actionScope = scopeKey;
    const inScope = () => mountedRef.current && scopeRef.current === actionScope;
    actionRef.current = actionScope;
    setBusy(true);
    setError('');
    setShowConfirmSubmit(false);
    try {
      const csrf = await getCsrfToken();
      if (!inScope()) return;
      try {
        await persistCurrentTime(csrf);
      } catch (cause) {
        if (!(cause instanceof Error && (cause.message === 'Attempt expired' || cause.message === 'Attempt already submitted')))
          throw cause;
      }
      if (!inScope()) return;
      const submitKey = attemptStorageKey('assessment-submit', `${user?.id || ''}:${attempt.id}`);
      // The API may have finalized the result before a transient error. Reuse
      // exactly the same submission key for both manual and timer-driven retries.
      for (let retry = 0; inScope(); retry += 1) {
        let response: { result: Result };
        try {
          response = await attemptClient.submit(attempt.id, submitKey, csrf);
        } catch (cause) {
          const retryable = cause instanceof AttemptHttpError
            ? [500, 502, 503, 504].includes(cause.status)
            : cause instanceof TypeError;
          if (!retryable || retry === 2) throw cause;
          await new Promise<void>((resolve) => window.setTimeout(resolve, 350 * (retry + 1)));
          continue;
        }
        if (inScope()) {
          if (user) removeAttemptBookmark(user.id, attempt.id);
          finishAttempt(attempt, response.result);
        }
        return;
      }
    } catch (cause) {
      if (inScope()) {
        setError(cause instanceof Error ? cause.message : 'تعذر تسليم الاختبار');
      }
    } finally {
      if (actionRef.current === actionScope) actionRef.current = '';
      if (inScope()) setBusy(false);
    }
  }

  useEffect(() => {
    if (!attempt?.sectionProgress?.finished || result || busy || actionRef.current || autoFinishedAttemptRef.current === attempt.id)
      return;
    autoFinishedAttemptRef.current = attempt.id;
    void submit();
  }, [attempt?.id, attempt?.sectionProgress?.finished, busy, result]);

  useEffect(() => {
    if (
      !attempt ||
      !question ||
      result ||
      attempt.status !== 'in_progress' ||
      attempt.sectionProgress?.finished ||
      (attempt.sectionProgress && question.sectionId !== attempt.sectionProgress.currentSectionId)
    )
      return;
    const interval = window.setInterval(() => {
      if (
        document.visibilityState !== 'visible' ||
        !document.hasFocus() ||
        actionRef.current ||
        draftChoice?.attemptId === attempt.id ||
        questionTime() <= (saved?.timeSpentSeconds || 0)
      )
        return;
      const actionScope = scopeKey;
      actionRef.current = actionScope;
      setSavingAnswer(true);
      void getCsrfToken()
        .then(persistCurrentTime)
        .catch(() => {
          if (scopeRef.current === actionScope) setError('تعذر حفظ وقت السؤال، أعد المحاولة عند استعادة الاتصال.');
        })
        .finally(() => {
          if (actionRef.current === actionScope) actionRef.current = '';
          if (scopeRef.current === actionScope) setSavingAnswer(false);
        });
    }, 15000);
    return () => window.clearInterval(interval);
  }, [
    attempt?.id,
    attempt?.status,
    question?.id,
    saved?.timeSpentSeconds,
    saved?.selectedOptionIndex,
    saved?.markedForReview,
    draftChoice?.attemptId,
    result,
    scopeKey,
  ]);

  return {
    user,
    loading,
    returnTo,
    returnLabel,
    attempt,
    result,
    busy,
    error,
    index,
    savingAnswer,
    draftChoice,
    showConfirmSubmit,
    setShowConfirmSubmit,
    showConfirmSection,
    setShowConfirmSection,
    secondsLeft,
    sectionSecondsLeft,
    elapsedSeconds,
    zoomImageUrl,
    setZoomImageUrl,
    answers,
    question,
    currentSection,
    requireAnswerBeforeNext,
    saved,
    currentAnswered,
    resolvedImageUrl,
    hasImage,
    isTahsili,
    imageEmbeddedOptions,
    answeredCount,
    unansweredCount,
    markedForReviewCount,
    isSaving,
    choose,
    changeQuestion,
    saveForLater,
    advanceSection,
    toggleReview,
    submit,
  };
}
