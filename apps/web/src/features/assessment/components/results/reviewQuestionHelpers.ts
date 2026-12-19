import type { ReviewQuestion } from '../../api/attempt-client';

export const reviewFilters = [
  ['all', 'الكل'],
  ['wrong', 'الأخطاء فقط'],
  ['correct', 'الصحيحة'],
  ['unanswered', 'بدون إجابة'],
] as const;

export type ReviewFilter = (typeof reviewFilters)[number][0];

export function matchesReviewFilter(question: ReviewQuestion, filter: ReviewFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'unanswered') return !question.answered;
  return question.answered && question.correct === (filter === 'correct');
}

export function resolveReviewImage(question: ReviewQuestion): string | null {
  if (question.imageUrl) return question.imageUrl;
  const txt = question.text?.trim() || '';
  if (/^image:/i.test(txt)) return txt.replace(/^image:/i, '').trim();
  if (/^https?:\/\/.+\.(png|jpg|jpeg|gif|webp|svg)(\?.*)?$/i.test(txt)) return txt;
  return (
    txt.match(/<img\s+[^>]*src=["']([^"']+)["']/i)?.[1] ||
    txt.match(/!\[.*?\]\((https?:\/\/[^\s)]+)\)/i)?.[1] ||
    null
  );
}

export function hasReviewImage(question: ReviewQuestion): boolean {
  return Boolean(resolveReviewImage(question) || question.imageAssetId);
}
