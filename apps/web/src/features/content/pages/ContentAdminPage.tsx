import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderTree,
  GraduationCap,
  Library,
  Plus,
  RefreshCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useAuth } from '../../auth/state/AuthProvider';
import { contentClient } from '../api/content-client';
import { useContentAdminData } from '../hooks/useContentAdminData';
import { useContentModeration, getCourseReadinessMeta } from '../hooks/useContentModeration';
import { CourseCreatePanel } from '../components/CourseCreatePanel';
import { CourseEditorPanel } from '../components/CourseEditorPanel';
import { LessonEditorPanel } from '../components/LessonEditorPanel';
import { LibraryEditorPanel } from '../components/LibraryEditorPanel';
import { FoundationEditorPanel } from '../components/FoundationEditorPanel';
import { CollectionsManager, useQuestionCollections } from '../../questionbank/components/QuestionCollections';
import type { ContentWorkflowStatus, CourseSummary } from '../api/content-types';
import { CoursePreviewModal, ContentRejectionDialog } from '../components/ContentAdminModals';
import { ContentAdminTable } from '../components/ContentAdminTable';
import { ContentReviewQueueSection } from '../components/ContentReviewQueueSection';
import { parseContentTab, tabLabel, workflowLabels, type ContentTab } from '../utils/contentAdminHelpers';
import { AdminTablePageSkeleton, SkeletonTable } from '../../../components/ui/Skeleton';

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
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState(() => searchParams.get('editCourse') || '');
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [editingLibraryId, setEditingLibraryId] = useState<string | null>(null);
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
            {deleteError && !searchPending && deleteErrorScope === listScope ? <div className="rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm font-bold text-rose-800">{deleteError}</div> : null}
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
                <ContentReviewQueueSection
                  scopedLoading={scopedLoading}
                  scopedRows={scopedRows}
                  scopedReviewQuestions={scopedReviewQuestions}
                  error={error}
                  isAdmin={isAdmin}
                  mutatingIds={{
                    course: mutatingCourseId,
                    lesson: mutatingLessonId,
                    library: mutatingLibraryId,
                    question: mutatingQuestionId,
                  }}
                  onApprove={{
                    course: setCourseWorkflow,
                    lesson: setLessonWorkflow,
                    library: setLibraryWorkflow,
                    question: setQuestionWorkflow,
                  }}
                  onReject={{
                    course: rejectCourse,
                    lesson: rejectLesson,
                    library: rejectLibraryItem,
                    question: rejectQuestion,
                  }}
                />
              ) : scopedLoading ? (
                <SkeletonTable
                  rows={8}
                  columns={7}
                  columnWidths={['w-40', 'w-28', 'w-20', 'w-16', 'w-24', 'w-24', 'w-16']}
                />
              ) : scopedRows.length === 0 ? (
                <div className="p-10 text-center text-sm font-black text-gray-500">لا توجد عناصر مطابقة للفلاتر الحالية.</div>
              ) : (
                <ContentAdminTable
                  scopedRows={scopedRows}
                  taxonomy={taxonomy}
                  isAdmin={isAdmin}
                  selectedIds={selectedIds}
                  onToggleSelectAll={() =>
                    setSelectedIds(selectedIds.length === scopedRows.length ? [] : scopedRows.map((item) => item.id))
                  }
                  onToggleSelectRow={toggleSelectRow}
                  mutatingIds={{
                    course: mutatingCourseId,
                    lesson: mutatingLessonId,
                    library: mutatingLibraryId,
                  }}
                  onEdit={{
                    course: setEditingCourseId,
                    lesson: setEditingLessonId,
                    library: setEditingLibraryId,
                    foundation: setEditingTopicId,
                  }}
                  onPreviewCourse={setPreviewCourse}
                  onPrepareCourse={prepareCourseForStudent}
                  onToggleCoursePublication={toggleCoursePublication}
                  onWorkflow={{
                    course: setCourseWorkflow,
                    lesson: setLessonWorkflow,
                    library: setLibraryWorkflow,
                  }}
                  onReject={{
                    course: rejectCourse,
                    lesson: rejectLesson,
                    library: rejectLibraryItem,
                  }}
                  onDeleteRow={deleteSingleRow}
                />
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
        <CoursePreviewModal
          previewCourse={previewCourse}
          taxonomy={taxonomy}
          getCourseReadinessMeta={getCourseReadinessMeta}
          onClose={() => setPreviewCourse(null)}
        />
      ) : null}
      {rejectionTarget ? (
        <ContentRejectionDialog
          rejectionTarget={rejectionTarget}
          rejectionNotes={rejectionNotes}
          setRejectionNotes={setRejectionNotes}
          rejectionSubmitting={rejectionSubmitting}
          onClose={() => setRejectionTarget(null)}
          onSubmit={submitRejection}
        />
      ) : null}
    </main>
  );
}
