import type {
  ContentListFilters,
  CourseSummary,
  FoundationPlacements,
  FoundationTopicDetail,
  FoundationTopicSummary,
  LearnerCourse,
  LearnerCourseSummary,
  LearnerLessonDetail,
  LearnerLibrarySummary,
  LearnerTopic,
  LearnerTopicSummary,
  LearningSpace,
  LessonDetail,
  LessonSummary,
  LibraryDetail,
  LibrarySummary,
  PageResult,
  TrainerScope,
} from './content-types';
import { listQuery, request } from './content-request';

function interactiveAnswersPath(courseId: string, lessonId: string) {
  return `/api/v1/learning-spaces/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/interactive-answers`;
}

export const learnerContentClient = {
  learningSpace(pathId: string, subjectId: string, limit = 50, signal?: AbortSignal) {
    return request<LearningSpace>(
      `/api/v1/learning-spaces/${encodeURIComponent(pathId)}/subjects/${encodeURIComponent(subjectId)}?limit=${limit}`,
      { signal, cache: 'no-store' },
    );
  },

  learnerFoundationPage(pathId: string, subjectId: string, page: number, signal?: AbortSignal) {
    const query = new URLSearchParams({ page: String(page), limit: '50' });
    return request<{ pathId: string; subjectId: string; page: number; items: LearnerTopicSummary[]; hasMore: boolean }>(
      `/api/v1/learning-spaces/${encodeURIComponent(pathId)}/subjects/${encodeURIComponent(subjectId)}/foundation?${query}`,
      { signal, cache: 'no-store' },
    );
  },

  learnerResourcePage<T extends LearnerCourseSummary | LearnerLibrarySummary>(pathId: string, subjectId: string, kind: 'courses' | 'library', page: number, signal?: AbortSignal, collectionId?: string) {
    const query = new URLSearchParams({ page: String(page), limit: '50' });
    if (collectionId) query.set('collectionId', collectionId);
    return request<{ pathId: string; subjectId: string; page: number; items: T[]; hasMore: boolean }>(
      `/api/v1/learning-spaces/${encodeURIComponent(pathId)}/subjects/${encodeURIComponent(subjectId)}/resources/${kind}?${query}`,
      { signal, cache: 'no-store' },
    );
  },

  learnerCourse(courseId: string, signal?: AbortSignal) {
    return request<{ course: LearnerCourse }>(
      `/api/v1/learning-spaces/courses/${encodeURIComponent(courseId)}`,
      { signal, cache: 'no-store' },
    );
  },

  learnerCourseLesson(courseId: string, lessonId: string, signal?: AbortSignal) {
    return request<{ lesson: LearnerLessonDetail }>(
      `/api/v1/learning-spaces/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}`,
      { signal, cache: 'no-store' },
    );
  },

  lessonInteractiveAnswers(courseId: string, lessonId: string, signal: AbortSignal) {
    return request<{ accountId: string; answeredQuestionIds: string[] }>(
      interactiveAnswersPath(courseId, lessonId), { signal, cache: 'no-store' },
    );
  },

  addLessonInteractiveAnswers(courseId: string, lessonId: string, accountId: string, questionIds: string[], csrfToken: string, signal: AbortSignal) {
    return request<{ accountId: string }>(interactiveAnswersPath(courseId, lessonId), {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ accountId, questionIds }),
    });
  },

  checkpointResults(kind: 'courses' | 'foundation', contextId: string, lessonId: string, signal: AbortSignal) {
    return request<{ accountId: string; answeredQuestionIds: string[] }>(
      `/api/v1/learning-spaces/${kind}/${encodeURIComponent(contextId)}/lessons/${encodeURIComponent(lessonId)}/interactive-answers`, { signal, cache: 'no-store' });
  },

  submitCheckpoint(kind: 'courses' | 'foundation', contextId: string, lessonId: string,
    input: { accountId: string; questionId: string; checkpointRevision: number; selectedOptionIndex?: number; dismiss?: boolean }, csrfToken: string, signal?: AbortSignal) {
    return request<{ accountId: string; correct: boolean; completed: boolean }>(
      `/api/v1/learning-spaces/${kind}/${encodeURIComponent(contextId)}/lessons/${encodeURIComponent(lessonId)}/interactive-answers/submit`, {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) }, body: JSON.stringify(input),
      });
  },

  learnerTopic(topicId: string, signal?: AbortSignal) {
    return request<{ topic: LearnerTopic }>(
      `/api/v1/learning-spaces/foundation/${encodeURIComponent(topicId)}`,
      { signal, cache: 'no-store' },
    );
  },

  learnerFoundationLesson(topicId: string, lessonId: string, signal?: AbortSignal) {
    return request<{ lesson: LearnerLessonDetail }>(
      `/api/v1/learning-spaces/foundation/${encodeURIComponent(topicId)}/lessons/${encodeURIComponent(lessonId)}`,
      { signal, cache: 'no-store' },
    );
  },

  courses(filters: ContentListFilters, signal?: AbortSignal) {
    return request<PageResult<CourseSummary>>(
      `/api/v1/courses?${listQuery(filters)}`,
      { signal, cache: 'no-store' },
    );
  },

  lessons(filters: ContentListFilters & { lessonType?: 'live' }, signal?: AbortSignal) {
    return request<PageResult<LessonSummary> & { lessonType?: 'live' }>(
      `/api/v1/lessons?${listQuery(filters)}${filters.lessonType ? '&lessonType=live' : ''}${filters.skillId ? `&skillId=${encodeURIComponent(filters.skillId)}` : ''}`,
      { signal, cache: 'no-store' },
    );
  },

  lesson(lessonId: string, signal?: AbortSignal) {
    return request<{ lesson: LessonDetail }>(
      `/api/v1/lessons/${encodeURIComponent(lessonId)}`,
      { signal, cache: 'no-store' },
    );
  },

  library(filters: ContentListFilters, signal?: AbortSignal) {
    return request<PageResult<LibrarySummary>>(
      `/api/v1/library?${listQuery(filters)}`,
      { signal },
    );
  },

  libraryItem(itemId: string, signal?: AbortSignal) {
    return request<{ item: LibraryDetail }>(
      `/api/v1/library/${encodeURIComponent(itemId)}`,
      { signal },
    );
  },

  foundation(filters: ContentListFilters, signal?: AbortSignal) {
    const params = new URLSearchParams();
    params.set('page', String(filters.page || 1));
    params.set('limit', String(filters.limit || 50));
    if (filters.pathId) params.set('pathId', filters.pathId);
    if (filters.subjectId) params.set('subjectId', filters.subjectId);
    if (filters.search) params.set('search', filters.search);
    return request<PageResult<FoundationTopicSummary>>(
      `/api/v1/foundation/topics?${params.toString()}`,
      { signal },
    );
  },

  foundationTopic(topicId: string, signal?: AbortSignal) {
    return request<{ topic: FoundationTopicDetail }>(
      `/api/v1/foundation/topics/${encodeURIComponent(topicId)}`,
      { signal },
    );
  },

  foundationPlacements(topicId: string, signal?: AbortSignal) {
    return request<{ placements: FoundationPlacements }>(
      `/api/v1/foundation/topics/${encodeURIComponent(topicId)}/placements`,
      { signal },
    );
  },

  getTrainerScope(userId: string, signal?: AbortSignal) {
    return request<{ scope: TrainerScope }>(
      `/api/v1/content/trainer-scopes/${encodeURIComponent(userId)}`,
      { signal, cache: 'no-store' },
    );
  },
};
