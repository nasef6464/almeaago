import { useState } from 'react';
import { questionBankClient, QuestionBankRequestError, type QuestionSummary } from '../../questionbank/api/questionbank-client';
import { contentClient, ContentRequestError } from '../api/content-client';
import type { ContentWorkflowStatus, CourseSummary, LessonSummary, LibrarySummary } from '../api/content-types';
import { courseOfferReadinessIssue } from '../courseOfferReadiness';
import type { ContentTab, RejectionTarget } from '../utils/contentAdminHelpers';

type WorkflowKind = RejectionTarget['kind'];

type WorkflowRows = {
  course: CourseSummary;
  lesson: LessonSummary;
  library: LibrarySummary;
  question: QuestionSummary;
};

interface WorkflowDescriptor<Row> {
  notifiedText: string;
  unnotifiedText: string;
  fallbackError: string;
  resetPageAlways?: boolean;
  execute: (
    row: Row,
    status: ContentWorkflowStatus,
    notes: string,
    csrfToken: string,
  ) => Promise<{ authorNotified?: boolean }>;
  is502: (cause: unknown) => boolean;
}

const WORKFLOW_DESCRIPTORS: { [K in WorkflowKind]: WorkflowDescriptor<WorkflowRows[K]> } = {
  course: {
    notifiedText: 'رُفضت الدورة وحُفظت ملاحظات المراجعة، وأُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات.',
    unnotifiedText: 'رُفضت الدورة وحُفظت ملاحظات المراجعة، ويراها المؤلف عند فتح الدورة.',
    fallbackError: 'تعذر تحديث حالة الدورة.',
    execute: (row: CourseSummary, status, notes, csrf) =>
      contentClient.courseWorkflow(row.id, row.revision, status, notes, csrf),
    is502: (cause) => cause instanceof ContentRequestError && cause.status === 502,
  },
  lesson: {
    notifiedText: 'رُفض الدرس وحُفظت ملاحظات المراجعة، وأُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات.',
    unnotifiedText: 'رُفض الدرس وحُفظت ملاحظات المراجعة، ويراها المؤلف عند فتح الدرس.',
    fallbackError: 'تعذر تحديث حالة الدرس.',
    execute: (row: LessonSummary, status, notes, csrf) =>
      contentClient.lessonWorkflow(row.id, row.revision, status, notes, csrf),
    is502: (cause) => cause instanceof ContentRequestError && cause.status === 502,
  },
  library: {
    notifiedText: 'رُفض عنصر المكتبة وحُفظت ملاحظات المراجعة، وأُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات.',
    unnotifiedText: 'رُفض عنصر المكتبة وحُفظت ملاحظات المراجعة، ويراها المؤلف عند فتح العنصر.',
    fallbackError: 'تعذر تحديث حالة عنصر المكتبة.',
    execute: (row: LibrarySummary, status, notes, csrf) =>
      contentClient.libraryWorkflow(row.id, row.revision, status, notes, csrf),
    is502: (cause) => cause instanceof ContentRequestError && cause.status === 502,
  },
  question: {
    notifiedText: 'رُفض السؤال وحُفظت ملاحظات المراجعة، وأُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات.',
    unnotifiedText: 'رُفض السؤال وحُفظت ملاحظات المراجعة، ويراها المؤلف عند فتح السؤال.',
    fallbackError: 'تعذر تحديث حالة السؤال.',
    resetPageAlways: true,
    execute: (row: QuestionSummary, status, notes, csrf) =>
      questionBankClient.workflow(row.id, row.currentVersion, status as 'approved' | 'rejected', notes, csrf),
    is502: (cause) => cause instanceof QuestionBankRequestError && cause.status === 502,
  },
};

export function getCourseReadinessMeta(row: CourseSummary) {
  const issues: string[] = [];
  if (!row.title?.trim()) issues.push('العنوان غير مكتمل');
  if (!row.subjectId) issues.push('غير مربوط بمادة');
  if (row.isVisible && !row.isPublished) issues.push('ظاهر للطالب لكنه غير منشور');
  if (row.isVisible && row.workflowStatus !== 'approved') issues.push('ظاهر قبل الاعتماد');
  const offerIssue = courseOfferReadinessIssue(row.commerceOffer);
  if (offerIssue) issues.push(offerIssue);

  return issues.length === 0
    ? { label: 'جاهز للطالب', issues, className: 'bg-emerald-50 text-emerald-700 border-emerald-200', isReady: true, offerIssue: false }
    : { label: 'يحتاج ضبط', issues, className: 'bg-amber-50 text-amber-700 border-amber-200', isReady: false, offerIssue: Boolean(offerIssue) };
}

interface UseContentModerationArgs {
  tab: ContentTab;
  listScope: string;
  getCsrfToken: () => Promise<string>;
  onResetPage: () => void;
  onReload: () => void;
}

/**
 * Unified content workflow moderation, publication toggle, course readiness, and rejection dialog state.
 */
export function useContentModeration({
  tab,
  listScope,
  getCsrfToken,
  onResetPage,
  onReload,
}: UseContentModerationArgs) {
  const [mutatingIds, setMutatingIds] = useState<Record<RejectionTarget['kind'], string>>({
    course: '',
    lesson: '',
    library: '',
    question: '',
  });
  const [rejectionTarget, setRejectionTarget] = useState<RejectionTarget | null>(null);
  const [rejectionNotes, setRejectionNotes] = useState('');
  const [rejectionSubmitting, setRejectionSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [actionErrorScope, setActionErrorScope] = useState('');

  const setMutating = (kind: RejectionTarget['kind'], id: string) =>
    setMutatingIds((prev) => ({ ...prev, [kind]: id }));

  async function runWorkflow<K extends WorkflowKind>(
    kind: K,
    row: WorkflowRows[K],
    status: ContentWorkflowStatus,
    reviewerNotes = '',
  ): Promise<boolean> {
    const desc = WORKFLOW_DESCRIPTORS[kind];
    setMutating(kind, row.id);
    setActionError('');
    setActionNotice('');
    try {
      const csrfToken = await getCsrfToken();
      const response = await desc.execute(row, status, reviewerNotes.trim(), csrfToken);
      if (status === 'rejected') {
        setActionNotice(response.authorNotified ? desc.notifiedText : desc.unnotifiedText);
      }
      if (desc.resetPageAlways || tab === 'review') onResetPage();
      onReload();
      return true;
    } catch (cause) {
      setActionErrorScope(listScope);
      setActionError(cause instanceof Error ? cause.message : desc.fallbackError);
      if (desc.is502(cause)) {
        if (desc.resetPageAlways || tab === 'review') onResetPage();
        onReload();
        return true;
      }
      return false;
    } finally {
      setMutating(kind, '');
    }
  }

  async function toggleCoursePublication(course: CourseSummary) {
    setMutating('course', course.id);
    setActionError('');
    try {
      const csrfToken = await getCsrfToken();
      await contentClient.coursePublication(course.id, course.revision, !course.isPublished, csrfToken);
      onReload();
    } catch (cause) {
      setActionErrorScope(listScope);
      setActionError(cause instanceof Error ? cause.message : 'تعذر تحديث نشر الدورة.');
    } finally {
      setMutating('course', '');
    }
  }

  async function prepareCourseForStudent(row: CourseSummary) {
    setMutating('course', row.id);
    setActionError('');
    try {
      const csrfToken = await getCsrfToken();
      let currentRev = row.revision;
      if (row.workflowStatus !== 'approved') {
        await contentClient.courseWorkflow(row.id, currentRev, 'approved', 'اعتماد وتجهيز للعرض', csrfToken);
        currentRev += 1;
      }
      if (!row.isPublished) {
        await contentClient.coursePublication(row.id, currentRev, true, csrfToken);
      }
      onReload();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'تعذر تجهيز الدورة للطالب.');
    } finally {
      setMutating('course', '');
    }
  }

  function openRejectDialog(target: RejectionTarget) {
    setRejectionNotes('');
    setRejectionTarget(target);
  }

  async function runTargetWorkflow(target: RejectionTarget, status: ContentWorkflowStatus, notes = '') {
    switch (target.kind) {
      case 'course':
        return runWorkflow('course', target.row, status, notes);
      case 'lesson':
        return runWorkflow('lesson', target.row, status, notes);
      case 'library':
        return runWorkflow('library', target.row, status, notes);
      case 'question':
        return runWorkflow('question', target.row, status, notes);
    }
  }

  async function submitRejection() {
    const notes = rejectionNotes.trim();
    if (!rejectionTarget || !notes || rejectionSubmitting) return;
    setRejectionSubmitting(true);
    try {
      const saved = await runTargetWorkflow(rejectionTarget, 'rejected', notes);
      if (saved) {
        setRejectionTarget(null);
        setRejectionNotes('');
      }
    } finally {
      setRejectionSubmitting(false);
    }
  }

  return {
    mutatingCourseId: mutatingIds.course,
    mutatingLessonId: mutatingIds.lesson,
    mutatingLibraryId: mutatingIds.library,
    mutatingQuestionId: mutatingIds.question,
    rejectionTarget,
    setRejectionTarget,
    rejectionNotes,
    setRejectionNotes,
    rejectionSubmitting,
    actionError,
    setActionError,
    actionNotice,
    actionErrorScope,
    setActionErrorScope,
    setCourseWorkflow: (row: CourseSummary, status: ContentWorkflowStatus, notes = '') =>
      runWorkflow('course', row, status, notes),
    setLessonWorkflow: (row: LessonSummary, status: ContentWorkflowStatus, notes = '') =>
      runWorkflow('lesson', row, status, notes),
    setLibraryWorkflow: (row: LibrarySummary, status: ContentWorkflowStatus, notes = '') =>
      runWorkflow('library', row, status, notes),
    setQuestionWorkflow: (row: QuestionSummary, status: 'approved' | 'rejected', notes = '') =>
      runWorkflow('question', row, status, notes),
    rejectCourse: (row: CourseSummary) => openRejectDialog({ kind: 'course', row }),
    rejectLesson: (row: LessonSummary) => openRejectDialog({ kind: 'lesson', row }),
    rejectLibraryItem: (row: LibrarySummary) => openRejectDialog({ kind: 'library', row }),
    rejectQuestion: (row: QuestionSummary) => openRejectDialog({ kind: 'question', row }),
    submitRejection,
    toggleCoursePublication,
    prepareCourseForStudent,
  };
}
