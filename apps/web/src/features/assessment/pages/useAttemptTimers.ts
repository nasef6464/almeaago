import { useEffect, useRef, useState } from 'react';
import { attemptClient, type Attempt, type Result } from '../api/attempt-client';

interface TimerOptions {
  attempt: Attempt | null;
  result: Result | null;
  busy: boolean;
  actionRef: React.RefObject<string>;
  draftChoice: { attemptId: string } | null;
  setDraftChoice: (choice: null) => void;
  submit: () => Promise<void>;
  scopeKey: string;
  scopeRef: React.RefObject<string>;
  setIndex: (index: number) => void;
  setShowConfirmSection: (show: boolean) => void;
  setAttempt: (attempt: Attempt) => void;
  setError: (message: string) => void;
}

export function useAttemptTimers({
  attempt, result, busy, actionRef, draftChoice, setDraftChoice, submit,
  scopeKey, scopeRef, setIndex, setShowConfirmSection, setAttempt, setError,
}: TimerOptions) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [sectionSecondsLeft, setSectionSecondsLeft] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const deadlineRef = useRef<number | null>(null);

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
  }, [attempt?.id, attempt?.expiresAt, result, busy, draftChoice?.attemptId, actionRef, setDraftChoice]);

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
    actionRef,
    scopeRef,
    setAttempt,
    setError,
    setIndex,
    setShowConfirmSection,
  ]);

  return { secondsLeft, sectionSecondsLeft, elapsedSeconds };
}
