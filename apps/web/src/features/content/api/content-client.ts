// Public content API entry point. Domain implementations live in focused
// modules; this facade keeps the historical `contentClient` shape and
// `ContentRequestError` export stable for every caller.
import type { CourseSummary, LessonDetail, LibraryDetail } from './content-types';
import { request } from './content-request';
import { authoringContentClient } from './content-authoring-client';
import { courseContentClient } from './content-course-client';
import { learnerContentClient } from './content-learner-client';
import { qaLiveContentClient } from './content-qa-live-client';
import { taxonomyContentClient } from './content-taxonomy-client';

export { ContentRequestError } from './content-request';

export const contentClient = {
  ...taxonomyContentClient,
  ...learnerContentClient,
  ...authoringContentClient,
  ...courseContentClient,
  ...qaLiveContentClient,

  // Moderation workflow transitions remain on the public client: their
  // responses share the `authorNotified?: boolean` contract surfaced to review UI.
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
};
