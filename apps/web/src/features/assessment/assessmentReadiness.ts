import type { AssessmentSummary } from './api/assessment-types';

/** Explains why a published assessment still may not reach learners. */
export function assessmentReadinessIssue(
  row: Pick<AssessmentSummary, 'isPublished' | 'isVisible' | 'ownerType' | 'kind' | 'placementCount'>,
): string | null {
  if (!row.isPublished) return null;
  if (row.isVisible === false) return 'منشور لكنه مخفي عن الطلاب';
  if (row.ownerType === 'platform' && row.kind === 'normal' && row.placementCount === 0) {
    return 'منشور لكنه غير مرئي للطلاب — لا يوجد مكان ظهور لهذا الإصدار';
  }
  return null;
}
