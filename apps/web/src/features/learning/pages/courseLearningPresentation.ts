import type { LearnerCourse, LearnerLessonSummary } from '../../content/api/content-types';
import type { LessonProgress } from '../api/learning-client';

export function flattenLessons(course: LearnerCourse | null) {
  if (!course) return [] as LearnerLessonSummary[];
  return course.modules.flatMap((module) => module.lessons);
}

export function progressLabel(progress: LessonProgress | null) {
  if (!progress) return 'لم يبدأ بعد';
  if (progress.status === 'completed') return 'مكتمل';
  if (progress.status === 'in_progress') return `قيد التقدم · آخر موضع ${progress.positionSeconds} ثانية`;
  return 'لم يبدأ بعد';
}
