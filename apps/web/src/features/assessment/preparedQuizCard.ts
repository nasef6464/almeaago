export interface PreparedQuizBudget {
  attemptCount?: number;
  maxAttempts?: number;
  canStart?: boolean;
  inProgressAttemptId?: string;
}

export interface PreparedQuizCardView {
  attemptCount: number;
  maxAttempts: number;
  canStart: boolean;
  exhausted: boolean;
  resumeAttemptId: string;
  attemptsLabel: string;
  startLabel: string;
}

// preparedQuizCardView turns the server's attempt budget into the card's
// labels. The server is authoritative (canStart); the local comparison only
// covers a card served by an older backend that predates the budget fields, so
// a deploy skew never freezes the learner out of a quiz they can still start.
export function preparedQuizCardView(card: PreparedQuizBudget): PreparedQuizCardView {
  const attemptCount = Math.max(0, Number(card.attemptCount) || 0);
  const maxAttempts = Math.max(0, Number(card.maxAttempts) || 0);
  const hasBudget = maxAttempts > 0;
  const canStart = typeof card.canStart === 'boolean' ? card.canStart : !hasBudget || attemptCount < maxAttempts;
  return {
    attemptCount,
    maxAttempts,
    canStart,
    exhausted: !canStart,
    resumeAttemptId: (card.inProgressAttemptId || '').trim(),
    attemptsLabel: hasBudget ? `المحاولات ${attemptCount} من ${maxAttempts}` : '',
    startLabel: canStart ? 'ابدأ الاختبار' : 'استُنفدت المحاولات',
  };
}

// preparedQuizzesVisibleFor mirrors the server rule behind
// GET /assessments/prepared-available (students only). Guests still see the
// section, because it carries their sign-in call to action.
export function preparedQuizzesVisibleFor(user: { roles?: readonly string[] } | null): boolean {
  if (!user) return true;
  return Array.isArray(user.roles) && user.roles.includes('student');
}
