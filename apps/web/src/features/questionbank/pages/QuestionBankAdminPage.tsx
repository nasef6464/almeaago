import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { QuestionImageZoomModal } from '../../assessment/components/QuestionImageZoomModal';
import { useAuth } from '../../auth/state/AuthProvider';
import type { AuthUser } from '../../auth/api/auth-types';
import { MatchingCollectionMembers } from '../components/MatchingCollectionMembers';
import { QuestionAuthoringPanel } from '../components/QuestionAuthoringPanel';
import {
  QuestionBankAuthGuard,
  QuestionBankHeader,
  QuestionBankMetricsGrid,
} from '../components/QuestionBankChrome';
import { QuestionBankReviewView } from '../components/QuestionBankReviewView';
import { QuestionBulkActions } from '../components/QuestionBulkActions';
import { CollectionsManager } from '../components/QuestionCollections';
import { QuestionFiltersPanel } from '../components/QuestionFiltersPanel';
import { QuestionImportPanel } from '../components/QuestionImportPanel';
import {
  QuestionFactoryWorkspaceNav,
  type QuestionFactoryWorkspaceTab,
} from '../components/QuestionFactoryWorkspaceNav';
import {
  QuestionFactoryOperationsNav,
  type QuestionFactoryOperation,
} from '../components/QuestionFactoryOperationsNav';
import { QuestionDraftPreview } from '../components/QuestionDraftPreview';
import { QuestionFactoryExportPanel } from '../components/QuestionFactoryExportPanel';
import { QuestionRejectionDialog } from '../components/QuestionRejectionDialog';
import { StudentQuestionNotesPanel } from '../components/StudentQuestionNotesPanel';
import { QuestionReviewDetailModal } from '../components/QuestionReviewDetailModal';
import { WrittenQuestionUpdatePanel } from '../components/WrittenQuestionUpdatePanel';
import type { BookImportHandoff } from '../utils/questionBookHandoff';
import { useQuestionBankList } from '../hooks/useQuestionBankList';
import { useQuestionBankMutations } from '../hooks/useQuestionBankMutations';

export { resolveQuestionMedia } from '../utils/questionMedia';

const QuestionBookFactoryPanel = lazy(() => import('../components/QuestionBookFactoryPanel').then((module) => ({ default: module.QuestionBookFactoryPanel })));

export function QuestionBankAdminPage() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const isAdmin = Boolean(user?.role === 'admin' || user?.roles?.includes('admin'));
  const isTeacher = Boolean(
    user?.role === 'teacher' || user?.roles?.includes('teacher') || isAdmin,
  );

  if (authLoading) return <main className="p-10 text-center font-black">جاري التحقق من الصلاحيات...</main>;
  if (!user) return <QuestionBankAuthGuard variant="unauthenticated" />;
  if (!isAdmin && !isTeacher) return <QuestionBankAuthGuard variant="forbidden" email={user.email} />;
  // An identity or role change must remove the previous actor's entire private
  // workspace in the same render, even before effects cancel pending requests.
  const actorScope = JSON.stringify([user.id, user.role, [...(user.roles || [])].sort(), user.status]);
  return <QuestionBankWorkspace key={actorScope} user={user} isAdmin={isAdmin} isTeacher={isTeacher} getCsrfToken={getCsrfToken} />;
}

function QuestionBankWorkspace({ user, isAdmin, isTeacher, getCsrfToken }: {
  user: AuthUser;
  isAdmin: boolean;
  isTeacher: boolean;
  getCsrfToken: () => Promise<string>;
}) {
  const [workspaceTab, setWorkspaceTab] = useState<QuestionFactoryWorkspaceTab>('bank');
  const [continuousReview,setContinuousReview] = useState(false);
  const clearSelectionRef = useRef<() => void>(() => {});
  const list = useQuestionBankList({
    authLoading: false,
    userId: user.id,
    isAdmin,
    isTeacher,
    reviewOnly: workspaceTab === 'review',
    continuousReview,
    onRequestFailed: () => clearSelectionRef.current(),
  });

  const mutations = useQuestionBankMutations({
    userId: user?.id || '',
    isAdmin,
    taxonomy: list.taxonomy,
    rows: list.rows,
    setRows: list.setRows,
    filterScopeKey: JSON.stringify([list.filterScopeKey,list.effectiveFilters.page]),
    hasCurrentResults: list.hasCurrentResults,
    collectionsVersion: list.collectionsVersion,
    bulkBankId: list.bulkBankId,
    pending: list.pending,
    setPending: list.setPending,
    setError: list.setError,
    setNotice: list.setNotice,
    setReload: list.setReload,
    getCsrfToken,
  });
  const { setSelectedQuestionIds } = mutations;
  useEffect(() => {
    clearSelectionRef.current = () => setSelectedQuestionIds(new Set());
  }, [setSelectedQuestionIds]);

  const [factoryOperation, setFactoryOperation] = useState<QuestionFactoryOperation>('create');
  const bookScope = JSON.stringify([user?.id, list.filters.pathId, list.filters.subjectId, list.filters.collectionId]);
  const [bookHandoff, setBookHandoff] = useState<{ scope: string; book: BookImportHandoff } | null>(null);
  useEffect(() => {
    setBookHandoff(null);
  }, [bookScope]);

  const authoringBusy = list.pending === 'media' || list.pending === 'create';
  const authoringActionBlocked = () => authoringBusy || mutations.isOptionUploading();

  function seedCreateScope() {
    if (!list.filters.pathId || !list.filters.subjectId) return;
    mutations.setCreate((prev) => ({
      ...prev,
      pathId: list.filters.pathId || '',
      subjectId: list.filters.subjectId || '',
      sectionId: '',
      mainSkillId: '',
      subSkillId: '',
      collectionIds: list.filters.collectionId ? [list.filters.collectionId] : [],
    }));
  }

  function openFactoryCreate() {
    if (authoringActionBlocked()) return;
    setBookHandoff(null);
    if (!mutations.showCreate) seedCreateScope();
    mutations.setShowCreate(true);
    setFactoryOperation('create');
    setWorkspaceTab('factory');
  }

  function toggleCreatePanel() {
    if (authoringActionBlocked()) return;
    if (workspaceTab !== 'factory' || !mutations.showCreate) {
      openFactoryCreate();
      return;
    }
    mutations.setShowCreate(false);
  }

  function toggleCollectionsPanel() {
    if (authoringActionBlocked()) return;
    if (!isAdmin) return;
    setBookHandoff(null);
    if (workspaceTab === 'collections' && list.showCollectionManager) {
      list.setShowCollectionManager(false);
      setWorkspaceTab('bank');
      return;
    }
    if (!list.showCollectionManager) list.setShowCollectionManager(true);
    setWorkspaceTab('collections');
  }

  function selectWorkspaceTab(next: QuestionFactoryWorkspaceTab) {
    if (authoringActionBlocked()) return;
    if (next !== 'factory') setBookHandoff(null);
    if ((next === 'collections' || next === 'student-notes') && !isAdmin) return;
    if (next === 'collections' && !list.showCollectionManager) list.setShowCollectionManager(true);
    if (next === 'factory' && factoryOperation === 'create' && !mutations.showCreate) openFactoryCreate();
    if ((next === 'review') !== (workspaceTab === 'review')) {
      list.setFilters((prev) => ({ ...prev, page: 1 }));
    }
    setWorkspaceTab(next);
  }

  function selectFactoryOperation(next: QuestionFactoryOperation) {
    if (authoringActionBlocked()) return;
    if (next !== 'import') setBookHandoff(null);
    setFactoryOperation(next);
    if (next === 'create' && !mutations.showCreate) openFactoryCreate();
  }

  return (
    <main dir="rtl" className="mx-auto max-w-7xl space-y-5 pb-12" data-testid="question-bank-admin">
      <QuestionBankHeader
        authoringBusy={authoringBusy}
        isAdmin={isAdmin}
        showCollectionManager={list.showCollectionManager}
        onRefresh={() => list.setReload((x) => x + 1)}
        onToggleCreate={toggleCreatePanel}
        onToggleCollections={toggleCollectionsPanel}
      />

      {list.selectedSkillId ? (
        <section
          aria-label="نطاق المهارة المحددة"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-sm font-bold text-indigo-900"
        >
          <span>الأسئلة المرتبطة بالمهارة: {list.selectedSkillName || 'مهارة محددة'}</span>
          <Link
            to="/admin-dashboard/questions"
            className="rounded-xl border border-indigo-300 bg-white px-3 py-2 text-indigo-700"
          >
            عرض جميع الأسئلة
          </Link>
        </section>
      ) : null}

      {list.error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 font-bold text-rose-700">
          {list.error}
        </div>
      ) : null}
      {list.notice ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 font-bold text-emerald-700">
          {list.notice}
        </div>
      ) : null}

      {list.matchingResult?.scope === list.matchingScopeKey && isAdmin ? (
        <p
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 font-bold text-emerald-700"
        >
          تم تعديل عضوية {list.matchingResult.changed} سؤالًا.
        </p>
      ) : null}

      <QuestionBankMetricsGrid
        hasCurrentResults={list.hasCurrentResults}
        coverage={list.coverage}
        pendingReviewInScope={list.pendingReviewInScope}
      />

      <QuestionFiltersPanel
        rowsCount={list.hasCurrentResults ? list.rows.length : 0}
        hasMore={list.hasCurrentResults && list.hasMore}
        filters={workspaceTab === 'review' ? list.effectiveFilters : list.filters}
        workflowLocked={workspaceTab === 'review'}
        setFilters={list.setFilters}
        clearLinkedSkill={list.clearLinkedSkill}
        taxonomy={list.taxonomy}
        subjects={list.subjects}
        skills={list.skills}
        isAdmin={isAdmin}
        filterCollections={list.filterCollections}
        tahsiliPath={list.tahsiliPath}
      />

      <QuestionFactoryWorkspaceNav
        disabled={authoringBusy}
        activeTab={workspaceTab}
        isAdmin={isAdmin}
        pendingReview={list.hasCurrentResults ? list.pendingReviewInScope : null}
        onChange={selectWorkspaceTab}
      />

      <div
        id="question-factory-workspace-panel"
        role="tabpanel"
        aria-labelledby={`question-factory-tab-${workspaceTab}`}
        className="space-y-5"
      >
      {workspaceTab === 'student-notes' && isAdmin ? <StudentQuestionNotesPanel onOpenQuestion={(id) => void mutations.openQuestion(id)} /> : null}
      {workspaceTab === 'review' ? (
        <p role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-900">
          تم تطبيق فلتر «بانتظار المراجعة». راجع العناصر ثم افتح السؤال لاعتماده أو إعادته.
        </p>
      ) : null}

      {workspaceTab === 'collections' && isAdmin && list.showCollectionManager && (
        <section className="rounded-2xl border bg-white p-4">
          <CollectionsManager
            key={`${list.filters.pathId}:${list.filters.subjectId}`}
            pathId={list.filters.pathId || ''}
            subjectId={list.filters.subjectId || ''}
            collections={list.filterCollections.items}
            loading={list.filterCollections.loading}
            loadError={list.filterCollections.error}
            onRetry={() => list.setCollectionsVersion((x) => x + 1)}
            getCsrf={getCsrfToken}
            paths={list.taxonomy.paths}
            subjects={list.taxonomy.subjects}
            onSelectScope={(p, s) => {
              list.clearLinkedSkill();
              list.setFilters((prev) => ({
                ...prev,
                page: 1,
                pathId: p,
                subjectId: s,
                collectionId: '',
                mainSkillId: '',
                skillIds: [],
              }));
            }}
            onSaved={() => list.setCollectionsVersion((x) => x + 1)}
          />
        </section>
      )}


      {workspaceTab === 'factory' ? (
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-lg font-black text-slate-800">عمليات مصنع الأسئلة</h2>
          <p className="text-xs font-bold text-slate-500">إنشاء، استيراد، تحديث، وتصدير وفق التصنيف الحالي.</p>
        </div>
      ) : null}

      {workspaceTab === 'factory' ? (
        <QuestionFactoryOperationsNav
          disabled={authoringBusy}
          active={factoryOperation}
          isAdmin={isAdmin}
          onChange={selectFactoryOperation}
        />
      ) : null}

      {workspaceTab === 'factory' && isAdmin && factoryOperation === 'book' ? (
        <Suspense fallback={<div role="status" className="rounded-2xl border border-emerald-200 bg-white p-4 text-sm font-bold text-emerald-800">جارٍ تحميل مصنع الكتب…</div>}>
          <QuestionBookFactoryPanel
            key={bookScope}
            pathId={list.filters.pathId || ""}
            subjectId={list.filters.subjectId || ""}
            canOpenImport={Boolean(list.filters.pathId && list.filters.subjectId)}
            onOpenImport={(book) => {
              setBookHandoff({ scope: bookScope, book });
              selectFactoryOperation('import');
            }}
          />
        </Suspense>
      ) : null}

      {workspaceTab === 'factory' && factoryOperation === 'create' && !mutations.showCreate ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm font-bold text-slate-600">
          إنشاء السؤال مغلق حاليًا. اختر «إنشاء سؤال» من القائمة أو «سؤال جديد» لفتح نموذج جديد.
        </p>
      ) : null}

      {workspaceTab === 'factory' && factoryOperation === 'create' && mutations.showCreate ? (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <QuestionAuthoringPanel
          setShowCreate={mutations.setShowCreate}
          create={mutations.create}
          setCreate={mutations.setCreate}
          taxonomy={list.taxonomy}
          createSubjects={mutations.createSubjects}
          createMainSkills={mutations.createMainSkills}
          createSubSkills={mutations.createSubSkills}
          isAdmin={isAdmin}
          createCollections={mutations.createCollections}
          mediaFile={mutations.mediaFile}
          mediaAsset={mutations.mediaAsset}
          imagePreviewUrl={mutations.imagePreviewUrl}
          pending={list.pending}
          showDrawingPad={mutations.showDrawingPad}
          setShowDrawingPad={mutations.setShowDrawingPad}
          autoGenerateCode={mutations.autoGenerateCode}
          handlePasteImage={mutations.handlePasteImage}
          handleInsertDrawing={mutations.handleInsertDrawing}
          selectImage={mutations.selectImage}
          removeImage={mutations.removeImage}
          uploadMedia={mutations.uploadMedia}
          uploadOptionImage={mutations.uploadOptionImage}
          failedOptionUpload={mutations.failedOptionUpload}
          cancelFailedOptionUpload={mutations.cancelFailedOptionUpload}
          resetPrivateMedia={mutations.resetPrivateMedia}
          getCsrfToken={getCsrfToken}
          createQuestion={mutations.createQuestion}
          updateOption={mutations.updateOption}
        />
        <div id="qf-editor-review" className="scroll-mt-24 space-y-2">
          <h3 className="text-sm font-black text-amber-900">التحقق والمعاينة</h3>
          <QuestionDraftPreview create={mutations.create} imagePreviewUrl={mutations.imagePreviewUrl} />
        </div>
        </div>
      ) : null}

      {(workspaceTab === 'bank' || workspaceTab === 'review') && (
        <>
      {list.hasCurrentResults && isAdmin && list.filterCollections.items.length > 0 && (
        <MatchingCollectionMembers
          key={list.matchingScopeKey}
          filters={list.effectiveFilters}
          banks={list.filterCollections.items}
          getCsrf={getCsrfToken}
          onStart={() => list.setMatchingResult(null)}
          onApplied={(changed) => {
            list.setMatchingResult({ scope: list.matchingScopeKey, changed });
            mutations.setSelectedQuestionIds(new Set());
            list.setReload((x) => x + 1);
          }}
        />
      )}

      <QuestionBulkActions
        hasCurrentResults={list.hasCurrentResults}
        isAdmin={isAdmin}
        selectedCount={mutations.selectedQuestionIds.size}
        banks={list.filterCollections.items}
        bulkBankId={list.bulkBankId}
        setBulkBankId={list.setBulkBankId}
        pending={mutations.bulkPending ? "bulk-workflow" : list.pending}
        onApproveSelected={mutations.bulkApproveSelected}
        onRejectSelected={mutations.bulkRejectSelected}
        onDeleteSelected={mutations.bulkDeleteSelected}
        onArchiveSelected={mutations.bulkArchiveSelected}
        onBankMembershipChange={mutations.bulkBankMembershipChange}
        onClearSelection={() => mutations.setSelectedQuestionIds(new Set())}
      />

      <QuestionBankReviewView
        continuous={continuousReview} setContinuous={setContinuousReview}
        rows={list.rows} taxonomy={list.taxonomy}
        hasCurrentResults={list.hasCurrentResults}
        currentRequestFailed={list.currentRequestFailed}
        allVisibleSelected={mutations.allVisibleSelected}
        selectedQuestionIds={mutations.selectedQuestionIds}
        filters={list.filters} setFilters={list.setFilters}
        hasMore={list.hasMore}
        isAdmin={isAdmin} getCsrf={getCsrfToken} pending={mutations.bulkPending ? "bulk-workflow" : list.pending}
        setZoomImageUrl={mutations.setZoomImageUrl}
        setReload={list.setReload}
        toggleSelectAll={mutations.toggleSelectAll} toggleSelectQuestion={mutations.toggleSelectQuestion}
        openQuestion={mutations.openQuestion}
        openRejectionDialog={mutations.openRejectionDialog}
        workflow={mutations.workflow}
        duplicateQuestion={mutations.duplicateQuestion}
        cloneToBuilder={async row => {
          if (await mutations.cloneToBuilder(row)) { setWorkspaceTab('factory'); setFactoryOperation('create'); }
        }}
        deleteQuestion={mutations.deleteQuestion}
      />
        </>
      )}

      {mutations.zoomImageUrl ? (
        <QuestionImageZoomModal
          imageUrl={mutations.zoomImageUrl}
          onClose={() => mutations.setZoomImageUrl(null)}
        />
      ) : null}

      {mutations.detail ? (
        <QuestionReviewDetailModal
          detail={mutations.detail}
          previewOnly={mutations.previewOnly}
          isAdmin={isAdmin}
          user={user}
          getCsrfToken={getCsrfToken}
          taxonomy={list.taxonomy}
          collectionsVersion={list.collectionsVersion}
          setDetail={mutations.setDetail}
          setZoomImageUrl={mutations.setZoomImageUrl}
          setReload={list.setReload}
          workflow={mutations.workflow}
          openRejectionDialog={mutations.openRejectionDialog}
        />
      ) : null}

      {workspaceTab === 'factory' && isAdmin && factoryOperation === 'update' && (
        <WrittenQuestionUpdatePanel
          paths={list.taxonomy.paths}
          subjects={list.taxonomy.subjects}
          skills={list.taxonomy.skills}
          getCsrfToken={getCsrfToken}
          onUpdated={() => list.setReload((value) => value + 1)}
        />
      )}

      {workspaceTab === 'factory' && isAdmin && factoryOperation === 'export' && (
        <QuestionFactoryExportPanel
          taxonomy={list.taxonomy}
          defaultPathId={list.filters.pathId}
          defaultSubjectId={list.filters.subjectId}
          collections={list.filterCollections.items}
        />
      )}

      {workspaceTab === 'factory' && isAdmin && factoryOperation === 'import' && (
        <QuestionImportPanel
          key={bookScope}
          bookHandoff={bookHandoff?.scope === bookScope ? bookHandoff.book : undefined}
          onCancelBookHandoff={() => setBookHandoff(null)}
          collectionId={list.filters.collectionId}
          defaultPathId={list.filters.pathId}
          defaultSubjectId={list.filters.subjectId}
          defaultSkillId={list.filters.mainSkillId || list.selectedSkillId}
          skills={list.skills.filter((s) => s.kind === 'main')}
          taxonomy={list.taxonomy}
          collections={list.filterCollections.items}
          getCsrfToken={getCsrfToken}
          onImported={() => list.setReload((value) => value + 1)}
        />
      )}

      <section className="rounded-2xl border border-violet-200 bg-violet-50 p-4 text-sm leading-7 text-violet-950">
        <b>حدود الملكية:</b> Taxonomy يملك شجرة التصنيف، Media يملك دورة حياة الملف وR2، Question Bank يحتفظ
        بالمعرفات والعلاقات والإصدارات فقط.
      </section>
      {mutations.rejectionTarget ? (
        <QuestionRejectionDialog
          rejectionTarget={mutations.rejectionTarget}
          rejectionNotes={mutations.rejectionNotes}
          rejectionSubmitting={mutations.rejectionSubmitting}
          setRejectionTarget={mutations.setRejectionTarget}
          setRejectionNotes={mutations.setRejectionNotes}
          submitRejection={mutations.submitRejection}
        />
      ) : null}
      </div>
    </main>
  );
}
