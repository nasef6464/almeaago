import type {
  CourseDetail,
  CourseModule,
  CourseSummary,
  CreateCourseInput,
  UpdateCourseInput,
} from './content-types';
import { request } from './content-request';

export const courseContentClient = {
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
};
