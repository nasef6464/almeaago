export const ATTEMPT_BUDGET_EXHAUSTED_CODE = 'assessment_attempt_budget_exhausted';

export const PREPARED_QUIZ_EXHAUSTED_MESSAGE = 'استُنفدت محاولاتك في هذا الاختبار. تواصل مع الإدارة إن كنت تحتاج محاولة إضافية.';
export const PREPARED_QUIZ_STALE_MESSAGE = 'لم يعد هذا البدء صالحًا: المحاولة السابقة انتهت أو أُرسلت. أعد المحاولة لبدء محاولة جديدة.';
export const PREPARED_QUIZ_GENERIC_MESSAGE = 'تعذر بدء الاختبار. تحقق من إتاحته وحاول مرة أخرى.';

export type PreparedQuizStartFailureKind = 'exhausted' | 'stale' | 'generic';

export interface PreparedQuizStartFailure {
  kind: PreparedQuizStartFailureKind;
  message: string;
  // Keep the tab's start key unless the server proved it dead. A stale-key
  // 409 means the key resolves to an expired or submitted attempt, so it must
  // never be replayed. An ambiguous failure (network drop, 5xx) may have
  // committed the attempt already, so replaying the same key is what keeps the
  // retry on that attempt instead of starting a second one and burning budget.
  clearStartKey: boolean;
  refresh: boolean;
}

export interface PreparedQuizStartError {
  status?: number;
  code?: string;
}

// preparedQuizStartFailure classifies a failed prepared-quiz start. Only the
// budget answer (409 with the exhausted code) is the learner's attempt state;
// every other 409 on the attempt routes is a stale start key, and treating it
// as exhaustion would both misreport the state and resend an unusable key.
export function preparedQuizStartFailure(cause: PreparedQuizStartError | null | undefined): PreparedQuizStartFailure {
  const status = cause?.status ?? 0;
  const code = cause?.code ?? '';
  if (status === 409 && code === ATTEMPT_BUDGET_EXHAUSTED_CODE) {
    return { kind: 'exhausted', message: PREPARED_QUIZ_EXHAUSTED_MESSAGE, clearStartKey: false, refresh: true };
  }
  if (status === 409) {
    // The card's own data is unchanged (it is still startable), so a reload
    // would only wipe the explanation: keep it and let the retry run fresh.
    return { kind: 'stale', message: PREPARED_QUIZ_STALE_MESSAGE, clearStartKey: true, refresh: false };
  }
  return { kind: 'generic', message: PREPARED_QUIZ_GENERIC_MESSAGE, clearStartKey: false, refresh: false };
}
