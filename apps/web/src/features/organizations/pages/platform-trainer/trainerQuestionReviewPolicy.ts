import type { TaxonomyCore, TrainerScope } from '../../../content/api/content-types';
import type { QuestionSummary } from '../../../questionbank/api/questionbank-client';

type ReviewRow = Pick<QuestionSummary, 'assignedReviewerId' | 'assignedTeacherId' | 'ownerType' | 'ownerId' | 'workflowStatus' | 'pathId' | 'subjectId'>;

export function hasTrainerReviewGrant(actor: string | undefined, scope: TrainerScope | null) {
  return Boolean(actor && scope?.userId === actor &&
    scope.permissions?.manageQuestions === true && scope.permissions.canPublish === true);
}

// Shared by the table, continuous view and both write paths. The API checks
// active grants and assignments again when the decision is submitted.
export function canDecideTrainerQuestion(actor: string | undefined, scope: TrainerScope | null,
  taxonomy: TaxonomyCore | null, row: ReviewRow) {
  if (!scope || !hasTrainerReviewGrant(actor, scope) || row.workflowStatus !== 'pending_review' ||
    row.assignedReviewerId !== actor || row.assignedTeacherId === actor ||
    (row.ownerType === 'teacher' && row.ownerId === actor)) return false;
  return (scope.pathIds.includes(row.pathId) || scope.subjectIds.includes(row.subjectId)) &&
    Boolean(taxonomy?.subjects.some(subject => subject.id === row.subjectId && subject.pathId === row.pathId));
}
