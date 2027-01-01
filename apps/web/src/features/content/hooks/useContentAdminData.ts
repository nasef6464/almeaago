import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { questionBankClient, type QuestionSummary } from '../../questionbank/api/questionbank-client';
import { contentClient } from '../api/content-client';
import type { ContentListFilters, ContentWorkflowStatus, TaxonomyCore } from '../api/content-types';
import type { ContentRow, ContentTab } from '../utils/contentAdminHelpers';
import { useConfirmDialog } from '../../../shared/components/ConfirmDialog';

interface UseContentAdminDataArgs {
  tab: ContentTab;
  page: number;
  setPage: (value: number | ((prev: number) => number)) => void;
  pathId: string;
  subjectId: string;
  setSubjectId: (value: string) => void;
  libraryCollectionId: string;
  workflowStatus: ContentWorkflowStatus | '';
  reloadKey: number;
  onReload: () => void;
  authLoading: boolean;
  hasUser: boolean;
  isAdmin: boolean;
  isTeacher: boolean;
  getCsrfToken: () => Promise<string>;
}

/**
 * Encapsulates taxonomy loading, debounced search, scoped list/review fetching, and delete operations.
 */
export function useContentAdminData({
  tab,
  page,
  setPage,
  pathId,
  subjectId,
  setSubjectId,
  libraryCollectionId,
  workflowStatus,
  reloadKey,
  onReload,
  authLoading,
  hasUser,
  isAdmin,
  isTeacher,
  getCsrfToken,
}: UseContentAdminDataArgs) {
  const [taxonomy, setTaxonomy] = useState<TaxonomyCore>({ paths: [], subjects: [] });
  const [taxonomyError, setTaxonomyError] = useState('');
  const [taxonomyReady, setTaxonomyReady] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [rows, setRows] = useState<ContentRow[]>([]);
  const [reviewQuestions, setReviewQuestions] = useState<QuestionSummary[]>([]);
  const [loadedListScope, setLoadedListScope] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleteErrorScope, setDeleteErrorScope] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const { askConfirm, confirmDialog } = useConfirmDialog();

  const listScope = JSON.stringify([
    tab,
    page,
    pathId,
    subjectId,
    tab === 'library' ? libraryCollectionId : '',
    debouncedSearch,
    tab === 'foundation' || tab === 'review' ? '' : workflowStatus,
    reloadKey,
  ]);

  // Fences async confirm dialogs: a list-scope change (tab, filters,
  // search, reload) while a delete dialog is open must write nothing
  // (generation pattern, as in the question bulk actions).
  const scopeGeneration = useRef(0);
  useLayoutEffect(() => {
    scopeGeneration.current += 1;
    return () => { scopeGeneration.current += 1; };
  }, [listScope]);
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;

  const searchPending = search.trim() !== debouncedSearch;
  const scopedRows = !searchPending && loadedListScope === listScope ? rows : [];
  const scopedReviewQuestions = !searchPending && loadedListScope === listScope ? reviewQuestions : [];
  const scopedHasMore = !searchPending && loadedListScope === listScope && hasMore;
  const scopedLoading = searchPending || loading || loadedListScope !== listScope;

  const teacherRequiresExactScope = isTeacher && !isAdmin;
  const waitingForTeacherScope = Boolean(teacherRequiresExactScope && (!pathId || !subjectId));

  useEffect(() => {
    const normalizedSearch = search.trim();
    if (normalizedSearch === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(normalizedSearch);
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [search, debouncedSearch, setPage]);

  useEffect(() => {
    const controller = new AbortController();
    contentClient
      .taxonomyCore(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setTaxonomy(result);
        setTaxonomyReady(true);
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
    if (taxonomyReady && subjectId && !availableSubjects.some((subject) => subject.id === subjectId)) {
      setSubjectId('');
    }
  }, [availableSubjects, subjectId, setSubjectId, taxonomyReady]);

  useEffect(() => {
    if (authLoading || !hasUser || (!isAdmin && !isTeacher) || waitingForTeacherScope) {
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
      workflowStatus: tab === 'foundation' || tab === 'review' ? '' : workflowStatus,
    };

    setRows([]);
    setReviewQuestions([]);
    setHasMore(false);
    setLoading(true);
    setDeleteError('');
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
          ).then((result) => ({
            items: result.items as ContentRow[],
            hasMore: result.hasMore,
            questions: [] as QuestionSummary[],
          }));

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
    hasUser,
    isAdmin,
    isTeacher,
    libraryCollectionId,
    page,
    pathId,
    reloadKey,
    subjectId,
    tab,
    waitingForTeacherScope,
    workflowStatus,
  ]);

  const tabDeleteKind = (): 'course' | 'lesson' | 'foundation_topic' | 'library_item' => {
    if (tab === 'courses') return 'course';
    if (tab === 'lessons') return 'lesson';
    if (tab === 'library') return 'library_item';
    return 'foundation_topic';
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  async function deleteSingleRow(row: ContentRow) {
    const kind = tabDeleteKind();
    const scope = listScope;
    const generationBeforeConfirm = scopeGeneration.current;
    if (!(await askConfirm({ title: 'تأكيد الحذف النهائي', description: `هل أنت متأكد من حذف «${row.title}» نهائيًا؟ لن يُحذف إذا كان مرتبطًا ببيانات نشطة.`, confirmLabel: 'حذف نهائي' }))) return;
    // Scope changed while the dialog was open: write nothing.
    if (scopeGeneration.current !== generationBeforeConfirm) return;
    setDeleteError('');
    setDeleteErrorScope(scope);
    try {
      const csrf = await getCsrfToken();
      if (scopeGeneration.current !== generationBeforeConfirm) return;
      await contentClient.deleteRecord(kind, row.id, csrf);
      if (scopeGeneration.current !== generationBeforeConfirm) return;
      setSelectedIds((current) => current.filter((item) => item !== row.id));
      onReload();
    } catch (cause: unknown) {
      if (scopeGeneration.current !== generationBeforeConfirm) return;
      setDeleteError(cause instanceof Error ? cause.message : 'تعذر حذف العنصر.');
    }
  }

  async function bulkDeleteSelected() {
    if (selectedIds.length === 0 || bulkDeleting) return;
    const ids = [...selectedIds];
    const kind = tabDeleteKind();
    const scope = listScope;
    const generationBeforeConfirm = scopeGeneration.current;
    if (!(await askConfirm({ title: 'تأكيد حذف العناصر المحددة', description: `هل أنت متأكد من حذف ${ids.length} عنصر محدد نهائيًا؟ العناصر المرتبطة ببيانات نشطة لن تُحذف.`, confirmLabel: 'حذف نهائي' }))) return;
    // Scope or selection changed while the dialog was open: write nothing.
    if (scopeGeneration.current !== generationBeforeConfirm) return;
    if (!ids.every((id) => selectedIdsRef.current.includes(id))) return;
    setBulkDeleting(true);
    setDeleteError('');
    setDeleteErrorScope(scope);
    try {
      const csrf = await getCsrfToken();
      if (scopeGeneration.current !== generationBeforeConfirm) return;
      const res = await contentClient.bulkDeleteRecords(kind, ids, csrf);
      if (scopeGeneration.current !== generationBeforeConfirm) return;
      setSelectedIds([]);
      if (res.blocked.length > 0) {
        setDeleteError(`تم حذف ${res.deletedIds.length} عنصر، وتعذر حذف ${res.blocked.length} لوجود ارتباطات نشطة.`);
      }
      onReload();
    } catch (cause: unknown) {
      if (scopeGeneration.current !== generationBeforeConfirm) return;
      setDeleteError(cause instanceof Error ? cause.message : 'تعذر تنفيذ الحذف الجماعي.');
    } finally {
      setBulkDeleting(false);
    }
  }

  return {
    taxonomy,
    taxonomyError,
    availableSubjects,
    search,
    setSearch,
    listScope,
    scopedRows,
    setRows,
    reviewQuestions,
    scopedReviewQuestions,
    scopedHasMore,
    scopedLoading,
    searchPending,
    loadedListScope,
    error,
    deleteError,
    deleteErrorScope,
    teacherRequiresExactScope,
    waitingForTeacherScope,
    selectedIds,
    setSelectedIds,
    toggleSelectRow,
    bulkDeleting,
    deleteSingleRow,
    bulkDeleteSelected,
    confirmDialog,
  };
}
