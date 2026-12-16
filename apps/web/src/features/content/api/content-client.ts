import { apiFetch } from '../../../shared/api/http';
import type {
  ContentListFilters,
  CourseDetail,
  CourseModule,
  CourseSummary,
  CreateCourseInput,
  CreateLessonInput,
  CreateFoundationTopicInput,
  CreateLibraryInput,
  FoundationPlacements,
  FoundationTopicDetail,
  FoundationTopicSummary,
  LibraryDetail,
  LibrarySummary,
  LearnerCourse,
  LearnerLessonDetail,
  LearnerTopic,
  LearnerTopicSummary,
  LearnerCourseSummary,
  LearnerLibrarySummary,
  LearningSpace,
  LessonDetail,
  LessonSummary,
  PageResult,
  TaxonomyCore,
  TaxonomyFull,
  UpdateCourseInput,
  UpdateFoundationTopicInput,
  UpdateLessonInput,
  UpdateLibraryInput,
} from './content-types';

interface ErrorBody {
  message?: string;
  error?: { message?: string };
  authorNotified?: boolean;
  course?: CourseSummary;
  lesson?: LessonDetail;
  item?: LibraryDetail;
}

export class ContentRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: ErrorBody,
  ) {
    super(message);
    this.name = 'ContentRequestError';
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...init.headers,
    },
  });

  if (!response.ok) {
    let body: ErrorBody = {};
    try {
      body = (await response.json()) as ErrorBody;
    } catch {
      body = {};
    }

    throw new ContentRequestError(
      body.error?.message ||
        body.message ||
        (response.status === 401
          ? 'يلزم تسجيل الدخول.'
          : response.status === 403
            ? 'لا تملك صلاحية هذا النطاق.'
            : response.status === 409
              ? 'تعارضت العملية مع حالة المحتوى الحالية. حدّث الصفحة وحاول مرة أخرى.'
              : 'تعذر تنفيذ الطلب الآن.'),
      response.status,
      body,
    );
  }

  return (await response.json()) as T;
}

function listQuery(filters: ContentListFilters) {
  const params = new URLSearchParams();
  params.set('page', String(filters.page || 1));
  params.set('limit', String(filters.limit || 50));
  if (filters.pathId) params.set('pathId', filters.pathId);
  if (filters.subjectId) params.set('subjectId', filters.subjectId);
  if (filters.collectionId) params.set('collectionId', filters.collectionId);
  if (filters.search) params.set('search', filters.search);
  if (filters.workflowStatus) params.set('workflowStatus', filters.workflowStatus);
  return params.toString();
}

function interactiveAnswersPath(courseId: string, lessonId: string) {
  return `/api/v1/learning-spaces/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/interactive-answers`;
}

export const contentClient = {
  taxonomyCore(signal?: AbortSignal) {
    return request<TaxonomyCore>('/api/v1/taxonomy/bootstrap?phase=core', { signal });
  },

  taxonomyFull(signal?: AbortSignal) {
    return request<TaxonomyFull>('/api/v1/taxonomy/bootstrap?phase=full', { signal });
  },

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

  lessons(filters: ContentListFilters, signal?: AbortSignal) {
    return request<PageResult<LessonSummary>>(
      `/api/v1/lessons?${listQuery(filters)}${filters.skillId ? `&skillId=${encodeURIComponent(filters.skillId)}` : ''}`,
      { signal },
    );
  },

  lesson(lessonId: string, signal?: AbortSignal) {
    return request<{ lesson: LessonDetail }>(
      `/api/v1/lessons/${encodeURIComponent(lessonId)}`,
      { signal },
    );
  },

  createLesson(input: CreateLessonInput, csrfToken: string) {
    return request<{ lesson: LessonDetail }>('/api/v1/lessons', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(input),
    });
  },

  updateLesson(lessonId: string, input: UpdateLessonInput, csrfToken: string) {
    return request<{ lesson: LessonDetail }>(
      `/api/v1/lessons/${encodeURIComponent(lessonId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(input),
      },
    );
  },

  lessonWorkflow(
    lessonId: string,
    expectedRevision: number,
    status: 'draft' | 'pending_review' | 'approved' | 'rejected' | 'archived',
    reviewerNotes: string,
    csrfToken: string,
  ) {
    return request<{ lesson: LessonDetail; authorNotified?: boolean }>(
      `/api/v1/lessons/${encodeURIComponent(lessonId)}/workflow`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ expectedRevision, status, reviewerNotes }),
      },
    );
  },

  library(filters: ContentListFilters, signal?: AbortSignal) {
    return request<PageResult<LibrarySummary>>(
      `/api/v1/library?${listQuery(filters)}`,
      { signal },
    );
  },

  setLibraryCollectionItems(
    collectionId: string,
    orders: Array<{ itemId: string; sortOrder: number }>,
    csrfToken: string,
  ) {
    return request<{ orders: Array<{ itemId: string; sortOrder: number }> }>(
      `/api/v1/library/collections/${encodeURIComponent(collectionId)}/items`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ orders }),
      },
    );
  },

  changeLibraryCollectionMembers(
    collectionId: string,
    action: 'add' | 'remove',
    itemIds: string[],
    csrfToken: string,
  ) {
    return request<{ updated: number }>(
      `/api/v1/library/collections/${encodeURIComponent(collectionId)}/members`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ action, itemIds }),
      },
    );
  },

  libraryItem(itemId: string, signal?: AbortSignal) {
    return request<{ item: LibraryDetail }>(
      `/api/v1/library/${encodeURIComponent(itemId)}`,
      { signal },
    );
  },

  createLibraryItem(input: CreateLibraryInput, csrfToken: string) {
    return request<{ item: LibraryDetail }>('/api/v1/library', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(input),
    });
  },

  updateLibraryItem(itemId: string, input: UpdateLibraryInput, csrfToken: string) {
    return request<{ item: LibraryDetail }>(
      `/api/v1/library/${encodeURIComponent(itemId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(input),
      },
    );
  },

  libraryWorkflow(
    itemId: string,
    expectedRevision: number,
    status: 'draft' | 'pending_review' | 'approved' | 'rejected' | 'archived',
    reviewerNotes: string,
    csrfToken: string,
  ) {
    return request<{ item: LibraryDetail; authorNotified?: boolean }>(
      `/api/v1/library/${encodeURIComponent(itemId)}/workflow`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ expectedRevision, status, reviewerNotes }),
      },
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

  createFoundationTopic(input: CreateFoundationTopicInput, csrfToken: string) {
    return request<{ topic: FoundationTopicDetail }>('/api/v1/foundation/topics', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(input),
    });
  },

  updateFoundationTopic(
    topicId: string,
    input: UpdateFoundationTopicInput,
    csrfToken: string,
  ) {
    return request<{ topic: FoundationTopicDetail }>(
      `/api/v1/foundation/topics/${encodeURIComponent(topicId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(input),
      },
    );
  },

  foundationPlacements(topicId: string, signal?: AbortSignal) {
    return request<{ placements: FoundationPlacements }>(
      `/api/v1/foundation/topics/${encodeURIComponent(topicId)}/placements`,
      { signal },
    );
  },

  linkFoundationLesson(
    topicId: string,
    lessonId: string,
    expectedRevision: number,
    sortOrder: number,
    csrfToken: string,
  ) {
    return request<{ topicRevision: number }>(
      `/api/v1/foundation/topics/${encodeURIComponent(topicId)}/lessons/${encodeURIComponent(lessonId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ expectedRevision, sortOrder, isPreview: false }),
      },
    );
  },

  unlinkFoundationLesson(
    topicId: string,
    lessonId: string,
    expectedRevision: number,
    csrfToken: string,
  ) {
    return request<{ topicRevision: number }>(
      `/api/v1/foundation/topics/${encodeURIComponent(topicId)}/lessons/${encodeURIComponent(lessonId)}`,
      {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ expectedRevision }),
      },
    );
  },

  linkFoundationLibraryItem(
    topicId: string,
    itemId: string,
    expectedRevision: number,
    sortOrder: number,
    csrfToken: string,
  ) {
    return request<{ topicRevision: number }>(
      `/api/v1/foundation/topics/${encodeURIComponent(topicId)}/library/${encodeURIComponent(itemId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ expectedRevision, sortOrder, isPreview: false }),
      },
    );
  },

  unlinkFoundationLibraryItem(
    topicId: string,
    itemId: string,
    expectedRevision: number,
    csrfToken: string,
  ) {
    return request<{ topicRevision: number }>(
      `/api/v1/foundation/topics/${encodeURIComponent(topicId)}/library/${encodeURIComponent(itemId)}`,
      {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ expectedRevision }),
      },
    );
  },

  course(courseId: string, signal?: AbortSignal) {
    return request<{ course: CourseDetail }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}`,
      { signal },
    );
  },

  updateCourse(courseId: string, input: UpdateCourseInput, csrfToken: string) {
    return request<{ course: CourseDetail }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(input),
      },
    );
  },

  courseModules(courseId: string, signal?: AbortSignal) {
    return request<{ modules: CourseModule[] }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/modules`,
      { signal },
    );
  },

  createCourseModule(
    courseId: string,
    input: { expectedRevision: number; title: string; description: string; sortOrder: number; status: 'active' },
    csrfToken: string,
  ) {
    return request<{ module: CourseModule; courseRevision: number }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/modules`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(input),
      },
    );
  },

  updateCourseModule(
    courseId: string,
    moduleId: string,
    input: { expectedRevision: number; title: string; description: string; sortOrder: number; status: 'active' | 'archived' },
    csrfToken: string,
  ) {
    return request<{ module: CourseModule; courseRevision: number }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/modules/${encodeURIComponent(moduleId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(input),
      },
    );
  },

  placeCourseLesson(
    courseId: string,
    moduleId: string,
    lessonId: string,
    input: { expectedRevision: number; sortOrder: number; isPreview: boolean },
    csrfToken: string,
  ) {
    return request<{ courseRevision: number }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/modules/${encodeURIComponent(moduleId)}/lessons/${encodeURIComponent(lessonId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(input),
      },
    );
  },

  removeCourseLesson(
    courseId: string,
    moduleId: string,
    lessonId: string,
    expectedRevision: number,
    csrfToken: string,
  ) {
    return request<{ courseRevision: number }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/modules/${encodeURIComponent(moduleId)}/lessons/${encodeURIComponent(lessonId)}`,
      {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ expectedRevision }),
      },
    );
  },

  createCourse(input: CreateCourseInput, csrfToken: string) {
    return request<{ course: CourseSummary }>('/api/v1/courses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(input),
    });
  },

  courseWorkflow(
    courseId: string,
    expectedRevision: number,
    status: 'draft' | 'pending_review' | 'approved' | 'rejected' | 'archived',
    reviewerNotes: string,
    csrfToken: string,
  ) {
    return request<{ course: CourseSummary; authorNotified?: boolean }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/workflow`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ expectedRevision, status, reviewerNotes }),
      },
    );
  },

  coursePublication(
    courseId: string,
    expectedRevision: number,
    isPublished: boolean,
    csrfToken: string,
  ) {
    return request<{ course: CourseSummary }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/publication`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ expectedRevision, isPublished }),
      },
    );
  },

  qaList(
    params: { courseId?: string; filter?: 'all' | 'answered' | 'pending'; q?: string; limit?: number } = {},
    signal?: AbortSignal,
  ) {
    const qs = new URLSearchParams();
    if (params.courseId) qs.set('courseId', params.courseId);
    if (params.filter) qs.set('filter', params.filter);
    if (params.q) qs.set('q', params.q);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      items: Array<{
        id: string;
        courseId?: string;
        courseTitle?: string;
        pathId?: string;
        pathName?: string;
        subjectId?: string;
        subjectName: string;
        authorId: string;
        authorName: string;
        question: string;
        latestReply?: string;
        latestReplyBy?: string;
        repliesCount: number;
        hasAnswer: boolean;
        isResolved: boolean;
        createdAt: string;
        updatedAt: string;
      }>;
      stats: { total: number; answered: number; pending: number };
    }>(`/api/v1/learning-spaces/qa${suffix}`, { signal });
  },

  qaCreate(
    input: {
      courseId?: string;
      pathId?: string;
      subjectId?: string;
      subjectName?: string;
      question: string;
      requestId: string;
    },
    csrfToken: string,
  ) {
    return request<{
      item: {
        id: string;
        courseId?: string;
        courseTitle?: string;
        pathId?: string;
        pathName?: string;
        subjectId?: string;
        subjectName: string;
        authorId: string;
        authorName: string;
        question: string;
        latestReply?: string;
        latestReplyBy?: string;
        repliesCount: number;
        hasAnswer: boolean;
        isResolved: boolean;
        createdAt: string;
        updatedAt: string;
      };
    }>('/api/v1/learning-spaces/qa', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(input),
    });
  },

  qaReplies(questionId: string, signal?: AbortSignal) {
    return request<{
      items: Array<{
        id: string;
        questionId: string;
        authorId: string;
        authorName: string;
        body: string;
        isInstructor: boolean;
        createdAt: string;
      }>;
    }>(`/api/v1/learning-spaces/qa/${encodeURIComponent(questionId)}/replies`, { signal });
  },

  qaCreateReply(questionId: string, body: string, requestId: string, csrfToken: string) {
    return request<{
      item: {
        id: string;
        questionId: string;
        authorId: string;
        authorName: string;
        body: string;
        isInstructor: boolean;
        createdAt: string;
      };
    }>(`/api/v1/learning-spaces/qa/${encodeURIComponent(questionId)}/replies`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ body, requestId }),
    });
  },

  qaResolve(questionId: string, csrfToken: string) {
    return request<{ resolved: boolean }>(
      `/api/v1/learning-spaces/qa/${encodeURIComponent(questionId)}/resolve`,
      {
        method: 'PATCH',
        headers: { 'X-CSRF-Token': csrfToken },
      },
    );
  },

  liveSessions(signal?: AbortSignal) {
    return request<{
      lessons: Array<{
        id: string;
        title: string;
        description: string;
        type: string;
        pathId: string;
        pathName: string;
        subjectId: string;
        subjectName: string;
        teacherName: string;
        meetingUrl: string;
        meetingDate?: string;
        durationMinutes: number;
        recordingUrl: string;
        showRecording: boolean;
        joinInstructions: string;
        isLocked: boolean;
      }>;
      classroomSessions: Array<{
        id: string;
        classId: string;
        className: string;
        subjectId: string;
        subjectName: string;
        teacherName: string;
        status: string;
        day: string;
        startedAt?: string;
      }>;
    }>('/api/v1/learning-spaces/live-sessions', { signal });
  },

  liveLesson(lessonId: string, signal?: AbortSignal) {
    return request<{
      lesson: {
        id: string;
        title: string;
        description: string;
        type: string;
        pathId: string;
        pathName: string;
        subjectId: string;
        subjectName: string;
        teacherName: string;
        meetingUrl: string;
        meetingDate?: string;
        durationMinutes: number;
        recordingUrl: string;
        showRecording: boolean;
        joinInstructions: string;
        isLocked: boolean;
      };
    }>(`/api/v1/learning-spaces/live-sessions/${encodeURIComponent(lessonId)}`, { signal });
  },

  deleteRecord(
    kind: 'course' | 'lesson' | 'foundation_topic' | 'library_item' | 'course_module',
    id: string,
    csrfToken: string,
  ) {
    const pathMap = {
      course: `/api/v1/courses/${encodeURIComponent(id)}`,
      lesson: `/api/v1/lessons/${encodeURIComponent(id)}`,
      foundation_topic: `/api/v1/foundation-topics/${encodeURIComponent(id)}`,
      library_item: `/api/v1/library/${encodeURIComponent(id)}`,
      course_module: `/api/v1/courses/modules/${encodeURIComponent(id)}`,
    };
    return request<{ deleted: boolean }>(pathMap[kind], {
      method: 'DELETE',
      headers: { 'X-CSRF-Token': csrfToken },
    });
  },

  bulkDeleteRecords(
    kind: 'course' | 'lesson' | 'foundation_topic' | 'library_item',
    ids: string[],
    csrfToken: string,
  ) {
    const pathMap = {
      course: '/api/v1/courses/bulk-delete',
      lesson: '/api/v1/lessons/bulk-delete',
      foundation_topic: '/api/v1/foundation-topics/bulk-delete',
      library_item: '/api/v1/library/bulk-delete',
    };
    return request<{ deletedIds: string[]; blocked: Array<{ id: string; reason: string }> }>(pathMap[kind], {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ ids }),
    });
  },

  getTrainerScope(userId: string, signal?: AbortSignal) {
    return request<{ scope: import('./content-types').TrainerScope }>(
      `/api/v1/content/trainer-scopes/${encodeURIComponent(userId)}`,
      { signal, cache: 'no-store' },
    );
  },

  setTrainerScope(
    userId: string,
    payload: {
      pathIds: string[];
      subjectIds: string[];
      permissions: import('./content-types').TrainerPermissions;
    },
    csrfToken: string,
  ) {
    return request<{ scope: import('./content-types').TrainerScope }>(
      `/api/v1/content/trainer-scopes/${encodeURIComponent(userId)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify(payload),
      },
    );
  },
};
