import { useCallback, useEffect, useRef, useState } from 'react';
import { AttemptHttpError, type Attempt, type Result } from '../api/attempt-client';
import { attemptStorageKey, forgetAttemptStorageKey } from './attemptHelpers';
import { finalizeExpiredAttempt } from './attemptCompletion';

export type StartResolution = 'live' | 'finished' | 'recover';

// A tab key belongs to one direct attempt. Recovery must not mutate a later
// route, actor, or restart generation even if the old submit completes.
export function useAttemptStartKey(
  userId: string,
  assessmentId: string,
  routeScope: string,
  onFinished: (attempt: Attempt, result: Result) => void,
  expectedVersion?: number,
) {
  const [finishedReplay, setFinishedReplay] = useState<Attempt | null>(null);
  const [expired, setExpired] = useState<Attempt | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [restartToken, setRestartToken] = useState(0);
  const scope = `${userId}:${assessmentId}${expectedVersion ? `:retry:${expectedVersion}` : ""}`;
  const routeRef = useRef(routeScope);
  routeRef.current = routeScope;
  const generation = useRef(0);
  const pending = useRef(false);
  const ownedStartKey = useRef('');
  useEffect(() => () => { generation.current += 1; pending.current = false; }, []);
  const key = useCallback(() => {
    ownedStartKey.current = attemptStorageKey('assessment-start', scope);
    return ownedStartKey.current;
  }, [scope]);
  const clearOwned = useCallback(() => {
    if (ownedStartKey.current && sessionStorage.getItem(`assessment-start:${scope}`) === ownedStartKey.current)
      forgetAttemptStorageKey('assessment-start', scope);
  }, [scope]);
  const reset = useCallback(() => {
    generation.current += 1;
    pending.current = false;
    ownedStartKey.current = '';
    setFinishedReplay(null);
    setExpired(null);
    setRecovering(false);
    setRecoveryError('');
  }, []);
  const settle = useCallback((attempt: Attempt): StartResolution => {
    if (attempt.status === 'in_progress') return 'live';
    // A committed result may still lack learning evidence if the previous
    // submit returned a transient error. Retry only a retained submission key.
    if (attempt.status === 'expired' || (attempt.status === 'submitted' &&
      sessionStorage.getItem(`assessment-submit:${userId}:${attempt.id}`))) {
      setExpired(attempt);
      return 'recover';
    }
    clearOwned();
    setFinishedReplay(attempt);
    return 'finished';
  }, [clearOwned, userId]);
  const clear = useCallback((finishedAssessmentId: string) => {
    if (finishedAssessmentId === assessmentId) clearOwned();
  }, [assessmentId, clearOwned]);
  const restart = useCallback(() => {
    generation.current += 1;
    clearOwned();
    setRestartToken((value) => value + 1);
  }, [clearOwned]);
  const capture = useCallback(() => {
    const capturedGeneration = generation.current;
    const capturedStartKey = ownedStartKey.current;
    return () => routeRef.current === routeScope && generation.current === capturedGeneration && ownedStartKey.current === capturedStartKey;
  }, [routeScope]);
  const recoverExpired = useCallback(async (attempt: Attempt, getCsrf: () => Promise<string>) => {
    if (routeRef.current !== routeScope || pending.current) return;
    const current = capture();
    const retainedKey = sessionStorage.getItem(`assessment-submit:${userId}:${attempt.id}`);
    if (attempt.status === 'submitted' && !retainedKey) {
      clearOwned();
      setExpired(null);
      setFinishedReplay(attempt);
      return;
    }
    pending.current = true;
    setRecovering(true);
    setRecoveryError('');
    try {
      const csrf = await getCsrf();
      if (!current()) return;
      const result = await finalizeExpiredAttempt(attempt, userId, csrf, retainedKey);
      if (!current()) return;
      clearOwned();
      setExpired(null);
      if (attempt.status === 'submitted') setFinishedReplay(attempt);
      else onFinished(attempt, result);
    } catch (cause) {
      if (!current()) return;
      // Another browser may have submitted using a different key. It has a
      // canonical result; never manufacture a new submit key to read it.
      if (attempt.status === 'submitted' && cause instanceof AttemptHttpError &&
        cause.status === 409 && cause.message === 'Attempt already submitted') {
        clearOwned();
        setExpired(null);
        setFinishedReplay(attempt);
      } else {
        setRecoveryError(attempt.status === 'submitted'
          ? 'تعذر استكمال حفظ بيانات هذه المحاولة. أعد المحاولة.'
          : 'تعذر تسليم المحاولة المنتهية. أعد المحاولة.');
      }
    } finally {
      if (current()) { pending.current = false; setRecovering(false); }
    }
  }, [capture, clearOwned, onFinished, routeScope, userId]);
  return { finishedReplay, expired, recovering, recoveryError, restartToken, key, reset, settle, clear, restart, capture, recoverExpired };
}
