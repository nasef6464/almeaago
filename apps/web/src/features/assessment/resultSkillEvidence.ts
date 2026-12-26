import type { ResultDetail } from './api/attempt-client';

export type ResultSkill = NonNullable<ResultDetail['skillAnalysis']>['items'][number];
export type DiagnosticStatus = 'strong' | 'average' | 'weak' | 'insufficient';

// Older or incomplete responses cannot establish how many answers were actually
// observed. Do not infer diagnosis from offered questions or the raw grade.
export function skillDiagnosticStatus(skill: ResultSkill): DiagnosticStatus {
  const count = skill.answeredCount;
  const accuracy = skill.answeredAccuracy;
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 3 || count > skill.questionCount ||
      typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100 ||
      !['strong', 'average', 'weak'].includes(skill.status)) return 'insufficient';
  return skill.status as DiagnosticStatus;
}

export function skillDiagnosticAccuracy(skill: ResultSkill): number | undefined {
  return skillDiagnosticStatus(skill) === 'insufficient' ? undefined : skill.answeredAccuracy;
}

export function skillEvidenceText(skill: ResultSkill): string {
  const count = skill.answeredCount;
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > skill.questionCount) {
    return `${skill.correctCount} صحيحة من ${skill.questionCount} أسئلة · عدد الإجابات غير متاح`;
  }
  const left = skill.questionCount - count;
  return `${skill.correctCount} صحيحة من ${count} مجاب عنها · ${left} دون إجابة`;
}

export function skillNeedsFollowUp(skill: ResultSkill): boolean {
  const status = skillDiagnosticStatus(skill);
  return status === 'weak' || status === 'average';
}

export function formatResultPercent(score: number): string {
  return Number.isFinite(score) ? String(Number(score.toFixed(1))) : '—';
}
