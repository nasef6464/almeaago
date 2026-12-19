import { apiFetch } from '../../../shared/api/http';
import type {
  ContentListFilters,
  CourseSummary,
  LessonDetail,
  LibraryDetail,
} from './content-types';

export interface ErrorBody {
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

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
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

export function listQuery(filters: ContentListFilters) {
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
