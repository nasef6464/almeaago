import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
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
import { QuestionImportBatchStatus } from './QuestionImportBatchStatus';
import { QuestionImportDraftBanners } from './QuestionImportDraftBanners';
import { QuestionImportItemReview } from './QuestionImportItemReview';
import { QuestionImportMediaFactoryBar } from './QuestionImportMediaFactoryBar';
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

  useEffect(() => {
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

  const submitFingerprint=JSON.stringify([draft.text,draft.batchId,batchPresentation,batch.allowRepeatedImages,batch.assignedTeacherId,batch.assignedReviewerId,defaultPathId,defaultSubjectId,collectionId]);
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
    if (file.size > 5 * 1024 * 1024) {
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
      if (adapted.issues.length > 0) {
        batch.setError('حزمة المصنع غير صالحة: ' + formatFactoryIssues(adapted.issues, buildFactoryTaxonomySnapshotId(scope)));
        return;
      }
      draft.setText(JSON.stringify(adapted.items, null, 2));
      batch.clearReport();
      batch.setError('');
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
      <header>
        <h2 id="question-import-heading" className="flex items-center gap-2 font-black">
          <ShieldCheck size={18} className="text-sky-700" aria-hidden="true" /> استيراد الأسئلة
        </h2>
        <p className="mt-2 text-sm leading-7 text-gray-600">
          افحص دفعة من 100 سؤال كحد أقصى، ثم احفظها كقيد مراجعة (pending_review).
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-900 hover:bg-indigo-100">
            <input type="file" accept=".json,application/json" className="sr-only" disabled={pending !== null||authoringMatch.state.kind==='loading'}
              onChange={(event) => { void importJsonFile(event.target.files?.[0] ?? null); event.currentTarget.value = ''; }} />
            استيراد ملف JSON
          </label>
          <span className="text-[11px] font-bold text-slate-500">
            استورد حزمة التصدير الخارجية أو manifest JSON بعد التحقق منها. رمز المستند الجديد يحدد المصدر فقط (مثل BOOK01)، دون بادئة المسار والمادة؛ لا تغيّر رموز المصادر السابقة.
          </span>
        </div>
        <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-2 text-xs">
          <label className="font-bold">إرفاق طلب التأليف (اختياري)
            <input type="file" accept=".json,application/json" className="block w-full" disabled={pending!==null||authoringMatch.state.kind==='loading'} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f){batch.clearReport();void authoringMatch.load(f,loadMatchContext);}}}/>
          </label>
          <p>أرفق الطلب الأصلي للتحقق من العدد والمهارات ومعرفات المصادر والبنك المحدد قبل الفحص، ثم استورد ملف الأسئلة الناتج. بدون الطلب يبقى الاستيراد المعتاد.</p>
          {authoringMatch.state.kind==='ready'?<p role="status">طلب مرفق: {authoringMatch.state.expected.count} سؤال. ستُعاد المطابقة قبل الفحص والحفظ.</p>:null}
          {authoringMatch.state.kind==='loading'?<p role="status">جارٍ التحقق من الطلب…</p>:null}
          {authoringMatch.state.kind==='invalid'?<p role="alert">{authoringMatch.state.message}</p>:null}
          {authoringMatch.state.kind!=='none'?<button type="button" disabled={pending!==null} onClick={()=>{authoringMatch.clear();batch.clearReport();}} className="mt-1 rounded border bg-white px-2 py-1">إزالة الطلب والعودة للاستيراد المعتاد</button>:null}
        </div>
      </header>

      <QuestionImportMediaFactoryBar
        isAdmin={isAdmin}
        eligibleStaff={batch.eligibleStaff}
        assignedTeacherId={batch.assignedTeacherId}
        onAssignedTeacherChange={batch.setAssignedTeacherId}
        assignedReviewerId={batch.assignedReviewerId}
        onAssignedReviewerChange={batch.setAssignedReviewerId}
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
          <button type="button" onClick={onCancelBookHandoff} className="rounded-lg border bg-white px-3 py-2">إلغاء نقل الكتاب</button>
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
          {pending === 'check' ? 'جارٍ فحص الدفعة…' : 'جارٍ حفظ الدفعة كقيد مراجعة…'}
        </p>
      )}
      {batch.error && (
        <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-800">
          {batch.error}
        </p>
      )}
      {batch.result && <ImportReport result={batch.result} />}
    </section>
  );
}
