import { assessmentClient } from '../../assessment/api/assessment-client';
import { useScopedCourseCatalog } from './useScopedCourseCatalog';

async function loadAssessments(pathId: string, subjectId: string, search: string, page: number, signal: AbortSignal) {
  const result = await assessmentClient.list({ pathId, subjectId, search, page, limit: 50, workflowStatus: 'approved' }, signal);
  return {
    ...result,
    items: result.items.filter(item => item.pathId === pathId && item.subjectId === subjectId &&
      item.workflowStatus === 'approved' && item.isPublished && item.isVisible !== false),
  };
}

export function useCourseAssessmentOptions(pathId: string, subjectId: string) {
  return useScopedCourseCatalog(pathId, subjectId, loadAssessments, 'تعذر تحميل الاختبارات المتاحة.');
}

export type CourseAssessmentOptions = ReturnType<typeof useCourseAssessmentOptions>;
