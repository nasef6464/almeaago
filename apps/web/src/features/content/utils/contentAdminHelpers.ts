import type { QuestionSummary } from '../../questionbank/api/questionbank-client';
import type {
  ContentWorkflowStatus,
  CourseSummary,
  FoundationTopicSummary,
  LessonSummary,
  LibrarySummary,
} from '../api/content-types';

export type ContentTab = 'courses' | 'lessons' | 'foundation' | 'library' | 'review';
export type ContentRow = CourseSummary | LessonSummary | FoundationTopicSummary | LibrarySummary;

export type RejectionTarget =
  | { kind: 'course'; row: CourseSummary }
  | { kind: 'lesson'; row: LessonSummary }
  | { kind: 'library'; row: LibrarySummary }
  | { kind: 'question'; row: QuestionSummary };

export const workflowLabels: Record<ContentWorkflowStatus, string> = {
  draft: 'مسودة',
  pending_review: 'بانتظار المراجعة',
  approved: 'معتمد',
  rejected: 'مرفوض',
  archived: 'مؤرشف',
};

export function tabLabel(tab: ContentTab) {
  switch (tab) {
    case 'courses':
      return 'الدورات';
    case 'lessons':
      return 'الدروس';
    case 'foundation':
      return 'التأسيس';
    case 'library':
      return 'المكتبة';
    case 'review':
      return 'اعتماد المحتوى';
  }
}

export function workflow(row: ContentRow): ContentWorkflowStatus | undefined {
  return 'workflowStatus' in row ? row.workflowStatus : undefined;
}

export function workflowClass(status: ContentWorkflowStatus) {
  if (status === 'approved') return 'bg-emerald-50 text-emerald-700';
  if (status === 'pending_review') return 'bg-amber-50 text-amber-700';
  if (status === 'rejected') return 'bg-rose-50 text-rose-700';
  if (status === 'archived') return 'bg-slate-100 text-slate-600';
  return 'bg-gray-100 text-gray-600';
}

export function isCourseRow(row: ContentRow): row is CourseSummary {
  return 'isPublished' in row;
}

export function isLessonRow(row: ContentRow): row is LessonSummary {
  return 'durationSeconds' in row;
}

export function isLibraryRow(row: ContentRow): row is LibrarySummary {
  return 'workflowStatus' in row && 'type' in row && !('durationSeconds' in row);
}

export function isFoundationRow(row: ContentRow): row is FoundationTopicSummary {
  return 'code' in row;
}

export function parseContentTab(value: string | null): ContentTab {
  switch (value) {
    case 'lessons':
    case 'foundation':
    case 'library':
    case 'review':
      return value;
    default:
      return 'courses';
  }
}
