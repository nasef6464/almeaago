import { IMPORT_DRAFT_MAX_BYTES, isImportDraftWithinDepth } from '../utils/questionImportDraftLimits';
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQuestionImportPresentation } from '../hooks/useQuestionImportPresentation';
import { RouteErrorBoundary } from '../../../shared/components/RouteErrorBoundary';
import { useAuth } from '../../auth/state/AuthProvider';
import type { TaxonomyFull } from '../../content/api/content-types';
import { taxonomyAdminClient } from '../../taxonomy/api/taxonomy-admin-client';
import { questionBankClient, type QuestionCollection } from '../api/questionbank-client';
import { useFactoryImportTaxonomy } from '../hooks/useFactoryImportTaxonomy';
import { useAuthoringRequestMatch } from '../hooks/useAuthoringRequestMatch';
import { useQuestionImportBatch } from '../hooks/useQuestionImportBatch';
import { useQuestionImportDraft } from '../hooks/useQuestionImportDraft';
import {
  useQuestionImportUpload,
  type ImportPendingKind,
} from '../hooks/useQuestionImportUpload';
import { QuestionImportFileControls } from './QuestionImportFileControls';
import { QuestionImportBatchStatus } from './QuestionImportBatchStatus';
import { QuestionImportDraftBanners } from './QuestionImportDraftBanners';
import { QuestionImportItemReview } from './QuestionImportItemReview';
import { QuestionImportMediaFactoryBar } from './QuestionImportMediaFactoryBar';
import { QuestionImportStaffDirectory } from './QuestionImportStaffDirectory';
import { ImportReport } from './QuestionImportReport';
import {
  resolveQuestionPresentationDefaults,
  type QuestionPresentationPreset,
} from '../utils/questionPresentationDefaults';
import {
  adaptFactoryPackageToImportItems,
  buildFactoryTaxonomyScope,
  buildFactoryTaxonomySnapshotId,
  formatFactoryIssues,
  type FactoryTaxonomyScope,
} from '../utils/factoryContract';
import { QuestionAuthoringMathWarnings } from './QuestionAuthoringMathWarnings';
import type { BookImportHandoff } from '../utils/questionBookHandoff';
import { questionCodePrefix } from '../utils/questionFactoryKit';

const LazyQuestionPageCropper = lazy(() =>
  import('./QuestionPageCropper').then((m) => ({ default: m.QuestionPageCropper })),
);

export interface QuestionImportPanelProps {
  bookHandoff?: BookImportHandoff;
  onCancelBookHandoff?: () => void;
  getCsrfToken: () => Promise<string>;
  collectionId?: string;
  defaultPathId?: string;
  defaultSubjectId?: string;
  defaultSkillId?: string;
  skills?: Array<{ id: string; name: string; code?: string }>;
  taxonomy?: TaxonomyFull;
  collections?: QuestionCollection[];
  onImported: () => void;
}

export function QuestionImportPanel(props: QuestionImportPanelProps) {
  const { user } = useAuth();
  const actorKey = user?.id || user?.email || 'anon';
  const isAdmin = Boolean(user?.roles?.includes('admin'));
  const draftStorageKey = `qbank_import_draft_v1:${actorKey}:${props.defaultPathId || ''}:${props.defaultSubjectId || ''}:${props.collectionId || 'all'}`;
  const selectedSubject = props.taxonomy?.subjects.find((subject) => subject.id === props.defaultSubjectId);
  const selectedPath = props.taxonomy?.paths.find((path) => path.id === props.defaultPathId);
  const defaultPresentation = resolveQuestionPresentationDefaults(selectedSubject, selectedPath);
  const defaultCodePrefix = questionCodePrefix(selectedPath?.code, selectedSubject?.code);
  const { snapshot, skills: taxonomySkills } = useFactoryImportTaxonomy(props.defaultPathId, props.defaultSubjectId);
  return (
    <QuestionImportPanelInner
      key={`${draftStorageKey}:${defaultPresentation.optionLabelStyle}:${defaultPresentation.mathDirection}`}
      draftStorageKey={draftStorageKey}
      isAdmin={isAdmin}
      defaultPresentation={defaultPresentation}
      defaultCodePrefix={defaultCodePrefix}
      taxonomySnapshot={snapshot}
      taxonomySkills={taxonomySkills}
      {...props}
    />
  );
}

function QuestionImportPanelInner({
  draftStorageKey,
  bookHandoff,
  onCancelBookHandoff,
  isAdmin,
  getCsrfToken,
  onImported,
  collectionId,
  defaultPathId = '',
  defaultSubjectId = '',
  defaultSkillId = '',
  skills = [],
  defaultPresentation,
  defaultCodePrefix,
  taxonomy,
  collections = [],
  taxonomySnapshot = '',
  taxonomySkills,
}: QuestionImportPanelProps & {
  draftStorageKey: string;
  isAdmin: boolean;
  defaultPresentation: QuestionPresentationPreset;
  defaultCodePrefix: string;
  taxonomySnapshot?: string;
  taxonomySkills: FactoryTaxonomyScope['skills'];
}) {
  const [pending, setPending] = useState<ImportPendingKind>(null);
  const authoringMatch = useAuthoringRequestMatch();
  const importRevision=useRef(0);
  async function loadScope() {
    if(!defaultPathId||!defaultSubjectId)throw new Error('اختر المسار والمادة أولًا.');
    return buildFactoryTaxonomyScope(await taxonomyAdminClient.bootstrap(),defaultPathId,defaultSubjectId);
  }
  async function loadMatchContext() {
    const [scope,catalog]=await Promise.all([loadScope(),questionBankClient.collections(defaultPathId,defaultSubjectId)]);
    const bank=catalog.items.find(c=>c.id===collectionId && c.pathId===scope.path.id && c.subjectId===scope.subject.id && !c.isArchived);
    return {scope,bank};
  }
  const matchSubmitting=useRef(false);
  const {batchPresentation,setBatchPresentation,pathCodes,effectiveBatchPresentation,hasFixedPathPresentation} =
    useQuestionImportPresentation(defaultPresentation,taxonomy?.paths,defaultPathId);
  const mountedRef = useRef(true);

  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearReportRef = useRef<() => void>(() => {});
  const setUploadStatusRef = useRef<(updater: string | ((prev: string) => string)) => void>(() => {});

  const draft = useQuestionImportDraft({
    draftStorageKey,
    defaultSkillId,
    onResumed: () => clearReportRef.current(),
    onSetUploadStatus: (updater) => setUploadStatusRef.current(updater),
  });

  const bookConflictsWithResume = Boolean(bookHandoff && draft.pendingResumePdf && bookHandoff.sha256 !== draft.pendingResumePdf.sha256);
  const waitingBookHandoff = Boolean(bookHandoff && (draft.savedDraft || bookConflictsWithResume));
  const activeBookHandoff = waitingBookHandoff ? undefined : bookHandoff;

  const batch = useQuestionImportBatch({
    isAdmin,
    collectionId,
    defaultPathId,
    defaultSubjectId,
    batchId: draft.batchId,
    text: draft.text,
    setText: draft.setText,
    pending,
    setPending,
    mountedRef,
    getCsrfToken,
    discardSavedDraft: draft.discardSavedDraft,
    onImported,
    defaultPresentation: effectiveBatchPresentation,
    taxonomySnapshot,
    taxonomySkills,
  });

  const submitFingerprint=useMemo(()=>({text:draft.text,batchId:draft.batchId,batchPresentation:effectiveBatchPresentation,
    allowRepeatedImages:batch.allowRepeatedImages,teacherId:batch.assignedTeacherId,reviewerId:batch.assignedReviewerId,
    defaultPathId,defaultSubjectId,collectionId,taxonomySnapshot}),
    [draft.text,draft.batchId,effectiveBatchPresentation,batch.allowRepeatedImages,batch.assignedTeacherId,batch.assignedReviewerId,defaultPathId,defaultSubjectId,collectionId,taxonomySnapshot]);
  const latestSubmit=useRef({fingerprint:submitFingerprint,revision:0,pending});
  if(latestSubmit.current.fingerprint!==submitFingerprint)latestSubmit.current={fingerprint:submitFingerprint,revision:latestSubmit.current.revision+1,pending};
  else latestSubmit.current.pending=pending;

  async function submitWithMatch(dryRun:boolean) {
    if(matchSubmitting.current)return;
    if(!authoringMatch.active()){const revision=latestSubmit.current.revision;void batch.submit(dryRun,{isCurrent:()=>mountedRef.current&&latestSubmit.current.revision===revision});return;}
    if(pending||(!dryRun&&!batch.canImport))return;
    matchSubmitting.current=true;
    const token=authoringMatch.capture(), draftRevision=latestSubmit.current.revision;
    const current=()=>mountedRef.current&&authoringMatch.isCurrent(token)&&latestSubmit.current.revision===draftRevision;
    try{
      const {scope,bank}=await loadMatchContext();
      if(!current()||latestSubmit.current.pending)return;
      authoringMatch.verifyManifest(draft.text,scope.path.id,scope.subject.id,scope.snapshot??'',bank);
      await batch.submit(dryRun,{snapshot:scope.snapshot??'',isCurrent:current});
    }catch(cause){
      if(current()){batch.clearReport();batch.setError(cause instanceof Error?cause.message:'تعذر مطابقة طلب التأليف.');}
    }finally{matchSubmitting.current=false;}
  }

  const upload = useQuestionImportUpload({
    pending,
    setPending,
    mountedRef,
    sourceArchiveCacheRef: draft.sourceArchiveCacheRef,
    text: draft.text,
    setText: draft.setText,
    docCode: draft.docCode,
    pdfPage: draft.pdfPage,
    printedPage: draft.printedPage,
    startQuestionNum: draft.startQuestionNum,
    setStartQuestionNum: draft.setStartQuestionNum,
    skillId: draft.skillId,
    defaultPathId,
    defaultSubjectId,
    questionCodePrefix: defaultCodePrefix,
    defaultDifficulty: draft.defaultDifficulty,
    defaultCorrectIndex: draft.defaultCorrectIndex,
    batchPresentation: effectiveBatchPresentation,
    batchId: draft.batchId,
    setBatchId: draft.setBatchId,
    expandedEditorIdx: batch.expandedEditorIdx,
    getCsrfToken,
    clearReport: batch.clearReport,
    setError: batch.setError,
  });

  useEffect(() => {
    clearReportRef.current = batch.clearReport;
  }, [batch.clearReport]);

  useEffect(() => {
    setUploadStatusRef.current = upload.setUploadStatus;
  }, [upload.setUploadStatus]);

  function updateBatchPresentation(change: Partial<QuestionPresentationPreset>) {
    setBatchPresentation((prev) => ({ ...prev, ...change }));
    batch.clearReport();
  }

  async function importJsonFile(file: File | null) {
    if (!file) return;
    const matchToken=authoringMatch.capture();
    const fileRevision=++importRevision.current,draftRevision=latestSubmit.current.revision;
    const isCurrent=()=>mountedRef.current&&authoringMatch.isCurrent(matchToken)&&importRevision.current===fileRevision&&latestSubmit.current.revision===draftRevision;
    batch.clearReport();
    if (file.size > IMPORT_DRAFT_MAX_BYTES) {
      batch.setError('حجم ملف JSON يتجاوز الحد الأقصى (5 ميجابايت).');
      return;
    }
    let value: string;
    try {
      value = await file.text();
    } catch {
      if (isCurrent()) batch.setError('تعذر قراءة ملف JSON. اختر ملفًا نصيًا صالحًا بترميز UTF-8.');
      return;
    }
    if (!isCurrent()) return;
    if (!isImportDraftWithinDepth(value)) {
      batch.setError('تداخل حقول JSON عميق جدًا. بسّط البنية وأعد اختيار الملف.');
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      if(authoringMatch.active()){batch.clearReport();batch.setError('أرفق ملف الأسئلة الناتج بصيغة JSON صالحة.');return;}
      draft.setText(value);
      batch.clearReport();
      return;
    }
    const externalPackage = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) &&
      'schemaVersion' in parsed && parsed.schemaVersion === 1 && 'items' in parsed && Array.isArray(parsed.items);
    if (!externalPackage) {
      if(authoringMatch.active()){batch.clearReport();batch.setError('أرفق حزمة الأسئلة الناتجة، وليس طلب التأليف أو قائمة manifest.');return;}
      draft.setText(value);
      batch.clearReport();
      return;
    }
    if (!defaultPathId || !defaultSubjectId) {
      batch.setError('اختر المسار والمادة أولًا قبل استيراد حزمة المصنع.');
      return;
    }
    try {
      const {scope,bank}=authoringMatch.active()?await loadMatchContext():{scope:await loadScope(),bank:undefined};
      if (!isCurrent()) return;
      try{authoringMatch.verifyPackage(parsed,scope,bank);}catch(cause){batch.clearReport();batch.setError(cause instanceof Error?cause.message:'تعذر مطابقة طلب التأليف.');return;}
      const adapted = adaptFactoryPackageToImportItems(parsed, scope, defaultPresentation);
      if (adapted.issues.some((issue) => issue.severity !== 'warning')) {
        batch.setError('حزمة المصنع غير صالحة: ' + formatFactoryIssues(adapted.issues, buildFactoryTaxonomySnapshotId(scope)));
        return;
      }
      draft.setText(JSON.stringify(adapted.items, null, 2));
      batch.clearReport();
      batch.setError(adapted.issues.length > 0 ? 'تحذير: ' + formatFactoryIssues(adapted.issues) : '');
    } catch {
      if (isCurrent()) batch.setError('تعذر التحقق من نطاق التصنيف أو تحويل حزمة المصنع. حدّث الصفحة وتأكد من المسار والمادة والصلاحيات.');
    }
  }

  return (
    <section
      aria-labelledby="question-import-heading"
      className="space-y-4 rounded-3xl border bg-white p-4 shadow-sm sm:p-5"
      dir="rtl"
    >
      {batch.confirmDialog}
      <QuestionImportFileControls
        busy={pending !== null}
        requestState={authoringMatch.state}
        onImportJson={(file) => void importJsonFile(file)}
        onAttachRequest={(file) => { batch.clearReport(); void authoringMatch.load(file,loadMatchContext); }}
        onRemoveRequest={() => { authoringMatch.clear(); batch.clearReport(); }}
      />

      {isAdmin ? <QuestionImportStaffDirectory directory={batch.staffDirectory} busy={pending !== null} /> : null}
      <QuestionImportMediaFactoryBar
        isAdmin={isAdmin}
        eligibleStaff={batch.eligibleStaff}
        assignedTeacherId={batch.assignedTeacherId}
        onAssignedTeacherChange={(id) => { batch.setAssignedTeacherId(id); batch.clearReport(); }}
        assignedReviewerId={batch.assignedReviewerId}
        onAssignedReviewerChange={(id) => { batch.setAssignedReviewerId(id); batch.clearReport(); }}
        docCode={draft.docCode}
        onDocCodeChange={draft.setDocCode}
        pdfPage={draft.pdfPage}
        onPdfPageChange={draft.setPdfPage}
        printedPage={draft.printedPage}
        onPrintedPageChange={draft.setPrintedPage}
        startQuestionNum={draft.startQuestionNum}
        onStartQuestionNumChange={draft.setStartQuestionNum}
        defaultDifficulty={draft.defaultDifficulty}
        onDefaultDifficultyChange={draft.setDefaultDifficulty}
        defaultCorrectIndex={draft.defaultCorrectIndex}
        onDefaultCorrectIndexChange={draft.setDefaultCorrectIndex}
        optionLabelStyle={effectiveBatchPresentation.optionLabelStyle}
        fixedPathPresentation={hasFixedPathPresentation}
        onOptionLabelStyleChange={(optionLabelStyle) => updateBatchPresentation({ optionLabelStyle })}
        mathDirection={effectiveBatchPresentation.mathDirection}
        onMathDirectionChange={(mathDirection) => updateBatchPresentation({ mathDirection })}
        numericStyle={batchPresentation.numericStyle??'context'}
        onNumericStyleChange={(numericStyle)=>updateBatchPresentation({numericStyle})}
        skillId={draft.skillId}
        onSkillIdChange={draft.setSkillId}
        skills={skills}
        pending={pending}
        uploadStatus={upload.uploadStatus}
        onBatchImageUpload={(files) => void upload.handleBatchImageUpload(files)}
      />

      {waitingBookHandoff ? (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-950">
          <p>{bookConflictsWithResume ? 'الكتاب المختار مختلف عن ملف المسودة المستأنفة. لن يُستبدل الأصل.' : 'يوجد مشروع محفوظ. اختر استئنافه أو مسحه قبل فتح الكتاب المحلل.'}</p>
          <button type="button" disabled={pending !== null} onClick={onCancelBookHandoff} className="rounded-lg border bg-white px-3 py-2">إلغاء نقل الكتاب</button>
        </div>
      ) : null}

      <QuestionImportDraftBanners
        savedDraft={draft.savedDraft}
        canDiscardEmptyPdfProject={draft.text.trim() === '[]' && !draft.batchId.trim() && draft.sourceArchiveCacheRef.current.size === 0}
        pendingResumePdf={draft.pendingResumePdf}
        cropper={
          <RouteErrorBoundary
            compact
            title="تعذر تحميل أداة قص صفحات PDF"
            resetKeys={[draftStorageKey]}
          >
            <Suspense
              fallback={
                <div
                  role="status"
                  className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-xs font-bold text-slate-600"
                >
                  جارٍ تحميل أداة قص صفحات PDF…
                </div>
              }
            >
              <LazyQuestionPageCropper
                key={draftStorageKey}
                disabled={pending !== null || waitingBookHandoff}
                bookHandoff={activeBookHandoff}
                onPdfClosed={() => {
                  // Closing the view must not release a source fence, even if
                  // the matching PDF was still loading or the draft has items.
                  if (draft.activePdfMeta) draft.setPendingResumePdf(draft.activePdfMeta);
                  draft.setActivePdfMeta(null);
                  onCancelBookHandoff?.();
                }}
                initialQuestionNumber={draft.startQuestionNum}
                initialPdfPage={draft.pdfPage}
                expectedResumePdfSha256={draft.pendingResumePdf?.sha256 || ''}
                expectedResumePdfName={draft.pendingResumePdf?.name || ''}
                onPdfPageChange={draft.setPdfPage}
                onPdfLoaded={(meta) => {
                  draft.setActivePdfMeta(meta);
                  draft.setPendingResumePdf(null);
                  upload.setUploadStatus(`تم التحقق من ملف PDF (${meta.name}) وجاهز للقص.`);
                }}
                onCropReady={({ file, sourceFile, questionNumber, extraSourceMeta }) =>
                  upload.uploadFilesToBatch([file], questionNumber, extraSourceMeta, sourceFile)
                }
              />
            </Suspense>
          </RouteErrorBoundary>
        }
        pdfPage={draft.pdfPage}
        batchId={draft.batchId}
        text={draft.text}
        previewError={batch.previewError}
        draftPersistenceFailed={draft.draftPersistenceFailed}
        needsFreshLookup={batch.needsFreshLookup}
        lookupNotice={batch.lookupNotice}
        batchError={batch.error}
        allowRepeatedImages={batch.allowRepeatedImages}
        collectionId={collectionId}
        pending={pending}
        canImport={batch.canImport}
        batchStatus={batch.batchDetails?.status}
        onResumeDraft={draft.resumeSavedDraft}
        onDiscardDraft={draft.discardSavedDraft}
        onBatchIdChange={(value) => {
          draft.setBatchId(value);
          batch.clearReport();
        }}
        onTextChange={(value) => {
          draft.setText(value);
          batch.clearReport();
        }}
        onAllowRepeatedChange={(checked) => {
          batch.setAllowRepeatedImages(checked);
          batch.clearReport();
        }}
        onSubmit={(dryRun) => void submitWithMatch(dryRun)}
        onLookupBatch={() => void batch.lookupBatch()}
        onRollbackBatch={() => void batch.rollbackBatch()}
      />

      <QuestionAuthoringMathWarnings warnings={batch.mathWarnings} />
      {batch.parsedItems.length > 0 ? (
        <QuestionImportItemReview
          parsedItems={batch.parsedItems}
          presentationFallback={effectiveBatchPresentation}
          pathCodes={pathCodes}
          defaultPathId={defaultPathId}
          defaultSubjectId={defaultSubjectId}
          pending={pending}
          skills={skills}
          reviewedKeys={batch.reviewedKeys}
          setReviewedKeys={batch.setReviewedKeys}
          expandedEditorIdx={batch.expandedEditorIdx}
          setExpandedEditorIdx={batch.setExpandedEditorIdx}
          bulkDifficulty={batch.bulkDifficulty}
          setBulkDifficulty={batch.setBulkDifficulty}
          applyBulkDifficulty={batch.applyBulkDifficulty}
          bulkMainSkillId={batch.bulkMainSkillId}
          setBulkMainSkillId={batch.setBulkMainSkillId}
          applyBulkMainSkill={batch.applyBulkMainSkill}
          bankCandidates={batch.bankCandidates}
          bankSimilarityChecked={batch.bankSimilarityChecked}
          bankSimilarityLoading={batch.bankSimilarityLoading}
          bankSimilarityError={batch.bankSimilarityError}
          bankSimilarityMeta={batch.bankSimilarityMeta}
          checkBankSimilarity={batch.checkBankSimilarity}
          previewUrls={upload.previewUrls}
          updateItem={batch.updateItem}
          removeItem={batch.removeItem}
        />
      ) : null}

      {batch.bankSimilarityError ? (
        <p role="alert" className="rounded-xl bg-rose-50 p-2.5 text-xs font-bold text-rose-800">
          {batch.bankSimilarityError}
        </p>
      ) : null}

      {batch.batchDetails ? (
        <QuestionImportBatchStatus
          batchDetails={batch.batchDetails}
          workflowStateById={batch.workflowStateById}
          isAdmin={isAdmin}
          busy={pending !== null || batch.needsFreshLookup}
          eligibleStaff={batch.eligibleStaff}
          rowAssignments={batch.rowAssignments}
          setRowAssignments={batch.setRowAssignments}
          assignBusyId={batch.assignBusyId}
          saveRowAssignment={batch.saveRowAssignment}
          workflowNotes={batch.workflowNotes}
          setWorkflowNotes={batch.setWorkflowNotes}
          workflowBusyId={batch.workflowBusyId}
          runQuestionWorkflow={batch.runQuestionWorkflow}
          coverageSummary={batch.coverageSummary}
        />
      ) : null}

      {pending && (
        <p role="status" className="text-sm font-bold text-sky-900">
          {{
            check: 'جارٍ فحص الدفعة…',
            write: 'جارٍ حفظ الدفعة كقيد مراجعة…',
            upload: 'جارٍ رفع وسائط الدفعة…',
            lookup: 'جارٍ قراءة حالة الدفعة…',
            rollback: 'جارٍ تأكيد التراجع عن الدفعة…',
            'row-assignment': 'جارٍ حفظ إسناد السؤال…',
            'row-review': 'جارٍ تحديث مراجعة السؤال…',
          }[pending]}
        </p>
      )}
      {batch.result && <ImportReport result={batch.result} />}
    </section>
  );
}
