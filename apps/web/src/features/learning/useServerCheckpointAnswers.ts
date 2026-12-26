import { useEffect, useMemo, useState } from 'react';
import { contentClient } from '../content/api/content-client';

interface Scope {
  accountId: string;
  canSync: boolean;
  kind: 'courses' | 'foundation';
  contextId: string;
  lessonId: string;
  revision?: number;
  questionIds: string[];
  getCsrfToken: () => Promise<string>;
}

// A required checkpoint can only be restored from the server or from a
// successful server grading response in this exact loaded scope.
export function useServerCheckpointAnswers({ accountId, canSync, kind, contextId, lessonId, revision, questionIds, getCsrfToken }: Scope) {
  const key = JSON.stringify([accountId, kind, contextId, lessonId, revision, questionIds]);
  const state = useMemo(() => ({ key, ids: new Set<string>(), alive: true, ready: false }), [key]);
  const [, redraw] = useState(0);
  useEffect(() => {
    state.alive = true;
    const controller = new AbortController();
    if (!canSync || !questionIds.length) return () => { state.alive = false; controller.abort(); };
    contentClient.checkpointResults(kind, contextId, lessonId, controller.signal).then(result => {
      if (!state.alive || result.accountId !== accountId) return;
      for (const id of result.answeredQuestionIds) if (questionIds.includes(id)) state.ids.add(id);
    }).catch(() => { /* no unverified required progress is restored */ }).finally(() => {
      if (state.alive) { state.ready = true; redraw(n => n + 1); }
    });
    return () => { state.alive = false; controller.abort(); };
  }, [state, canSync, kind, contextId, lessonId, accountId, questionIds]);
  function recordAnswer(id: string) {
    if (state.alive && questionIds.includes(id) && !state.ids.has(id)) {
      state.ids.add(id); redraw(n => n + 1);
    }
  }
  async function gradeQuestion(questionId: string, selectedOptionIndex?: number) {
    if (!revision || !questionIds.includes(questionId)) throw new Error('تعذر التحقق من إصدار السؤال. أعد تحميل الدرس.');
    const csrf = accountId ? await getCsrfToken() : '';
    if (!state.alive) throw new Error('تغير سياق الدرس');
    const result = await contentClient.submitCheckpoint(kind, contextId, lessonId,
      { accountId, questionId, checkpointRevision: revision, selectedOptionIndex, dismiss: selectedOptionIndex === undefined }, csrf);
    if (!state.alive || result.accountId !== accountId) throw new Error('تغير سياق الدرس أو الحساب');
    if (result.completed) recordAnswer(questionId);
    return result;
  }
  return { answeredQuestionIds: new Set(state.ids), answeredIds: Array.from(state.ids), recordAnswer,
    gradeQuestion, loadingAnswers: canSync && questionIds.length > 0 && !state.ready, localOnly: false };
}
