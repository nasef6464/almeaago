export const ATTEMPT_BUDGET_EXHAUSTED_CODE = 'assessment_attempt_budget_exhausted';
export const ATTEMPT_STALE_CODES = ['assessment_attempt_expired', 'assessment_attempt_submitted', 'assessment_attempt_result_unavailable'] as const;

// A backend that predates the codes answers the same 409s with these exact
// messages. They are the only legacy answers that prove the start key dead; the
// old generic budget conflict is deliberately absent, so it stays neutral.
export const LEGACY_STALE_MESSAGES = ['Attempt expired', 'Attempt already submitted', 'Result unavailable'] as const;

export const PREPARED_QUIZ_EXHAUSTED_MESSAGE = 'استُنفدت محاولاتك في هذا الاختبار. تواصل مع الإدارة إن كنت تحتاج محاولة إضافية.';
export const PREPARED_QUIZ_STALE_MESSAGE = 'لم يعد هذا البدء صالحًا: المحاولة السابقة انتهت أو أُرسلت. أعد المحاولة لبدء محاولة جديدة.';
export const PREPARED_QUIZ_NEUTRAL_MESSAGE = 'تعذر بدء الاختبار الآن. حدّثنا قائمة الاختبارات؛ راجع المحاولات المتاحة وحاول مرة أخرى.';
export const PREPARED_QUIZ_GENERIC_MESSAGE = 'تعذر بدء الاختبار. تحقق من إتاحته وحاول مرة أخرى.';

export type PreparedQuizStartFailureKind = 'exhausted' | 'stale' | 'neutral' | 'generic';

export interface PreparedQuizStartFailure {
  kind: PreparedQuizStartFailureKind;
  message: string;
  // Keep the tab's start key unless the server proved it dead. A stale answer
  // (coded, or a legacy stale message) means the key resolves to an expired or
  // submitted attempt, so it must never be replayed. Everything else may have
  // committed the attempt already (startDirect commits before the readback), so
  // replaying the same key keeps a retry on that attempt instead of starting a
  // second one and spending another budget slot.
  clearStartKey: boolean;
  refresh: boolean;
}

export interface PreparedQuizStartError {
  status?: number;
  code?: string;
  message?: string;
}

function isStaleCode(code: string): boolean {
  return (ATTEMPT_STALE_CODES as readonly string[]).includes(code);
}

function isLegacyStaleMessage(message: string): boolean {
  const text = message.trim().toLowerCase();
  return (LEGACY_STALE_MESSAGES as readonly string[]).some(known => known.toLowerCase() === text);
}

// preparedQuizStartFailure classifies a failed prepared-quiz start without
// claiming anything the server did not say. Only the budget code is the
// learner's attempt state; a stale code or a legacy stale message proves the
// key is dead. Any other 409 - including the uncoded generic conflict an older
// backend answers a spent budget with - stays neutral: refresh the card so the
// real state shows, keep the key, and name no reason.
export function preparedQuizStartFailure(cause: PreparedQuizStartError | null | undefined): PreparedQuizStartFailure {
  const status = cause?.status ?? 0;
  const code = cause?.code ?? '';
  const message = cause?.message ?? '';
  if (status !== 409) {
    return { kind: 'generic', message: PREPARED_QUIZ_GENERIC_MESSAGE, clearStartKey: false, refresh: false };
  }
  if (code === ATTEMPT_BUDGET_EXHAUSTED_CODE) {
    return { kind: 'exhausted', message: PREPARED_QUIZ_EXHAUSTED_MESSAGE, clearStartKey: false, refresh: true };
  }
  if (isStaleCode(code) || isLegacyStaleMessage(message)) {
    return { kind: 'stale', message: PREPARED_QUIZ_STALE_MESSAGE, clearStartKey: true, refresh: false };
  }
  return { kind: 'neutral', message: PREPARED_QUIZ_NEUTRAL_MESSAGE, clearStartKey: false, refresh: true };
}
