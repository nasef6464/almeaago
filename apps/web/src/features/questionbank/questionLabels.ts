import type { QuestionType, QuestionWorkflowStatus } from './api/questionbank-client';

export const questionStatusLabel: Record<QuestionWorkflowStatus, string> = {
  draft: 'مسودة',
  pending_review: 'بانتظار المراجعة',
  approved: 'معتمد',
  rejected: 'مرفوض',
  archived: 'مؤرشف',
};
export const questionTypeLabel: Record<QuestionType, string> = {
  mcq: 'اختيار من متعدد',
  true_false: 'صح / خطأ',
  essay: 'مقالي',
};

export { normalizeQuestionDifficulty, questionDifficultyLabel } from '../../shared/questionDifficulty.ts';
