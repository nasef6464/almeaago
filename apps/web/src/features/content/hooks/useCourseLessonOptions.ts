import { contentClient } from '../api/content-client';
import { useScopedCourseCatalog } from './useScopedCourseCatalog';

async function loadLessons(pathId: string, subjectId: string, search: string, page: number, signal: AbortSignal) {
  const result = await contentClient.lessons({ pathId, subjectId, search, page, limit: 50 }, signal);
  // Draft lessons remain reusable for authoring; archived or foreign-scope lessons do not.
  return { ...result, items: result.items.filter(item => item.pathId === pathId && item.subjectId === subjectId && item.workflowStatus !== 'archived') };
}

export function useCourseLessonOptions(pathId: string, subjectId: string) {
  return useScopedCourseCatalog(pathId, subjectId, loadLessons, 'تعذر تحميل دروس المادة.');
}

export type CourseLessonOptions = ReturnType<typeof useCourseLessonOptions>;
