import type { Attempt, SavedAnswer } from '../api/attempt-client';

const isAnswered = (answer: SavedAnswer) =>
  answer.selectedOptionIndex != null || Boolean(answer.textAnswer?.trim());

// Runner progress counters derived from the attempt the server returned.
export function attemptProgress(attempt: Attempt | null, answers: Map<string, SavedAnswer>) {
  const saved = Array.from(answers.values());
  const answeredCount = saved.filter(isAnswered).length;
  const totalQuestions = attempt?.totalQuestions ?? attempt?.questions?.length ?? 0;
  return {
    answeredCount,
    unansweredCount: Math.max(0, totalQuestions - answeredCount),
    markedForReviewCount: saved.filter((answer) => answer.markedForReview).length,
  };
}
