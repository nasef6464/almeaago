import type {
  CreateFoundationTopicInput,
  CreateLessonInput,
  CreateLibraryInput,
  FoundationTopicDetail,
  LessonDetail,
  LibraryDetail,
  TrainerPermissions,
  TrainerScope,
  UpdateFoundationTopicInput,
  UpdateLessonInput,
  UpdateLibraryInput,
} from './content-types';
import { request } from './content-request';

export const authoringContentClient = {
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

  setTrainerScope(
    userId: string,
    payload: {
      pathIds: string[];
      subjectIds: string[];
      permissions: TrainerPermissions;
    },
    csrfToken: string,
  ) {
    return request<{ scope: TrainerScope }>(
      `/api/v1/content/trainer-scopes/${encodeURIComponent(userId)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify(payload),
      },
    );
  },
};
