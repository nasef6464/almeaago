import type { LessonType } from '../../../content/api/content-types';

export const LIVE_LESSON_TYPES = new Set<LessonType>(['live_youtube', 'zoom', 'google_meet', 'teams']);

export function statusLabel(status: string): string {
  switch (status) {
    case 'approved': return 'معتمد';
    case 'pending_review': return 'قيد المراجعة';
    case 'rejected': return 'مرفوض';
    case 'archived': return 'مؤرشف';
    default: return 'مسودة';
  }
}
