import type { CreateLessonInput, LessonSummary } from '../api/content-types';

export type UncertainCreation = Pick<CreateLessonInput, 'title' | 'pathId' | 'subjectId' | 'type'> & {
  moduleId: string;
  startedAt: string;
};

export function readUncertainCreation(key: string): UncertainCreation | null {
  try {
    const row: unknown = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (!row || typeof row !== 'object') return null;
    const item = row as Record<string, unknown>;
    if (!['title', 'pathId', 'subjectId', 'type', 'moduleId', 'startedAt'].every(k => typeof item[k] === 'string' && item[k])) return null;
    return item as UncertainCreation;
  } catch { return null; }
}

export function matchesUncertainCreation(row: LessonSummary, attempt: UncertainCreation) {
  return Boolean(row.id && row.pathId === attempt.pathId && row.subjectId === attempt.subjectId &&
    row.title === attempt.title && row.type === attempt.type && row.workflowStatus !== 'archived');
}
