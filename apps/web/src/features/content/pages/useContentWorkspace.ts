import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { useContentAdminData } from '../hooks/useContentAdminData';
import { useContentModeration } from '../hooks/useContentModeration';
import { useQuestionCollections } from '../../questionbank/components/QuestionCollections';
import type { ContentWorkflowStatus, CourseSummary } from '../api/content-types';
import { parseContentTab, type ContentTab } from '../utils/contentAdminHelpers';

export function useContentWorkspace() {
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
  const [pathId, setPathId] = useState(() => searchParams.get('pathId') || '');
  const [subjectId, setSubjectId] = useState(() => searchParams.get('subjectId') || '');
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
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState(() => searchParams.get('editCourse') || '');
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [editingLibraryId, setEditingLibraryId] = useState<string | null>(()=>searchParams.get('editLibrary') || (searchParams.get('createLibrary')==='1'?'':null));
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [previewCourse, setPreviewCourse] = useState<CourseSummary | null>(null);

  const handleReload = useCallback(() => setReloadKey((value) => value + 1), []);

  const {
    taxonomy,
    taxonomyError,
    availableSubjects,
    search,
    setSearch,
    listScope,
    scopedRows,
    setRows,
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
  } = useContentAdminData({
    tab,
    page,
    setPage,
    pathId,
    subjectId,
    setSubjectId,
    libraryCollectionId,
    workflowStatus,
    reloadKey,
    onReload: handleReload,
    authLoading,
    hasUser: Boolean(user),
    isAdmin,
    isTeacher,
    getCsrfToken,
  });

  const {
    mutatingCourseId,
    mutatingLessonId,
    mutatingLibraryId,
    mutatingQuestionId,
    rejectionTarget,
    setRejectionTarget,
    rejectionNotes,
    setRejectionNotes,
    rejectionSubmitting,
    actionError,
    actionNotice,
    actionErrorScope,
    setCourseWorkflow,
    setLessonWorkflow,
    setLibraryWorkflow,
    setQuestionWorkflow,
    rejectCourse,
    rejectLesson,
    rejectLibraryItem,
    rejectQuestion,
    submitRejection,
    toggleCoursePublication,
    prepareCourseForStudent,
  } = useContentModeration({
    tab,
    listScope,
    getCsrfToken,
    onResetPage: () => setPage(1),
    onReload: handleReload,
  });

  useEffect(() => {
    if (tab === 'foundation' && !isAdmin) setTab('courses');
  }, [isAdmin, tab]);


  return {
    user, authLoading, getCsrfToken, isAdmin,
    isTeacher, setSearchParams, tab, setTab,
    pathId, setPathId, subjectId, setSubjectId,
    workflowStatus, setWorkflowStatus, libraryCollectionId, setLibraryCollectionId,
    showLibraryCollections, setShowLibraryCollections, setLibraryCollectionsVersion, savingOrder,
    setSavingOrder, orderStatus, setOrderStatus, libraryCollections,
    page, setPage, setReloadKey, creatingCourse,
    setCreatingCourse, editingCourseId, setEditingCourseId, editingLessonId,
    setEditingLessonId, editingLibraryId, setEditingLibraryId, editingTopicId,
    setEditingTopicId, previewCourse, setPreviewCourse, taxonomy,
    taxonomyError, availableSubjects, search, setSearch,
    listScope, scopedRows, setRows, scopedReviewQuestions,
    scopedHasMore, scopedLoading, searchPending, loadedListScope,
    error, deleteError, deleteErrorScope, teacherRequiresExactScope,
    waitingForTeacherScope, selectedIds, setSelectedIds, toggleSelectRow,
    bulkDeleting, deleteSingleRow, bulkDeleteSelected, confirmDialog, mutatingCourseId,
    mutatingLessonId, mutatingLibraryId, mutatingQuestionId, rejectionTarget,
    setRejectionTarget, rejectionNotes, setRejectionNotes, rejectionSubmitting,
    actionError, actionNotice, actionErrorScope, setCourseWorkflow,
    setLessonWorkflow, setLibraryWorkflow, setQuestionWorkflow, rejectCourse,
    rejectLesson, rejectLibraryItem, rejectQuestion, submitRejection,
    toggleCoursePublication, prepareCourseForStudent,
  };
}
