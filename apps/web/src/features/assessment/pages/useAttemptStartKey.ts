import { useCallback, useState } from 'react';
import type { Attempt, Result } from '../api/attempt-client';
import { attemptStorageKey, forgetAttemptStorageKey } from './attemptHelpers';
import { finalizeExpiredAttempt } from './attemptCompletion';

export type StartResolution = 'live' | 'finished' | 'expired';

// The direct start page keeps one start key per browser tab so that a reload
// resumes the same attempt. The key must not outlive its attempt: the API
// resolves a repeated start key back to the attempt it created, so a key left
// behind by a finished attempt would replay that attempt instead of opening a
// new one on the next Retake in the same tab.
export function useAttemptStartKey(
  userId: string,
  assessmentId: string,
  onFinished: (attempt: Attempt, result: Result) => void,
) {
  const [finishedReplay, setFinishedReplay] = useState<Attempt | null>(null);
  const [expired, setExpired] = useState<Attempt | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [restartToken, setRestartToken] = useState(0);
  const scope = `${userId}:${assessmentId}`;
  const key = useCallback(() => attemptStorageKey('assessment-start', scope), [scope]);
  const reset = useCallback(() => {
    setFinishedReplay(null);
    setExpired(null);
    setRecoveryError('');
  }, []);
  // Reports how the start resolved. A finished attempt must never open the
  // runner, and an expired one keeps its key until it is finalized so the retry
  // path cannot mint a second attempt while the old one is still open.
  const settle = useCallback((attempt: Attempt): StartResolution => {
    if (attempt.status === 'in_progress') return 'live';
    if (attempt.status === 'expired') {
      setExpired(attempt);
      return 'expired';
    }
    forgetAttemptStorageKey('assessment-start', scope);
    setFinishedReplay(attempt);
    return 'finished';
  }, [scope]);
  const clear = useCallback((finishedAssessmentId: string) => {
    // Only the assessment this tab started can spend the key.
    if (finishedAssessmentId !== assessmentId) return;
    forgetAttemptStorageKey('assessment-start', scope);
  }, [assessmentId, scope]);
  const restart = useCallback(() => {
    forgetAttemptStorageKey('assessment-start', scope);
    setRestartToken((value) => value + 1);
  }, [scope]);
  // Finalizes an attempt whose deadline passed without a submission, so its
  // saved answers get a result instead of the attempt staying open.
  const recoverExpired = useCallback(async (attempt: Attempt, csrf: string) => {
    setRecovering(true);
    setRecoveryError('');
    const result = await finalizeExpiredAttempt(attempt, userId, csrf);
    setRecovering(false);
    if (!result) {
      setRecoveryError('تعذر تسليم المحاولة المنتهية. أعد المحاولة.');
      return;
    }
    forgetAttemptStorageKey('assessment-start', scope);
    setExpired(null);
    onFinished(attempt, result);
  }, [onFinished, scope, userId]);
  return { finishedReplay, expired, recovering, recoveryError, restartToken, key, reset, settle, clear, restart, recoverExpired };
}
