import { SkeletonTable } from '../../../components/ui/Skeleton';
import type { QuestionSummary } from '../../questionbank/api/questionbank-client';
import type { CourseSummary, LessonSummary, LibrarySummary } from '../api/content-types';
import { isCourseRow, isLessonRow, type ContentRow } from '../utils/contentAdminHelpers';

interface ContentReviewQueueSectionProps {
  scopedLoading: boolean;
  scopedRows: ContentRow[];
  scopedReviewQuestions: QuestionSummary[];
  error: string;
  isAdmin: boolean;
  mutatingIds: {
    course: string;
    lesson: string;
    library: string;
    question: string;
  };
  onApprove: {
    course: (row: CourseSummary, status: 'approved') => Promise<boolean | void>;
    lesson: (row: LessonSummary, status: 'approved') => Promise<boolean | void>;
    library: (row: LibrarySummary, status: 'approved') => Promise<boolean | void>;
    question: (row: QuestionSummary, status: 'approved') => Promise<boolean | void>;
  };
  onReject: {
    course: (row: CourseSummary) => void;
    lesson: (row: LessonSummary) => void;
    library: (row: LibrarySummary) => void;
    question: (row: QuestionSummary) => void;
  };
}

export function ContentReviewQueueSection({
  scopedLoading,
  scopedRows,
  scopedReviewQuestions,
  error,
  isAdmin,
  mutatingIds,
  onApprove,
  onReject,
}: ContentReviewQueueSectionProps) {
  if (scopedLoading) {
    return <SkeletonTable rows={8} columns={4} columnWidths={['w-40', 'w-20', 'w-24', 'w-32']} />;
  }

  if (scopedRows.length === 0 && scopedReviewQuestions.length === 0) {
    return (
      <div className="p-10 text-center text-sm font-black text-gray-500">
        {error ? 'تعذر تحميل قائمة المراجعة بالكامل. استخدم تحديث لإعادة المحاولة.' : 'لا توجد عناصر بانتظار المراجعة.'}
      </div>
    );
  }

  return (
    <div className="divide-y divide-gray-100">
      {[
        ...scopedRows.map((row) => ({
          kind: (isCourseRow(row) ? 'course' : isLessonRow(row) ? 'lesson' : 'library') as
            | 'course'
            | 'lesson'
            | 'library',
          row: row as ContentRow,
        })),
        ...scopedReviewQuestions.map((row) => ({ kind: 'question' as const, row })),
      ]
        .sort((a, b) => new Date(b.row.updatedAt).getTime() - new Date(a.row.updatedAt).getTime())
        .map(({ kind, row }) => {
          const kindLabel =
            kind === 'course' ? 'دورة' : kind === 'lesson' ? 'درس' : kind === 'library' ? 'مكتبة' : 'سؤال';
          const title =
            kind === 'question'
              ? (row as QuestionSummary).text || (row as QuestionSummary).questionCode
              : (row as ContentRow).title;
          const mutating = mutatingIds[kind] === row.id;
          const approve = () => {
            if (kind === 'course') return onApprove.course(row as CourseSummary, 'approved');
            if (kind === 'lesson') return onApprove.lesson(row as LessonSummary, 'approved');
            if (kind === 'library') return onApprove.library(row as LibrarySummary, 'approved');
            return onApprove.question(row as QuestionSummary, 'approved');
          };
          const reject = () => {
            if (kind === 'course') return onReject.course(row as CourseSummary);
            if (kind === 'lesson') return onReject.lesson(row as LessonSummary);
            if (kind === 'library') return onReject.library(row as LibrarySummary);
            return onReject.question(row as QuestionSummary);
          };
          return (
            <div key={`${kind}-${row.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-black text-indigo-700">{kindLabel}</span>
              <span className="min-w-0 flex-1 truncate font-bold text-gray-800">{title}</span>
              <span className="text-xs font-bold text-gray-400">
                {new Date(row.updatedAt).toLocaleString('ar-SA')}
              </span>
              {isAdmin ? (
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={mutating}
                    onClick={() => void approve()}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-black text-emerald-800 disabled:opacity-50"
                  >
                    اعتماد
                  </button>
                  <button
                    type="button"
                    disabled={mutating}
                    onClick={() => void reject()}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-800 disabled:opacity-50"
                  >
                    رفض
                  </button>
                </span>
              ) : null}
            </div>
          );
        })}
    </div>
  );
}
