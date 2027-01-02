import type { MasteryReadiness } from './review-mastery-client';

const readinessStatuses = new Set([
  'needs_measurement',
  'building',
  'ready_for_recheck',
  'ready_to_advance',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

// The readiness endpoint contract requires every field below, including a
// parseable evaluatedAt and a policy version. Reject a malformed payload at
// the client boundary instead of rendering it as a measurement (or as
// "Invalid Date"). A null readiness remains an explicit no-panel response
// for callers that stub or defer this optional summary.
export function parseMasteryReadiness(value: unknown): MasteryReadiness | null {
  if (value === null) return null;
  if (!isRecord(value)) throw new Error('Invalid mastery readiness response');

  const {
    score, status, mastery, coverage, evidenceConfidence, recency,
    totalSkills, reliableSkills, totalEvidence, explanation,
    policyVersion, evaluatedAt,
  } = value;

  if (
    !isFiniteNumber(score) ||
    typeof status !== 'string' || !readinessStatuses.has(status) ||
    !isFiniteNumber(mastery) ||
    !isFiniteNumber(coverage) ||
    !isFiniteNumber(evidenceConfidence) ||
    !isFiniteNumber(recency) ||
    !isNonNegativeInteger(totalSkills) ||
    !isNonNegativeInteger(reliableSkills) ||
    !isNonNegativeInteger(totalEvidence) ||
    typeof explanation !== 'string' || !explanation.trim() ||
    typeof policyVersion !== 'string' || !policyVersion.trim() ||
    typeof evaluatedAt !== 'string' || !evaluatedAt.trim() ||
    Number.isNaN(Date.parse(evaluatedAt))
  ) {
    throw new Error('Invalid mastery readiness response');
  }

  return value as unknown as MasteryReadiness;
}
