import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { RouteErrorBoundary } from '../../../shared/components/RouteErrorBoundary';
import { useAuth } from '../../auth/state/AuthProvider';
import type { TaxonomyFull } from '../../content/api/content-types';
import { taxonomyAdminClient } from '../../taxonomy/api/taxonomy-admin-client';
import type { QuestionCollection } from '../api/questionbank-client';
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
} from '../utils/factoryContract';
import {
  buildQuestionFactoryKit,
  downloadQuestionFactoryKit,
  questionCodePrefix,
} from '../utils/questionFactoryKit';

const LazyQuestionPageCropper = lazy(() =>
  import('./QuestionPageCropper').then((m) => ({ default: m.QuestionPageCropper })),
);

export interface QuestionImportPanelProps {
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
  return (
    <QuestionImportPanelInner
      key={`${draftStorageKey}:${defaultPresentation.optionLabelStyle}:${defaultPresentation.mathDirection}`}
      draftStorageKey={draftStorageKey}
      isAdmin={isAdmin}
      defaultPresentation={defaultPresentation}
      defaultCodePrefix={defaultCodePrefix}
      {...props}
    />
  );
}

function QuestionImportPanelInner({
  draftStorageKey,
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
}: QuestionImportPanelProps & {
  draftStorageKey: string;
  isAdmin: boolean;
  defaultPresentation: QuestionPresentationPreset;
  defaultCodePrefix: string;
}) {
  const [pending, setPending] = useState<ImportPendingKind>(null);
  const [kitDownloading, setKitDownloading] = useState(false);
  const [batchPresentation, setBatchPresentation] = useState<QuestionPresentationPreset>(() => ({
    ...defaultPresentation,
  }));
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
    defaultPresentation: batchPresentation,
  });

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
    if (file.size > 5 * 1024 * 1024) {
      batch.setError('حجم ملف JSON يتجاوز الحد الأقصى (5 ميجابايت).');
      return;
    }
    let value: string;
    try {
      value = await file.text();
    } catch {
      if (mountedRef.current) batch.setError('تعذر قراءة ملف JSON. اختر ملفًا نصيًا صالحًا بترميز UTF-8.');
      return;
    }
    if (!mountedRef.current) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      draft.setText(value);
      batch.clearReport();
      return;
    }
    const externalPackage = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) &&
      'schemaVersion' in parsed && parsed.schemaVersion === 1 && 'items' in parsed && Array.isArray(parsed.items);
    if (!externalPackage) {
      draft.setText(value);
      batch.clearReport();
      return;
    }
    if (!defaultPathId || !defaultSubjectId) {
      batch.setError('اختر المسار والمادة أولًا قبل استيراد حزمة المصنع.');
      return;
    }
    try {
      const bootstrap = await taxonomyAdminClient.bootstrap();
      if (!mountedRef.current) return;
      const scope = buildFactoryTaxonomyScope(bootstrap, defaultPathId, defaultSubjectId);
      const adapted = adaptFactoryPackageToImportItems(parsed, scope, defaultPresentation);
      if (adapted.issues.length > 0) {
        batch.setError('حزمة المصنع غير صالحة: ' + formatFactoryIssues(adapted.issues));
        return;
      }
      draft.setText(JSON.stringify(adapted.items, null, 2));
      batch.clearReport();
      batch.setError('');
    } catch {
      if (mountedRef.current) batch.setError('تعذر التحقق من نطاق التصنيف أو تحويل حزمة المصنع. حدّث الصفحة وتأكد من المسار والمادة والصلاحيات.');
    }
  }

  async function downloadAuthoringKit() {
    if (kitDownloading) return;
    if (!taxonomy?.paths.some((item) => item.id === defaultPathId) ||
        !taxonomy?.subjects.some((item) => item.id === defaultSubjectId)) {
      batch.setError('اختر المسار والمادة أولًا ثم أعد تنزيل حزمة التأليف.');
      return;
    }
    setKitDownloading(true);
    try {
      const bootstrap = await taxonomyAdminClient.bootstrap();
      const scope = buildFactoryTaxonomyScope(bootstrap, defaultPathId, defaultSubjectId);
      downloadQuestionFactoryKit(buildQuestionFactoryKit({
        scope,
        taxonomySnapshot: buildFactoryTaxonomySnapshotId(scope),
        collections,
        presentationDefault: defaultPresentation,
      }));
      batch.setError('');
    } catch {
      batch.setError('تعذر التحقق من نطاق التصنيف المصرح أو تجهيز حزمة التأليف. حدّث الصفحة وتأكد من المسار والمادة والصلاحيات.');
    } finally {
      if (mountedRef.current) setKitDownloading(false);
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
            <input type="file" accept=".json,application/json" className="sr-only" disabled={pending !== null}
              onChange={(event) => { void importJsonFile(event.target.files?.[0] ?? null); event.currentTarget.value = ''; }} />
            استيراد ملف JSON
          </label>
          <button type="button" disabled={pending !== null || kitDownloading || !defaultPathId || !defaultSubjectId}
            onClick={() => { void downloadAuthoringKit(); }}
            className="min-h-10 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-black text-sky-900 hover:bg-sky-100 disabled:opacity-40">
            {kitDownloading ? 'جارٍ تجهيز الحزمة…' : 'تنزيل حزمة التأليف (JSON)'}
          </button>
          <span className="text-[11px] font-bold text-slate-500">
            الحزمة تحتوي التصنيف الحقيقي وقالب JSON للاستخدام مع الذكاء الاصطناعي الخارجي.
          </span>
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
        optionLabelStyle={batchPresentation.optionLabelStyle}
        onOptionLabelStyleChange={(optionLabelStyle) => updateBatchPresentation({ optionLabelStyle })}
        mathDirection={batchPresentation.mathDirection}
        onMathDirectionChange={(mathDirection) => updateBatchPresentation({ mathDirection })}
        skillId={draft.skillId}
        onSkillIdChange={draft.setSkillId}
        skills={skills}
        pending={pending}
        uploadStatus={upload.uploadStatus}
        onBatchImageUpload={(files) => void upload.handleBatchImageUpload(files)}
      />

      <QuestionImportDraftBanners
        savedDraft={draft.savedDraft}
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
                disabled={pending !== null}
                initialQuestionNumber={draft.startQuestionNum}
                initialPdfPage={draft.pdfPage}
                expectedResumePdfSha256={draft.pendingResumePdf?.sha256 || ''}
                expectedResumePdfName={draft.pendingResumePdf?.name || ''}
                onPdfPageChange={draft.setPdfPage}
                onPdfLoaded={(meta) => {
                  draft.setActivePdfMeta(meta);
                  draft.setPendingResumePdf(null);
                  upload.setUploadStatus(`تم التحقق من ملف PDF (${meta.name}) وجاهز للقص من صفحة ${draft.pdfPage}.`);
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
        onSubmit={(dryRun) => void batch.submit(dryRun)}
        onLookupBatch={() => void batch.lookupBatch()}
        onRollbackBatch={() => void batch.rollbackBatch()}
      />

      {batch.parsedItems.length > 0 ? (
        <QuestionImportItemReview
          parsedItems={batch.parsedItems}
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
