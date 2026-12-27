import { useAttemptTimers } from './useAttemptTimers';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { attemptClient, AttemptHttpError, type Attempt, type Result } from '../api/attempt-client';
import { returnPathLabel, safeReturnPath } from '../navigation/returnPath';
import { readSavedAttempts, removeAttemptBookmark, saveAttemptBookmark } from '../navigation/savedAttempts';
import { useQuestionActiveTime } from '../useQuestionActiveTime';
import { attemptStorageKey, recoverLockedPracticeAttempt, resolveQuestionImageUrl } from './attemptHelpers';
import { useAttemptStartKey } from './useAttemptStartKey';
import { finishAttemptHandler } from './attemptCompletion';
import { attemptProgress } from './attemptProgress';

export function useAssessmentAttempt() {
  const { assessmentId = '', attemptId = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTo = safeReturnPath(searchParams.get('returnTo'));
  const expectedParam = searchParams.get('expectedAssessmentVersion');
  const expectedVersion = expectedParam === null ? undefined : Number(expectedParam);
  const retryFrom = searchParams.get('retryFrom') || '';
  const retryResultPath = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(retryFrom)
    ? `/assessment-results/${retryFrom}${returnTo ? `?${new URLSearchParams({ returnTo })}` : ''}` : '';
  const returnLabel = returnPathLabel(returnTo);
  const { user, loading, getCsrfToken } = useAuth();

  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const finishRef = useRef<(completedAttempt: Attempt, completedResult: Result) => void>(() => {});
  const startKey = useAttemptStartKey(user?.id || '', assessmentId, `${user?.id || ''}:${assessmentId}:${attemptId}:${returnTo}:${expectedParam}`, (completedAttempt, completedResult) =>
    finishRef.current(completedAttempt, completedResult), expectedVersion);
  // Only the direct start route may spend this tab's assessment-start key.
  const finishAttempt = finishAttemptHandler({ navigate, setResult, returnTo,
    clearStartKey: (finishedAssessmentId) => { if (!attemptId) startKey.clear(finishedAssessmentId); } });
  finishRef.current = finishAttempt;
  const finalizeExpired = async () => { if (startKey.expired && !busy) await startKey.recoverExpired(startKey.expired, getCsrfToken); };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [draftChoice, setDraftChoice] = useState<{ attemptId: string; questionId: string; option: number } | null>(null);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [showConfirmSection, setShowConfirmSection] = useState(false);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  const actionRef = useRef('');
  const autoFinishedAttemptRef = useRef('');
  const scopeKey = `${user?.id || ''}:${assessmentId}:${attemptId}:${expectedParam}`;
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;
  const getCsrfRef = useRef(getCsrfToken);
  getCsrfRef.current = getCsrfToken;

  useEffect(() => {
    if (loading || !user) return;
    let active = true;
    setAttempt(null);
    setResult(null);
    startKey.reset();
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
          if ((retryFrom && expectedParam === null) ||
              (expectedVersion !== undefined && (!/^\d{1,10}$/.test(expectedParam || '') || !Number.isInteger(expectedVersion) || expectedVersion < 1 || expectedVersion > 2147483647))) {
            throw new Error('Assessment revision changed');
          }
          const csrf = await getCsrfRef.current();
          if (!active) return;
          const response = await attemptClient.start(
            assessmentId,
            startKey.key(),
            csrf,
            expectedVersion,
          );
          if (!active) return;
          // A start that still resolves to a finished attempt must not open the runner.
          const resolution = startKey.settle(response.attempt);
          if (resolution === 'live') setAttempt(response.attempt);
          else if (resolution === 'recover') await startKey.recoverExpired(response.attempt, async () => csrf);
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
  }, [assessmentId, attemptId, loading, returnTo, user?.id, startKey.restartToken, expectedParam, retryFrom]);

  const { secondsLeft, sectionSecondsLeft, elapsedSeconds } = useAttemptTimers({
    attempt, result, busy, actionRef, draftChoice, setDraftChoice, submit,
    scopeKey, scopeRef, setIndex, setShowConfirmSection, setAttempt, setError,
  });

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
  const imageEmbeddedOptions = question?.optionsEmbeddedInImage === true; // only legacy clipped questions hide written content

  const { answeredCount, unansweredCount, markedForReviewCount } = attemptProgress(attempt, answers);

  const isSaving = savingAnswer || busy || draftChoice?.attemptId === attempt?.id;

  async function choose(option: number) {
    if (!attempt || !question || busy || actionRef.current || saved?.answerLocked) return;
    if (attempt.practiceFeedbackMode === 'after_answer' && draftChoice?.attemptId === attempt.id && draftChoice.questionId === question.id && draftChoice.option !== option) return;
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
        // On expiration, unblock finalization of the answers accepted before the deadline.
        if (cause instanceof Error && cause.message === 'Attempt expired') setDraftChoice(null);
        const recovered = await recoverLockedPracticeAttempt(attempt, selectedQuestionId, cause);
        if (scopeRef.current !== actionScope) return;
        if (recovered) {
          setAttempt(recovered);
          setDraftChoice(null);
          setError('تم استعادة إجابتك المحفوظة بالفعل.');
        } else {
          setError(cause instanceof Error ? cause.message : 'تعذر حفظ الإجابة');
        }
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

  async function submit() {
    if (!attempt || busy || actionRef.current || draftChoice?.attemptId === attempt.id) return;
    const actionScope = scopeKey;
    const inScope = startKey.capture();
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
      if (inScope()) { if (actionRef.current === actionScope) actionRef.current = ''; setBusy(false); }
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
    retryResultPath,
    attempt,
    result,
    finishedReplay: startKey.finishedReplay, startNewAttempt: startKey.restart,
    expiredReplay: startKey.expired, expiredBusy: startKey.recovering, expiredError: startKey.recoveryError, finalizeExpired,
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
