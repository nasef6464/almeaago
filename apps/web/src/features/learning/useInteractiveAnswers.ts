import { useEffect, useMemo, useReducer, useRef } from 'react';
import { ContentRequestError, contentClient } from '../content/api/content-client';

interface AnswerScope {
  accountId: string;
  canSync: boolean;
  courseId: string;
  lessonId: string;
  questionIds: string[];
  getCsrfToken: () => Promise<string>;
}

const INITIAL_TIMEOUT_MS = 4000;
const MAX_RETRY_MS = 60_000;
const BATCH_SIZE = 100;

function localIds(key: string): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function useInteractiveAnswers({ accountId, canSync, courseId, lessonId, questionIds, getCsrfToken }: AnswerScope) {
  // Recover the previous exact account/course/lesson cache. Guests never touch storage.
  const key = `almeaa_answered_v2:${JSON.stringify([accountId, courseId, lessonId])}`;
  const state = useMemo(() => {
    const ids = accountId && courseId && lessonId ? localIds(key) : [];
    return {
      ids: Array.from(new Set(ids)),
      set: new Set(ids),
      ready: false,
      localOnly: false,
      sync: null as (() => void) | null,
    };
  }, [accountId, courseId, lessonId, key]);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const csrfRef = useRef(getCsrfToken);
  csrfRef.current = getCsrfToken;

  function remember(ids: string[]) {
    const stored = new Set(accountId ? localIds(key) : []);
    const next = new Set([...state.set, ...stored, ...ids]);
    if (next.size !== state.set.size) {
      state.ids = Array.from(next);
      state.set = next;
      redraw();
    }
    if (!accountId || next.size === stored.size) return;
    try { localStorage.setItem(key, JSON.stringify(state.ids)); } catch { /* best effort */ }
  }

  useEffect(() => {
    if (!canSync || !accountId || !courseId || !lessonId || !questionIds.length) return;
    const valid = new Set(questionIds);
    let disposed = false;
    let running = false;
    let requested = false;
    let activeRequest: AbortController | undefined;
    let retryTimer: number | undefined;
    let retryDelay = 1500;

    function showState(localOnly: boolean) {
      if (!state.ready || state.localOnly !== localOnly) {
        state.ready = true;
        state.localOnly = localOnly;
        redraw();
      }
    }

    async function sync() {
      if (disposed) return;
      if (running) {
        requested = true;
        return;
      }
      window.clearTimeout(retryTimer);
      if (!navigator.onLine) {
        showState([...state.set].some(id => valid.has(id)));
        return;
      }
      running = true;
      requested = false;
      const controller = new AbortController();
      activeRequest = controller;
      let timer = window.setTimeout(() => controller.abort(), INITIAL_TIMEOUT_MS);
      const acknowledged = new Set<string>();
      const missing = () => state.ids.filter(id => valid.has(id) && !acknowledged.has(id));
      try {
        const result = await contentClient.lessonInteractiveAnswers(courseId, lessonId, controller.signal);
        if (disposed) return;
        if (result.accountId !== accountId) {
          showState(missing().length > 0);
          return;
        }
        for (const id of result.answeredQuestionIds) if (valid.has(id)) acknowledged.add(id);
        remember(Array.from(acknowledged));
        // Restore before mounting the player, but don't delay playback for writes.
        showState(missing().length > 0);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => controller.abort(), 12000);
        if (missing().length > 0) {
          const csrf = await csrfRef.current();
          if (disposed || controller.signal.aborted) throw new Error('Sync timed out');
          for (;;) {
            const ids = missing().slice(0, BATCH_SIZE);
            if (!ids.length) break;
            const saved = await contentClient.addLessonInteractiveAnswers(courseId, lessonId, accountId, ids, csrf, controller.signal);
            if (disposed) return;
            if (saved.accountId !== accountId) throw new ContentRequestError('Account changed', 403, {});
            for (const id of ids) acknowledged.add(id);
          }
        }
        retryDelay = 1500;
        showState(false);
      } catch (error) {
        if (disposed) return;
        showState(missing().length > 0);
        if (!(error instanceof ContentRequestError) || error.status === 408 || error.status === 429 || error.status >= 500) {
          retryTimer = window.setTimeout(() => void sync(), retryDelay);
          retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS);
        }
      } finally {
        window.clearTimeout(timer);
        running = false;
        if (requested && !disposed) void sync();
      }
    }

    function onReconnect() { void sync(); }
    function onStorage(event: StorageEvent) {
      if (event.key === key) {
        remember([]);
        void sync();
      }
    }
    state.sync = onReconnect;
    window.addEventListener('online', onReconnect);
    window.addEventListener('focus', onReconnect);
    window.addEventListener('storage', onStorage);
    void sync();
    return () => {
      disposed = true;
      state.sync = null;
      activeRequest?.abort();
      window.clearTimeout(retryTimer);
      window.removeEventListener('online', onReconnect);
      window.removeEventListener('focus', onReconnect);
      window.removeEventListener('storage', onStorage);
    };
  }, [accountId, canSync, courseId, key, lessonId, questionIds, state]);

  // Local cache may outlive an authored-question edit. Only IDs that are still
  // part of this lesson may affect the answer counter, the player checkpoints
  // or the upload queue; retired IDs stay harmlessly in local storage.
  const questionIdsKey = JSON.stringify(questionIds);
  const validQuestionIds = useMemo(() => new Set(questionIds), [questionIdsKey]);
  const visibleAnsweredIds = useMemo(
    () => state.ids.filter((id) => validQuestionIds.has(id)),
    [state.ids, validQuestionIds],
  );
  const visibleAnsweredSet = useMemo(() => new Set(visibleAnsweredIds), [visibleAnsweredIds]);
  return {
    answeredQuestionIds: visibleAnsweredSet,
    answeredIds: visibleAnsweredIds,
    loadingAnswers: canSync && questionIds.length > 0 && !state.ready,
    localOnly: canSync && questionIds.length > 0 && state.localOnly,
    recordAnswer(questionId: string) {
      if (!validQuestionIds.has(questionId)) return;
      const wasAnswered = state.set.has(questionId);
      remember([questionId]);
      if (canSync && !wasAnswered && !state.localOnly) {
        state.localOnly = true;
        redraw();
      }
      state.sync?.();
    },
  };
}
