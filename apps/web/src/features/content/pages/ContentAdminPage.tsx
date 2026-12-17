import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  FolderTree,
  GraduationCap,
  Library,
  Plus,
  RefreshCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useAuth } from '../../auth/state/AuthProvider';
import { contentClient, ContentRequestError } from '../api/content-client';
import { courseOfferReadinessIssue } from '../courseOfferReadiness';
import { questionBankClient, QuestionBankRequestError } from '../../questionbank/api/questionbank-client';
import type { QuestionSummary } from '../../questionbank/api/questionbank-client';
import { CourseCreatePanel } from '../components/CourseCreatePanel';
import { CourseEditorPanel } from '../components/CourseEditorPanel';
import { LessonEditorPanel } from '../components/LessonEditorPanel';
import { LibraryEditorPanel } from '../components/LibraryEditorPanel';
import { FoundationEditorPanel } from '../components/FoundationEditorPanel';
import { CollectionsManager, useQuestionCollections } from '../../questionbank/components/QuestionCollections';
import type {
  ContentListFilters,
  ContentWorkflowStatus,
  CourseSummary,
  FoundationTopicSummary,
  LibrarySummary,
  LessonSummary,
  TaxonomyCore,
} from '../api/content-types';
import { AdminTablePageSkeleton, SkeletonTable } from '../../../components/ui/Skeleton';

type ContentTab = 'courses' | 'lessons' | 'foundation' | 'library' | 'review';
type ContentRow = CourseSummary | LessonSummary | FoundationTopicSummary | LibrarySummary;
// One rejection dialog serves every reviewable kind. Questions stay in
// their own state (never in ContentRow[]) so isLibraryRow can never
// mistake a question row for a library row; they merge only for display.
type RejectionTarget =
  | { kind: 'course'; row: CourseSummary }
  | { kind: 'lesson'; row: LessonSummary }
  | { kind: 'library'; row: LibrarySummary }
  | { kind: 'question'; row: QuestionSummary };

const workflowLabels: Record<ContentWorkflowStatus, string> = {
  draft: 'مسودة',
  pending_review: 'بانتظار المراجعة',
  approved: 'معتمد',
  rejected: 'مرفوض',
  archived: 'مؤرشف',
};

function tabLabel(tab: ContentTab) {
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

function workflow(row: ContentRow): ContentWorkflowStatus | undefined {
  return 'workflowStatus' in row ? row.workflowStatus : undefined;
}

function workflowClass(status: ContentWorkflowStatus) {
  if (status === 'approved') return 'bg-emerald-50 text-emerald-700';
  if (status === 'pending_review') return 'bg-amber-50 text-amber-700';
  if (status === 'rejected') return 'bg-rose-50 text-rose-700';
  if (status === 'archived') return 'bg-slate-100 text-slate-600';
  return 'bg-gray-100 text-gray-600';
}

function isCourseRow(row: ContentRow): row is CourseSummary {
  return 'isPublished' in row;
}

function isLessonRow(row: ContentRow): row is LessonSummary {
  return 'durationSeconds' in row;
}

function isLibraryRow(row: ContentRow): row is LibrarySummary {
  return 'workflowStatus' in row && 'type' in row && !('durationSeconds' in row);
}

function isFoundationRow(row: ContentRow): row is FoundationTopicSummary {
  return 'code' in row;
}

function parseContentTab(value: string | null): ContentTab {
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

export function ContentAdminPage() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const isAdmin = user?.roles.includes('admin') ?? false;
  const isTeacher = user?.roles.includes('teacher') ?? false;
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTabState] = useState(() => parseContentTab(searchParams.get('tab')));

  const setTab = (nextTab: ContentTab) => {
    setTabState(nextTab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', nextTab);
      return next;
    });
  };

  useEffect(() => {
    const urlTab = parseContentTab(searchParams.get('tab'));
    if (urlTab !== tab) {
      setTabState(urlTab);
      setPage(1);
    }
  }, [searchParams]);
  const [taxonomy, setTaxonomy] = useState<TaxonomyCore>({ paths: [], subjects: [] });
  const [taxonomyError, setTaxonomyError] = useState('');
  const [pathId, setPathId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [workflowStatus, setWorkflowStatus] = useState<ContentWorkflowStatus | ''>('');
  const [libraryCollectionId, setLibraryCollectionId] = useState('');
  const [showLibraryCollections, setShowLibraryCollections] = useState(false);
  const [libraryCollectionsVersion, setLibraryCollectionsVersion] = useState(0);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderStatus, setOrderStatus] = useState('');
  const libraryCollections = useQuestionCollections(
    isAdmin && tab === 'library' ? pathId : '',
    isAdmin && tab === 'library' ? subjectId : '',
    libraryCollectionsVersion,
  );
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ContentRow[]>([]);
  // A list response belongs to one exact view, not just to this component.
  // This also masks the previous view during the render before useEffect cleanup.
  const [loadedListScope, setLoadedListScope] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState(() => searchParams.get('editCourse') || '');
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [editingLibraryId, setEditingLibraryId] = useState<string | null>(null);
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [mutatingCourseId, setMutatingCourseId] = useState('');
  const [mutatingLessonId, setMutatingLessonId] = useState('');
  const [mutatingLibraryId, setMutatingLibraryId] = useState('');
  const [mutatingQuestionId, setMutatingQuestionId] = useState('');
  const [reviewQuestions, setReviewQuestions] = useState<QuestionSummary[]>([]);
  const [rejectionTarget, setRejectionTarget] = useState<RejectionTarget | null>(null);
  const [rejectionNotes, setRejectionNotes] = useState('');
  const [rejectionSubmitting, setRejectionSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [previewCourse, setPreviewCourse] = useState<CourseSummary | null>(null);
  const [actionErrorScope, setActionErrorScope] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const toggleSelectRow = (id: string) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const tabDeleteKind = (): 'course' | 'lesson' | 'foundation_topic' | 'library_item' => {
    if (tab === 'courses') return 'course';
    if (tab === 'lessons') return 'lesson';
    if (tab === 'library') return 'library_item';
    return 'foundation_topic';
  };

  async function deleteSingleRow(row: ContentRow) {
    const kind = tabDeleteKind();
    if (!window.confirm(`هل أنت متأكد من حذف «${row.title}» نهائيًا؟ لن يُحذف إذا كان مرتبطًا ببيانات نشطة.`)) return;
    setActionError('');
    setActionErrorScope(listScope);
    try {
      await contentClient.deleteRecord(kind, row.id, await getCsrfToken());
      setSelectedIds((current) => current.filter((item) => item !== row.id));
      setReloadKey((value) => value + 1);
    } catch (cause: unknown) {
      setActionError(cause instanceof Error ? cause.message : 'تعذر حذف العنصر.');
    }
  }

  async function bulkDeleteSelected() {
    if (selectedIds.length === 0 || bulkDeleting) return;
    if (!window.confirm(`هل أنت متأكد من حذف ${selectedIds.length} عنصر محدد نهائيًا؟ العناصر المرتبطة ببيانات نشطة لن تُحذف.`)) return;
    setBulkDeleting(true);
    setActionError('');
    setActionErrorScope(listScope);
    try {
      const res = await contentClient.bulkDeleteRecords(tabDeleteKind(), selectedIds, await getCsrfToken());
      setSelectedIds([]);
      if (res.blocked.length > 0) {
        setActionError(`تم حذف ${res.deletedIds.length} عنصر، وتعذر حذف ${res.blocked.length} لوجود ارتباطات نشطة.`);
      }
      setReloadKey((value) => value + 1);
    } catch (cause: unknown) {
      setActionError(cause instanceof Error ? cause.message : 'تعذر تنفيذ الحذف الجماعي.');
    } finally {
      setBulkDeleting(false);
    }
  }

  const listScope = JSON.stringify([
    tab, page, pathId, subjectId, tab === 'library' ? libraryCollectionId : '', debouncedSearch,
    (tab === 'foundation' || tab === 'review') ? '' : workflowStatus, reloadKey,
  ]);
  // Hide stale actions as soon as the search input changes, before its debounce fires.
  // Otherwise an old row can still be edited/published for 280ms under a new query.
  const searchPending = search.trim() !== debouncedSearch;
  const scopedRows = !searchPending && loadedListScope === listScope ? rows : [];
  const scopedReviewQuestions = !searchPending && loadedListScope === listScope ? reviewQuestions : [];
  const scopedHasMore = !searchPending && loadedListScope === listScope && hasMore;
  const scopedLoading = searchPending || loading || loadedListScope !== listScope;

  useEffect(() => {
    const normalizedSearch = search.trim();
    if (normalizedSearch === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(normalizedSearch);
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [search, debouncedSearch]);

  useEffect(() => {
    const controller = new AbortController();
    contentClient
      .taxonomyCore(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setTaxonomy(result);
        setTaxonomyError('');
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setTaxonomyError(cause instanceof Error ? cause.message : 'تعذر تحميل المسارات والمواد.');
      });
    return () => controller.abort();
  }, []);

  const availableSubjects = useMemo(
    () => taxonomy.subjects.filter((subject) => !pathId || subject.pathId === pathId),
    [pathId, taxonomy.subjects],
  );

  useEffect(() => {
    if (subjectId && !availableSubjects.some((subject) => subject.id === subjectId)) {
      setSubjectId('');
    }
  }, [availableSubjects, subjectId]);

  useEffect(() => {
    if (tab === 'foundation' && !isAdmin) setTab('courses');
  }, [isAdmin, tab]);

  const teacherRequiresExactScope = isTeacher && !isAdmin;
  const waitingForTeacherScope = Boolean(teacherRequiresExactScope && (!pathId || !subjectId));

  useEffect(() => {
    if (authLoading || !user || (!isAdmin && !isTeacher) || waitingForTeacherScope) {
      setRows([]);
      setReviewQuestions([]);
      setHasMore(false);
      setLoadedListScope('');
      setLoading(false);
      setError('');
      return;
    }

    const controller = new AbortController();
    const filters: ContentListFilters = {
      page,
      limit: 50,
      pathId,
      subjectId,
      collectionId: tab === 'library' ? libraryCollectionId : '',
      search: debouncedSearch,
      workflowStatus: (tab === 'foundation' || tab === 'review') ? '' : workflowStatus,
    };

    // A new path/subject/tab must never display rows from the previous scope.
    // Keep the filter selection visible, but clear the previous response immediately.
    setRows([]);
    setReviewQuestions([]);
    setHasMore(false);
    setLoading(true);
    setActionError('');
    setError('');

    const pending: Promise<{ items: ContentRow[]; hasMore: boolean; questions: QuestionSummary[] }> =
      tab === 'review'
        ? Promise.all([
            contentClient.courses({ ...filters, workflowStatus: 'pending_review' as ContentWorkflowStatus }, controller.signal),
            contentClient.lessons({ ...filters, workflowStatus: 'pending_review' as ContentWorkflowStatus }, controller.signal),
            contentClient.library({ ...filters, workflowStatus: 'pending_review' as ContentWorkflowStatus }, controller.signal),
            questionBankClient.list({ page, limit: 50, pathId, subjectId, search: debouncedSearch, workflowStatus: 'pending_review' }, controller.signal),
          ]).then(([courseResult, lessonResult, libraryResult, questionResult]) => ({
            items: [...courseResult.items, ...lessonResult.items, ...libraryResult.items] as ContentRow[],
            hasMore: courseResult.hasMore || lessonResult.hasMore || libraryResult.hasMore || questionResult.hasMore,
            questions: questionResult.items,
          }))
        : (tab === 'courses'
            ? contentClient.courses(filters, controller.signal)
            : tab === 'lessons'
              ? contentClient.lessons(filters, controller.signal)
              : tab === 'library'
                ? contentClient.library(filters, controller.signal)
                : contentClient.foundation(filters, controller.signal)
          ).then((result) => ({ items: result.items as ContentRow[], hasMore: result.hasMore, questions: [] as QuestionSummary[] }));

    pending
      .then((result) => {
        if (controller.signal.aborted) return;
        setRows(result.items);
        setReviewQuestions(result.questions);
        setHasMore(result.hasMore);
        setLoadedListScope(listScope);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setRows([]);
        setReviewQuestions([]);
        setHasMore(false);
        setLoadedListScope(listScope);
        setError(cause instanceof Error ? cause.message : 'تعذر تحميل المحتوى.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [
    authLoading,
    debouncedSearch,
    isAdmin,
    isTeacher,
    listScope,
    libraryCollectionId,
    page,
    pathId,
    reloadKey,
    subjectId,
    tab,
    user,
    waitingForTeacherScope,
    workflowStatus,
  ]);

  // Returns true when the transition was saved (including a saved
  // rejection whose author notification failed with 502).
  async function setCourseWorkflow(
    course: CourseSummary,
    status: ContentWorkflowStatus,
    reviewerNotes = '',
  ): Promise<boolean> {
    setMutatingCourseId(course.id);
    setActionError('');
    setActionNotice('');
    try {
      const csrfToken = await getCsrfToken();
      const response = await contentClient.courseWorkflow(
        course.id,
        course.revision,
        status,
        reviewerNotes.trim(),
        csrfToken,
      );
      if (status === 'rejected') {
        setActionNotice(response.authorNotified
          ? 'رُفضت الدورة وحُفظت ملاحظات المراجعة، وأُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات.'
          : 'رُفضت الدورة وحُفظت ملاحظات المراجعة، ويراها المؤلف عند فتح الدورة.');
      }
      if (tab === 'review') setPage(1);
      setReloadKey((value) => value + 1);
      return true;
    } catch (cause) {
      setActionErrorScope(listScope);
      setActionError(cause instanceof Error ? cause.message : 'تعذر تحديث حالة الدورة.');
      if (cause instanceof ContentRequestError && cause.status === 502) {
        if (tab === 'review') setPage(1);
        setReloadKey((value) => value + 1);
        return true;
      }
      return false;
    } finally {
      setMutatingCourseId('');
    }
  }

  async function toggleCoursePublication(course: CourseSummary) {
    setMutatingCourseId(course.id);
    setActionError('');
    try {
      const csrfToken = await getCsrfToken();
      await contentClient.coursePublication(
        course.id,
        course.revision,
        !course.isPublished,
        csrfToken,
      );
      setReloadKey((value) => value + 1);
    } catch (cause) {
      setActionErrorScope(listScope);
      setActionError(cause instanceof Error ? cause.message : 'تعذر تحديث نشر الدورة.');
    } finally {
      setMutatingCourseId('');
    }
  }

  function rejectCourse(course: CourseSummary) {
    setRejectionNotes('');
    setRejectionTarget({ kind: 'course', row: course });
  }

  function getCourseReadinessMeta(row: CourseSummary) {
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

  async function prepareCourseForStudent(row: CourseSummary) {
    setMutatingCourseId(row.id);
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
      setReloadKey((v) => v + 1);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'تعذر تجهيز الدورة للطالب.');
    } finally {
      setMutatingCourseId('');
    }
  }

  async function setLessonWorkflow(
    lesson: LessonSummary,
    status: ContentWorkflowStatus,
    reviewerNotes = '',
  ): Promise<boolean> {
    setMutatingLessonId(lesson.id);
    setActionError('');
    setActionNotice('');
    try {
      const csrfToken = await getCsrfToken();
      const response = await contentClient.lessonWorkflow(
        lesson.id,
        lesson.revision,
        status,
        reviewerNotes.trim(),
        csrfToken,
      );
      if (status === 'rejected') {
        setActionNotice(response.authorNotified
          ? 'رُفض الدرس وحُفظت ملاحظات المراجعة، وأُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات.'
          : 'رُفض الدرس وحُفظت ملاحظات المراجعة، ويراها المؤلف عند فتح الدرس.');
      }
      if (tab === 'review') setPage(1);
      setReloadKey((value) => value + 1);
      return true;
    } catch (cause) {
      setActionErrorScope(listScope);
      setActionError(cause instanceof Error ? cause.message : 'تعذر تحديث حالة الدرس.');
      if (cause instanceof ContentRequestError && cause.status === 502) {
        if (tab === 'review') setPage(1);
        setReloadKey((value) => value + 1);
        return true;
      }
      return false;
    } finally {
      setMutatingLessonId('');
    }
  }

  function rejectLesson(lesson: LessonSummary) {
    setRejectionNotes('');
    setRejectionTarget({ kind: 'lesson', row: lesson });
  }

  async function setLibraryWorkflow(
    item: LibrarySummary,
    status: ContentWorkflowStatus,
    reviewerNotes = '',
  ): Promise<boolean> {
    setMutatingLibraryId(item.id);
    setActionError('');
    setActionNotice('');
    try {
      const csrfToken = await getCsrfToken();
      const response = await contentClient.libraryWorkflow(
        item.id,
        item.revision,
        status,
        reviewerNotes.trim(),
        csrfToken,
      );
      if (status === 'rejected') {
        setActionNotice(response.authorNotified
          ? 'رُفض عنصر المكتبة وحُفظت ملاحظات المراجعة، وأُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات.'
          : 'رُفض عنصر المكتبة وحُفظت ملاحظات المراجعة، ويراها المؤلف عند فتح العنصر.');
      }
      if (tab === 'review') setPage(1);
      setReloadKey((value) => value + 1);
      return true;
    } catch (cause) {
      setActionErrorScope(listScope);
      setActionError(cause instanceof Error ? cause.message : 'تعذر تحديث حالة عنصر المكتبة.');
      if (cause instanceof ContentRequestError && cause.status === 502) {
        if (tab === 'review') setPage(1);
        setReloadKey((value) => value + 1);
        return true;
      }
      return false;
    } finally {
      setMutatingLibraryId('');
    }
  }

  function rejectLibraryItem(item: LibrarySummary) {
    setRejectionNotes('');
    setRejectionTarget({ kind: 'library', row: item });
  }

  async function setQuestionWorkflow(
    questionRow: QuestionSummary,
    status: 'approved' | 'rejected',
    reviewerNotes = '',
  ): Promise<boolean> {
    setMutatingQuestionId(questionRow.id);
    setActionError('');
    setActionNotice('');
    try {
      const csrfToken = await getCsrfToken();
      const response = await questionBankClient.workflow(
        questionRow.id,
        questionRow.currentVersion,
        status,
        reviewerNotes.trim(),
        csrfToken,
      );
      if (status === 'rejected') {
        setActionNotice(response.authorNotified
          ? 'رُفض السؤال وحُفظت ملاحظات المراجعة، وأُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات.'
          : 'رُفض السؤال وحُفظت ملاحظات المراجعة، ويراها المؤلف عند فتح السؤال.');
      }
      setPage(1);
      setReloadKey((value) => value + 1);
      return true;
    } catch (cause) {
      setActionErrorScope(listScope);
      setActionError(cause instanceof Error ? cause.message : 'تعذر تحديث حالة السؤال.');
      if (cause instanceof QuestionBankRequestError && cause.status === 502) {
        setPage(1);
        setReloadKey((value) => value + 1);
        return true;
      }
      return false;
    } finally {
      setMutatingQuestionId('');
    }
  }

  function rejectQuestion(questionRow: QuestionSummary) {
    setRejectionNotes('');
    setRejectionTarget({ kind: 'question', row: questionRow });
  }

  async function submitRejection() {
    const notes = rejectionNotes.trim();
    if (!rejectionTarget || !notes || rejectionSubmitting) return;
    setRejectionSubmitting(true);
    try {
      const saved =
        rejectionTarget.kind === 'course'
          ? await setCourseWorkflow(rejectionTarget.row, 'rejected', notes)
          : rejectionTarget.kind === 'lesson'
            ? await setLessonWorkflow(rejectionTarget.row, 'rejected', notes)
            : rejectionTarget.kind === 'library'
              ? await setLibraryWorkflow(rejectionTarget.row, 'rejected', notes)
              : await setQuestionWorkflow(rejectionTarget.row, 'rejected', notes);
      if (saved) {
        setRejectionTarget(null);
        setRejectionNotes('');
      }
    } finally {
      setRejectionSubmitting(false);
    }
  }

  if (authLoading) {
    return (
      <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-gray-50 dark:bg-slate-950 p-4 sm:p-8">
        <div className="mx-auto max-w-7xl">
          <AdminTablePageSkeleton
            title="إدارة المحتوى التعليمي"
            subtitle="إدارة ونشر الدورات، الدروس، مواضيع التأسيس، والمكتبة الرقمية"
            columns={7}
            rows={8}
            columnWidths={['w-40', 'w-28', 'w-20', 'w-16', 'w-24', 'w-24', 'w-16']}
          />
        </div>
      </main>
    );
  }
  if (!user || (!isAdmin && !isTeacher)) {
    return <main className="min-h-[calc(100vh-5rem)] bg-gray-50 p-10 text-center font-black text-rose-700">هذه الشاشة متاحة للإدارة والمعلمين المخولين فقط.</main>;
  }

  if (editingTopicId !== null) {
    return (
      <FoundationEditorPanel
        topicId={editingTopicId || undefined}
        coreTaxonomy={taxonomy}
        initialPathId={pathId}
        initialSubjectId={subjectId}
        getCsrfToken={getCsrfToken}
        onCancel={() => setEditingTopicId(null)}
        onSaved={() => {
          setEditingTopicId(null);
          setTab('foundation');
          setPage(1);
          setReloadKey((value) => value + 1);
        }}
      />
    );
  }

  if (editingLibraryId !== null) {
    return (
      <LibraryEditorPanel
        itemId={editingLibraryId || undefined}
        coreTaxonomy={taxonomy}
        initialPathId={pathId}
        initialSubjectId={subjectId}
        lockScope={teacherRequiresExactScope}
        getCsrfToken={getCsrfToken}
        onCancel={() => setEditingLibraryId(null)}
        onSaved={() => {
          setEditingLibraryId(null);
          setTab('library');
          setPage(1);
          setReloadKey((value) => value + 1);
        }}
      />
    );
  }

  if (editingLessonId !== null) {
    return (
      <LessonEditorPanel
        lessonId={editingLessonId || undefined}
        coreTaxonomy={taxonomy}
        initialPathId={pathId}
        initialSubjectId={subjectId}
        lockScope={teacherRequiresExactScope}
        getCsrfToken={getCsrfToken}
        onCancel={() => setEditingLessonId(null)}
        onSaved={() => {
          setEditingLessonId(null);
          setTab('lessons');
          setPage(1);
          setReloadKey((value) => value + 1);
        }}
      />
    );
  }

  if (editingCourseId) {
    return (
      <CourseEditorPanel
        key={`${user.id}:${editingCourseId}`}
        actorId={user.id}
        courseId={editingCourseId}
        coreTaxonomy={taxonomy}
        isAdmin={isAdmin}
        lockScope={teacherRequiresExactScope}
        getCsrfToken={getCsrfToken}
        onCancel={() => { setEditingCourseId(''); setSearchParams(previous => { const next = new URLSearchParams(previous); next.delete('editCourse'); return next; }); }}
        onChanged={() => setReloadKey((value) => value + 1)}
      />
    );
  }

  if (creatingCourse) {
    return (
      <CourseCreatePanel
        coreTaxonomy={taxonomy}
        initialPathId={pathId}
        initialSubjectId={subjectId}
        lockScope={teacherRequiresExactScope}
        getCsrfToken={getCsrfToken}
        onCancel={() => setCreatingCourse(false)}
        onCreated={() => {
          setCreatingCourse(false);
          setTab('courses');
          setPage(1);
          setReloadKey((value) => value + 1);
        }}
      />
    );
  }

  const tabs: Array<{ id: ContentTab; label: string; icon: typeof BookOpen }> = [
    { id: 'courses', label: 'الدورات', icon: GraduationCap },
    { id: 'lessons', label: 'الدروس', icon: BookOpen },
    ...(isAdmin ? [{ id: 'foundation' as const, label: 'التأسيس', icon: FolderTree }] : []),
    { id: 'library', label: 'المكتبة', icon: Library },
    { id: 'review', label: 'اعتماد المحتوى', icon: CheckCircle2 },
  ];

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-gray-50 px-3 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <section className="flex flex-col gap-4 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-black text-gray-900">إدارة المحتوى التعليمي</h1>
          </div>
          <button
            type="button"
            disabled={
              (tab === 'foundation' && !isAdmin) ||
              (teacherRequiresExactScope && tab !== 'foundation' && (!pathId || !subjectId))
            }
            title={
              teacherRequiresExactScope && tab !== 'foundation' && (!pathId || !subjectId)
                ? 'اختر المسار والمادة أولًا لتثبيت نطاق المعلم.'
                : tab === 'courses'
                  ? 'إنشاء دورة جديدة'
                  : tab === 'lessons'
                    ? 'إضافة درس جديد'
                    : tab === 'library'
                      ? 'إضافة عنصر للمكتبة'
                      : 'إضافة موضوع تأسيس'
            }
            onClick={() => {
              if (tab === 'courses') setCreatingCourse(true);
              if (tab === 'lessons') setEditingLessonId('');
              if (tab === 'library') setEditingLibraryId('');
              if (tab === 'foundation') setEditingTopicId('');
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-black text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus size={18} />
            {tab === 'courses'
              ? 'إنشاء دورة جديدة'
              : tab === 'lessons'
                ? 'إضافة درس جديد'
                : tab === 'library'
                  ? 'إضافة للمكتبة'
                  : 'إضافة موضوع'}
          </button>
        </section>

        <section className="rounded-2xl border border-gray-100 bg-white p-2 shadow-sm">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setPage(1);
                    setWorkflowStatus('');
                  }}
                  className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-black transition ${active ? 'bg-indigo-600 text-white shadow-sm' : 'text-gray-600 hover:bg-gray-50'}`}
                >
                  <Icon size={18} />
                  {item.label}
                </button>
              );
            })}
          </div>
        </section>

        <section className="grid gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm md:grid-cols-2 xl:grid-cols-5">
          <label className="relative block xl:col-span-2">
            <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={`ابحث في ${tabLabel(tab)}...`}
              className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2.5 pl-3 pr-10 text-sm font-bold outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-2 focus:ring-indigo-100"
            />
          </label>

          <select
            value={pathId}
            onChange={(event) => {
              setPathId(event.target.value);
              setSubjectId('');
              setLibraryCollectionId('');
              setPage(1);
            }}
            className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm font-bold text-gray-700 outline-none"
          >
            <option value="">كل المسارات</option>
            {taxonomy.paths.map((path) => <option key={path.id} value={path.id}>{path.name}</option>)}
          </select>

          <select
            value={subjectId}
            disabled={!pathId}
            onChange={(event) => {
              setSubjectId(event.target.value);
              setLibraryCollectionId('');
              setPage(1);
            }}
            className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm font-bold text-gray-700 outline-none disabled:opacity-50"
          >
            <option value="">كل المواد</option>
            {availableSubjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>

          {tab === 'review' ? null : tab !== 'foundation' ? (
            <select
              value={workflowStatus}
              onChange={(event) => {
                setWorkflowStatus(event.target.value as ContentWorkflowStatus | '');
                setPage(1);
              }}
              className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm font-bold text-gray-700 outline-none"
            >
              <option value="">كل الحالات</option>
              {Object.entries(workflowLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          ) : (
            <button type="button" onClick={() => setReloadKey((value) => value + 1)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm font-black text-gray-700">
              <RefreshCcw size={17} />
              تحديث
            </button>
          )}
        </section>

        {tab === 'library' && isAdmin ? (
          <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowLibraryCollections((v) => !v)}
                  className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100"
                >
                  {showLibraryCollections ? 'إخفاء إدارة أقسام المكتبة' : 'إدارة أقسام المكتبة'}
                </button>
                <select
                  aria-label="فلتر قسم المكتبة"
                  value={libraryCollectionId}
                  disabled={!pathId || !subjectId}
                  onChange={(event) => {
                    setLibraryCollectionId(event.target.value);
                    setPage(1);
                  }}
                  className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold text-gray-700 disabled:opacity-50"
                >
                  <option value="">كل الأقسام</option>
                  {libraryCollections.items.map((col) => (
                    <option key={col.id} value={col.id}>{col.name}</option>
                  ))}
                </select>
              </div>
            </div>
            {showLibraryCollections ? (
              <CollectionsManager
                key={`lib:${pathId}:${subjectId}`}
                pathId={pathId}
                subjectId={subjectId}
                collections={libraryCollections.items}
                loading={libraryCollections.loading}
                loadError={libraryCollections.error}
                onRetry={() => setLibraryCollectionsVersion((x) => x + 1)}
                getCsrf={getCsrfToken}
                paths={taxonomy.paths}
                subjects={taxonomy.subjects}
                onSelectScope={(p, s) => {
                  setPathId(p);
                  setSubjectId(s);
                  setLibraryCollectionId('');
                  setPage(1);
                }}
                onSaved={() => setLibraryCollectionsVersion((x) => x + 1)}
              />
            ) : null}
            {libraryCollectionId && scopedRows.length > 1 ? (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3" data-testid="library-collection-order">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-700">ترتيب ملفات القسم المحدد</span>
                  <button
                    type="button"
                    disabled={savingOrder || Boolean(search.trim()) || Boolean(workflowStatus)}
                    onClick={async () => {
                      setSavingOrder(true);
                      setOrderStatus('');
                      try {
                        await contentClient.setLibraryCollectionItems(
                          libraryCollectionId,
                          scopedRows.map((r, idx) => ({ itemId: r.id, sortOrder: (page - 1) * 50 + idx })),
                          await getCsrfToken(),
                        );
                        setOrderStatus('تم حفظ ترتيب الملفات في القسم.');
                      } catch {
                        setOrderStatus('تعذر حفظ ترتيب الملفات.');
                      } finally {
                        setSavingOrder(false);
                      }
                    }}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-black text-white disabled:opacity-50"
                  >
                    {savingOrder ? 'جارٍ الحفظ...' : 'حفظ ترتيب الملفات'}
                  </button>
                </div>
                {(search.trim() || workflowStatus) ? (
                  <p className="text-[11px] font-bold text-amber-700">امسح البحث وفلتر الحالة لحفظ ترتيب القسم دون فجوات.</p>
                ) : null}
                <div className="space-y-1.5">
                  {scopedRows.map((row, idx) => (
                    <div key={row.id} className="flex items-center justify-between gap-2 rounded-lg border bg-white px-3 py-1.5 text-xs font-bold">
                      <span>{(page - 1) * 50 + idx + 1}. {row.title}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`رفع ${row.title}`}
                          disabled={idx === 0 || savingOrder}
                          onClick={() => {
                            setRows((prev) => {
                              const next = [...prev];
                              [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                              return next;
                            });
                          }}
                          className="rounded border px-2 py-0.5 disabled:opacity-40"
                        >↑</button>
                        <button
                          type="button"
                          aria-label={`خفض ${row.title}`}
                          disabled={idx === scopedRows.length - 1 || savingOrder}
                          onClick={() => {
                            setRows((prev) => {
                              const next = [...prev];
                              [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                              return next;
                            });
                          }}
                          className="rounded border px-2 py-0.5 disabled:opacity-40"
                        >↓</button>
                      </div>
                    </div>
                  ))}
                </div>
                {orderStatus ? <p role="status" className="text-xs font-bold text-indigo-700">{orderStatus}</p> : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {taxonomyError ? <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">{taxonomyError}</div> : null}
        {waitingForTeacherScope ? (
          <div className="rounded-2xl border border-blue-100 bg-blue-50 p-5 text-sm font-bold leading-7 text-blue-800">
            اختر المسار ثم المادة لقراءة نطاق المدرسة/المدرب المصرح لك به. لا يتم تنفيذ طلب واسع للمعلم قبل تحديد النطاق.
          </div>
        ) : null}

        {!waitingForTeacherScope ? (
          <>
            {error && !searchPending && loadedListScope === listScope ? <div className="rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm font-bold text-rose-800">{error}</div> : null}
            {actionError && !searchPending && actionErrorScope === listScope ? <div className="rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm font-bold text-rose-800">{actionError}</div> : null}
            {actionNotice && !searchPending ? <div role="status" className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4 text-sm font-bold text-emerald-800">{actionNotice}</div> : null}

            <section className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-gray-100 px-4 py-4">
                <div>
                  <h2 className="font-black text-gray-900">{tabLabel(tab)}</h2>
                  <p className="mt-1 text-xs font-bold text-gray-400">صفحة {page.toLocaleString('ar-SA')} · {tab === 'review' ? '50 عنصرًا لكل نوع كحد أقصى' : '50 عنصرًا كحد أقصى'}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedIds.length > 0 ? (
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() => void bulkDeleteSelected()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      <Trash2 size={14} />
                      {bulkDeleting ? 'جاري الحذف...' : `حذف المحدد (${selectedIds.length})`}
                    </button>
                  ) : null}
                  <button type="button" onClick={() => setReloadKey((value) => value + 1)} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-xs font-black text-gray-600">
                    <RefreshCcw size={15} className={scopedLoading ? 'animate-spin' : ''} />
                    تحديث
                  </button>
                </div>
              </div>

              {tab === 'review' ? (
                scopedLoading ? (
                  <SkeletonTable
                    rows={8}
                    columns={4}
                    columnWidths={['w-40', 'w-20', 'w-24', 'w-32']}
                  />
                ) : scopedRows.length === 0 && scopedReviewQuestions.length === 0 ? (
                  <div className="p-10 text-center text-sm font-black text-gray-500">{error ? 'تعذر تحميل قائمة المراجعة بالكامل. استخدم تحديث لإعادة المحاولة.' : 'لا توجد عناصر بانتظار المراجعة.'}</div>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {[
                      ...scopedRows.map((row) => ({
                        kind: (isCourseRow(row) ? 'course' : isLessonRow(row) ? 'lesson' : 'library') as 'course' | 'lesson' | 'library',
                        row: row as ContentRow,
                      })),
                      ...scopedReviewQuestions.map((row) => ({ kind: 'question' as const, row })),
                    ]
                      .sort((a, b) => new Date(b.row.updatedAt).getTime() - new Date(a.row.updatedAt).getTime())
                      .map(({ kind, row }) => {
                      const kindLabel = kind === 'course' ? 'دورة' : kind === 'lesson' ? 'درس' : kind === 'library' ? 'مكتبة' : 'سؤال';
                      const title = kind === 'question' ? ((row as QuestionSummary).text || (row as QuestionSummary).questionCode) : (row as ContentRow).title;
                      const mutating =
                        kind === 'course' ? mutatingCourseId === row.id
                        : kind === 'lesson' ? mutatingLessonId === row.id
                        : kind === 'library' ? mutatingLibraryId === row.id
                        : mutatingQuestionId === row.id;
                      const approve = () => {
                        if (kind === 'course') return setCourseWorkflow(row as CourseSummary, 'approved');
                        if (kind === 'lesson') return setLessonWorkflow(row as LessonSummary, 'approved');
                        if (kind === 'library') return setLibraryWorkflow(row as LibrarySummary, 'approved');
                        return setQuestionWorkflow(row as QuestionSummary, 'approved');
                      };
                      const reject = () => {
                        if (kind === 'course') return rejectCourse(row as CourseSummary);
                        if (kind === 'lesson') return rejectLesson(row as LessonSummary);
                        if (kind === 'library') return rejectLibraryItem(row as LibrarySummary);
                        return rejectQuestion(row as QuestionSummary);
                      };
                      return (
                        <div key={`${kind}-${row.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3">
                          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-black text-indigo-700">{kindLabel}</span>
                          <span className="min-w-0 flex-1 truncate font-bold text-gray-800">{title}</span>
                          <span className="text-xs font-bold text-gray-400">{new Date(row.updatedAt).toLocaleString('ar-SA')}</span>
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
                )
              ) : scopedLoading ? (
                <SkeletonTable
                  rows={8}
                  columns={7}
                  columnWidths={['w-40', 'w-28', 'w-20', 'w-16', 'w-24', 'w-24', 'w-16']}
                />
              ) : scopedRows.length === 0 ? (
                <div className="p-10 text-center text-sm font-black text-gray-500">لا توجد عناصر مطابقة للفلاتر الحالية.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-right text-sm">
                    <thead className="bg-gray-50 text-xs font-black text-gray-500">
                      <tr>
                        <th className="w-10 px-3 py-3">
                          <input
                            type="checkbox"
                            aria-label="تحديد جميع العناصر"
                            checked={scopedRows.length > 0 && selectedIds.length === scopedRows.length}
                            onChange={() => setSelectedIds(selectedIds.length === scopedRows.length ? [] : scopedRows.map((item) => item.id))}
                            className="h-4 w-4 rounded border-gray-300 text-indigo-600"
                          />
                        </th>
                        <th className="px-4 py-3">العنوان</th>
                        <th className="px-4 py-3">المسار / المادة</th>
                        <th className="px-4 py-3">الحالة</th>
                        <th className="px-4 py-3">الظهور</th>
                        <th className="px-4 py-3">النوع / المستوى</th>
                        <th className="px-4 py-3">آخر تحديث</th>
                        <th className="px-4 py-3">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {scopedRows.map((row) => {
                        const path = taxonomy.paths.find((item) => item.id === row.pathId);
                        const subject = taxonomy.subjects.find((item) => item.id === row.subjectId);
                        const status = workflow(row);
                        const type = 'level' in row ? row.level : 'type' in row ? row.type : 'code' in row ? row.code : '-';
                        return (
                          <tr key={row.id} className="text-gray-700 hover:bg-gray-50/70">
                            <td className="px-3 py-4">
                              <input
                                type="checkbox"
                                aria-label={`تحديد ${row.title}`}
                                checked={selectedIds.includes(row.id)}
                                onChange={() => toggleSelectRow(row.id)}
                                className="h-4 w-4 rounded border-gray-300 text-indigo-600"
                              />
                            </td>
                            <td className="px-4 py-4"><div className="font-black text-gray-900">{row.title}</div></td>
                            <td className="px-4 py-4"><div className="font-bold">{path?.name || row.pathId}</div><div className="mt-1 text-xs text-gray-500">{subject?.name || row.subjectId}</div></td>
                            <td className="px-4 py-4">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {status ? <span className={`rounded-full px-3 py-1 text-xs font-black ${workflowClass(status)}`}>{workflowLabels[status]}</span> : <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-600">{'status' in row ? row.status : '-'}</span>}
                                {isCourseRow(row) && (() => {
                                  const rMeta = getCourseReadinessMeta(row);
                                  return (
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-black ${rMeta.className}`}
                                      title={rMeta.issues.join('، ') || 'جاهز للطالب'}
                                    >
                                      {rMeta.isReady ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                                      {rMeta.label}
                                    </span>
                                  );
                                })()}
                              </div>
                            </td>
                            <td className="px-4 py-4"><span className={`rounded-full px-3 py-1 text-xs font-black ${row.isVisible ? 'bg-sky-50 text-sky-700' : 'bg-gray-100 text-gray-500'}`}>{row.isVisible ? 'ظاهر' : 'مخفي'}</span></td>
                            <td className="px-4 py-4 font-bold text-gray-600">{type || '-'}</td>
                            <td className="px-4 py-4 text-xs font-bold text-gray-500">{new Date(row.updatedAt).toLocaleString('ar-SA')}</td>
                            <td className="px-4 py-4">
                              {isCourseRow(row) ? (
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={mutatingCourseId === row.id}
                                    onClick={() => setEditingCourseId(row.id)}
                                    className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-black text-blue-800 disabled:opacity-50 cursor-pointer"
                                  >
                                    تعديل / المنهج
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPreviewCourse(row)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-black text-gray-700 hover:bg-gray-100 cursor-pointer"
                                    title="معاينة الدورة"
                                  >
                                    <Eye size={13} />
                                    معاينة
                                  </button>
                                  {(() => {
                                    const rMeta = getCourseReadinessMeta(row);
                                    if (!rMeta.isReady && isAdmin && !rMeta.offerIssue) {
                                      return (
                                        <button
                                          type="button"
                                          disabled={mutatingCourseId === row.id}
                                          onClick={() => void prepareCourseForStudent(row)}
                                          className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-black text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
                                          title={rMeta.issues.join('، ')}
                                        >
                                          تجهيز للطالب
                                        </button>
                                      );
                                    }
                                    return null;
                                  })()}
                                  {(row.workflowStatus === 'draft' || row.workflowStatus === 'rejected') ? (
                                    <button
                                      type="button"
                                      disabled={mutatingCourseId === row.id}
                                      onClick={() => void setCourseWorkflow(row, 'pending_review')}
                                      className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-black text-amber-800 disabled:opacity-50"
                                    >
                                      إرسال للمراجعة
                                    </button>
                                  ) : null}
                                  {row.workflowStatus === 'pending_review' && !isAdmin ? (
                                    <button
                                      type="button"
                                      disabled={mutatingCourseId === row.id}
                                      onClick={() => void setCourseWorkflow(row, 'draft')}
                                      className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-black text-gray-700 disabled:opacity-50"
                                    >
                                      سحب للمسودة
                                    </button>
                                  ) : null}
                                  {row.workflowStatus === 'pending_review' && isAdmin ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={mutatingCourseId === row.id}
                                        onClick={() => void setCourseWorkflow(row, 'approved')}
                                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-black text-emerald-800 disabled:opacity-50"
                                      >
                                        اعتماد
                                      </button>
                                      <button
                                        type="button"
                                        disabled={mutatingCourseId === row.id}
                                        onClick={() => rejectCourse(row)}
                                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-800 disabled:opacity-50"
                                      >
                                        رفض
                                      </button>
                                    </>
                                  ) : null}
                                  {row.workflowStatus === 'approved' && isAdmin ? (
                                    <button
                                      type="button"
                                      disabled={mutatingCourseId === row.id}
                                      onClick={() => void toggleCoursePublication(row)}
                                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-black text-indigo-800 disabled:opacity-50"
                                    >
                                      {row.isPublished ? 'إلغاء النشر' : 'نشر'}
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    onClick={() => void deleteSingleRow(row)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100"
                                  >
                                    <Trash2 size={13} />
                                    حذف
                                  </button>
                                </div>
                              ) : isLessonRow(row) ? (
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={mutatingLessonId === row.id}
                                    onClick={() => setEditingLessonId(row.id)}
                                    className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-black text-blue-800 disabled:opacity-50"
                                  >
                                    تعديل
                                  </button>
                                  {(row.workflowStatus === 'draft' || row.workflowStatus === 'rejected') ? (
                                    <button
                                      type="button"
                                      disabled={mutatingLessonId === row.id}
                                      onClick={() => void setLessonWorkflow(row, 'pending_review')}
                                      className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-black text-amber-800 disabled:opacity-50"
                                    >
                                      إرسال للمراجعة
                                    </button>
                                  ) : null}
                                  {row.workflowStatus === 'pending_review' && !isAdmin ? (
                                    <button
                                      type="button"
                                      disabled={mutatingLessonId === row.id}
                                      onClick={() => void setLessonWorkflow(row, 'draft')}
                                      className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-black text-gray-700 disabled:opacity-50"
                                    >
                                      سحب للمسودة
                                    </button>
                                  ) : null}
                                  {row.workflowStatus === 'pending_review' && isAdmin ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={mutatingLessonId === row.id}
                                        onClick={() => void setLessonWorkflow(row, 'approved')}
                                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-black text-emerald-800 disabled:opacity-50"
                                      >
                                        اعتماد
                                      </button>
                                      <button
                                        type="button"
                                        disabled={mutatingLessonId === row.id}
                                        onClick={() => rejectLesson(row)}
                                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-800 disabled:opacity-50"
                                      >
                                        رفض
                                      </button>
                                    </>
                                  ) : null}
                                  <button
                                    type="button"
                                    onClick={() => void deleteSingleRow(row)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100"
                                  >
                                    <Trash2 size={13} />
                                    حذف
                                  </button>
                                </div>
                              ) : isLibraryRow(row) ? (
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={mutatingLibraryId === row.id}
                                    onClick={() => setEditingLibraryId(row.id)}
                                    className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-black text-blue-800 disabled:opacity-50"
                                  >
                                    تعديل
                                  </button>
                                  {(row.workflowStatus === 'draft' || row.workflowStatus === 'rejected') ? (
                                    <button
                                      type="button"
                                      disabled={mutatingLibraryId === row.id}
                                      onClick={() => void setLibraryWorkflow(row, 'pending_review')}
                                      className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-black text-amber-800 disabled:opacity-50"
                                    >
                                      إرسال للمراجعة
                                    </button>
                                  ) : null}
                                  {row.workflowStatus === 'pending_review' && !isAdmin ? (
                                    <button
                                      type="button"
                                      disabled={mutatingLibraryId === row.id}
                                      onClick={() => void setLibraryWorkflow(row, 'draft')}
                                      className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-black text-gray-700 disabled:opacity-50"
                                    >
                                      سحب للمسودة
                                    </button>
                                  ) : null}
                                  {row.workflowStatus === 'pending_review' && isAdmin ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={mutatingLibraryId === row.id}
                                        onClick={() => void setLibraryWorkflow(row, 'approved')}
                                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-black text-emerald-800 disabled:opacity-50"
                                      >
                                        اعتماد
                                      </button>
                                      <button
                                        type="button"
                                        disabled={mutatingLibraryId === row.id}
                                        onClick={() => rejectLibraryItem(row)}
                                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-800 disabled:opacity-50"
                                      >
                                        رفض
                                      </button>
                                    </>
                                  ) : null}
                                  <button
                                    type="button"
                                    onClick={() => void deleteSingleRow(row)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100"
                                  >
                                    <Trash2 size={13} />
                                    حذف
                                  </button>
                                </div>
                              ) : isFoundationRow(row) ? (
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingTopicId(row.id)}
                                    className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-black text-blue-800"
                                  >
                                    تعديل / روابط
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void deleteSingleRow(row)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100"
                                  >
                                    <Trash2 size={13} />
                                    حذف
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs font-bold text-gray-400">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex items-center justify-between border-t border-gray-100 px-4 py-4">
                <button type="button" disabled={page <= 1 || scopedLoading} onClick={() => setPage((value) => Math.max(1, value - 1))} className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 text-xs font-black text-gray-700 disabled:opacity-40"><ChevronRight size={16} />السابق</button>
                <span className="text-xs font-black text-gray-500">صفحة {page.toLocaleString('ar-SA')}</span>
                <button type="button" disabled={!scopedHasMore || scopedLoading} onClick={() => setPage((value) => value + 1)} className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 text-xs font-black text-gray-700 disabled:opacity-40">التالي<ChevronLeft size={16} /></button>
              </div>
            </section>
          </>
        ) : null}
      </div>

      {previewCourse ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setPreviewCourse(null)}
          dir="rtl"
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-4">
              <div>
                <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-black text-emerald-700">
                  معاينة الدورة (LMS)
                </span>
                <h3 className="mt-2 text-xl font-black text-gray-900">{previewCourse.title}</h3>
                <p className="mt-1 text-xs text-gray-500">
                  ملخص جاهزية الدورة وما يظهر للطالب والزائر.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCourse(null)}
                className="rounded-full bg-gray-100 p-2 text-gray-500 hover:bg-gray-200 cursor-pointer"
                aria-label="إغلاق المعاينة"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 text-right">
              <div className="rounded-2xl bg-slate-50 p-3.5">
                <div className="text-[11px] font-black text-slate-500">المسار</div>
                <div className="mt-1 text-xs font-black text-slate-900 truncate">
                  {taxonomy.paths.find((p) => p.id === previewCourse.pathId)?.name || 'غير محدد'}
                </div>
              </div>
              <div className="rounded-2xl bg-indigo-50 p-3.5">
                <div className="text-[11px] font-black text-indigo-500">المادة</div>
                <div className="mt-1 text-xs font-black text-indigo-900 truncate">
                  {taxonomy.subjects.find((s) => s.id === previewCourse.subjectId)?.name || 'غير محدد'}
                </div>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-3.5">
                <div className="text-[11px] font-black text-emerald-500">المستوى</div>
                <div className="mt-1 text-xs font-black text-emerald-900">
                  {previewCourse.level || 'مبتدئ'}
                </div>
              </div>
              <div className="rounded-2xl bg-amber-50 p-3.5">
                <div className="text-[11px] font-black text-amber-500">المدة</div>
                <div className="mt-1 text-xs font-black text-amber-900">
                  {previewCourse.durationMinutes || 0} دقيقة
                </div>
              </div>
            </div>

            {/* Readiness card */}
            {(() => {
              const rMeta = getCourseReadinessMeta(previewCourse);
              return (
                <div className={`mt-5 rounded-2xl border p-4 text-xs font-medium space-y-2 ${rMeta.className}`}>
                  <div className="flex items-center gap-2 font-black text-sm">
                    {rMeta.isReady ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                    <span>جاهزية العرض: {rMeta.label}</span>
                  </div>
                  {rMeta.issues.length > 0 ? (
                    <ul className="list-disc pr-5 space-y-1">
                      {rMeta.issues.map((issue, idx) => (
                        <li key={idx}>{issue}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>الدورة مستوفية لجميع شروط الظهور والاعتماد ويمكن للطلاب الوصول إليها.</p>
                  )}
                </div>
              );
            })()}

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setPreviewCourse(null)}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs font-black text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                إغلاق
              </button>
              <a
                href={`/course-preview/${previewCourse.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-black text-white hover:bg-indigo-700 shadow-sm"
              >
                <ExternalLink size={14} />
                فتح صفحة الدورة كطالب
              </a>
            </div>
          </div>
        </div>
      ) : null}
      {rejectionTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-label="رفض مع ملاحظات المراجعة">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-black text-gray-900">رفض مع ملاحظات المراجعة</h3>
                <p className="mt-1 text-sm font-bold text-gray-500">
                  {rejectionTarget.kind === 'question'
                    ? (rejectionTarget.row.text || rejectionTarget.row.questionCode)
                    : rejectionTarget.row.title}
                </p>
              </div>
              <button
                type="button"
                disabled={rejectionSubmitting}
                onClick={() => setRejectionTarget(null)}
                className="rounded-full bg-gray-100 p-2 text-gray-500 hover:bg-gray-200 disabled:opacity-50"
                aria-label="إغلاق حوار الرفض"
              >
                <X size={18} />
              </button>
            </div>
            <label className="mt-4 block text-sm font-black text-gray-800" htmlFor="content-rejection-notes">
              اشرح المطلوب تعديله للمؤلف
            </label>
            <textarea
              id="content-rejection-notes"
              value={rejectionNotes}
              onChange={(event) => setRejectionNotes(event.target.value)}
              rows={5}
              maxLength={4000}
              autoFocus
              placeholder="مثال: راجع صياغة العنوان وأضف الأهداف التعليمية قبل إعادة الإرسال."
              className="mt-2 w-full rounded-2xl border border-gray-200 p-3 text-sm font-bold text-gray-800 outline-none focus:border-rose-300 focus:ring-2 focus:ring-rose-100"
            />
            <p className="mt-2 text-xs font-bold text-gray-400">الملاحظات إلزامية، وتصل المؤلف في إشعار داخل المنصة وتبقى ظاهرة له عند فتح العنصر.</p>
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={rejectionSubmitting}
                onClick={() => setRejectionTarget(null)}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs font-black text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={rejectionSubmitting || !rejectionNotes.trim()}
                onClick={() => void submitRejection()}
                className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {rejectionSubmitting ? 'جاري الرفض...' : 'تأكيد الرفض'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
