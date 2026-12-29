import type { ResultListItem } from './api/attempt-client';

// This describes loaded repeat attempts. Version identity and matching question
// count are necessary, not sufficient, for psychometric equivalence. It never
// estimates growth, readiness, or a scaled score.
export function compareLoadedAttempts(attempts: readonly ResultListItem[]) {
  const latest = attempts[0];
  const eligible = (attempt: ResultListItem) => attempt.showResultsReport === true &&
    Number.isFinite(attempt.score) && attempt.score >= 0 && attempt.score <= 100;
  const baseline = latest && eligible(latest) && latest.assessmentId &&
    Number.isInteger(latest.assessmentVersion) && latest.assessmentVersion > 0 &&
    Number.isInteger(latest.totalQuestions) && latest.totalQuestions > 0 &&
    (latest.assessmentKind === 'normal' || latest.assessmentKind === 'mock');
  const scores = baseline ? attempts.filter(attempt =>
    eligible(attempt) && attempt.assessmentId === latest.assessmentId &&
    attempt.assessmentVersion === latest.assessmentVersion &&
    attempt.assessmentKind === latest.assessmentKind &&
    attempt.totalQuestions === latest.totalQuestions
  ).map(attempt => attempt.score) : [];
  return {
    scores,
    best: scores.length ? Math.max(...scores) : null,
    delta: scores.length > 1 ? Number((scores[0] - scores[scores.length - 1]).toFixed(1)) : null,
  };
}
