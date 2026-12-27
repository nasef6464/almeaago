import { attemptClient, type Attempt, type Result } from '../api/attempt-client';
import { attemptStorageKey } from './attemptHelpers';

// Where the runner goes once an attempt is finished: the result page, the page
// the learner came from, or nowhere (the runner shows the result in place).
export function finishAttemptNavigation(
  completedAttempt: Attempt,
  completedResult: Result,
  returnTo: string,
): { path: string; replace: boolean } | null {
  if (completedAttempt.showResultsReport === true) {
    const resultPath = `/assessment-results/${encodeURIComponent(completedResult.attemptId)}`;
    return { path: returnTo ? `${resultPath}?${new URLSearchParams({ returnTo })}` : resultPath, replace: true };
  }
  if (completedAttempt.showResultsReport === false && returnTo) return { path: returnTo, replace: true };
  return null;
}

export function finishAttemptHandler(deps: {
  navigate: (path: string, options: { replace: boolean }) => void;
  setResult: (result: Result) => void;
  returnTo: string;
  clearStartKey: (assessmentId: string) => void;
}) {
  return (completedAttempt: Attempt, completedResult: Result) => {
    deps.clearStartKey(completedAttempt.assessmentId);
    const target = finishAttemptNavigation(completedAttempt, completedResult, deps.returnTo);
    if (target) deps.navigate(target.path, { replace: target.replace });
    else deps.setResult(completedResult);
  };
}

// A direct attempt whose deadline passed is not final: the backend still accepts
// it for finalization and no result row exists yet. Submit it with the same
// idempotent key the runner uses, so the attempt stops counting as open and a
// result exists before any result link is shown.
export async function finalizeExpiredAttempt(attempt: Attempt, userId: string, csrf: string): Promise<Result | null> {
  try {
    const submitted = await attemptClient.submit(
      attempt.id,
      attemptStorageKey('assessment-submit', `${userId}:${attempt.id}`),
      csrf,
    );
    return submitted.result;
  } catch {
    return null;
  }
}

// Copy for a start that resolved to an attempt this tab can no longer run.
export function finishedReplayCopy(attempt: Attempt): { body: string; reviewable: boolean } {
  if (attempt.status !== 'submitted') {
    return { body: 'انتهت هذه المحاولة دون تسليم، ولا يمكن استئنافها من نفس التبويب. ابدأ محاولة جديدة إن أردت.', reviewable: false };
  }
  if (attempt.showResultsReport === false) {
    return { body: 'تم تسجيل إكمال هذه المحاولة، ولا يمكن إعادتها من نفس التبويب. ابدأ محاولة جديدة إن أردت.', reviewable: false };
  }
  return { body: 'هذه المحاولة مُسلَّمة بالفعل، ولا يمكن إعادتها من نفس التبويب. راجع نتيجتك، أو ابدأ محاولة جديدة.', reviewable: true };
}
