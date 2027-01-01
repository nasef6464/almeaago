import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { authClient } from '../../auth/api/auth-client';
import { useImportStaffDirectory } from './useImportStaffDirectory';
import {
  questionBankClient,
  type ImportBatchDetails,
  type ImportResult,
  type QuestionCoverage,
  type QuestionWorkflowStatus,
} from '../api/questionbank-client';
import type { EditableImportItem } from '../utils/questionImportItemReview';
import {
  applyBulkDifficultyToJson,
  applyBulkMainSkillToJson,
  fetchBankSimilarityCandidates,
  inspectImportPreview,
  removeImportItemInJson,
  updateImportItemInJson,
  type BankSimilarityMeta,
} from '../utils/questionImportBatchHelpers';
import type { ImportPendingKind } from './useQuestionImportUpload';
import { confirmAuthoringMathWarnings, inspectImportAuthoringMath } from '../utils/questionAuthoringMathWarnings';
import type { MathAuthoringFieldWarning } from '../../../lib/questionMathAuthoring';
import { useConfirmDialog } from '../../../shared/components/ConfirmDialog';
import {
  applyQuestionPresentationDefaultsToImportItems,
  type QuestionPresentationPreset,
} from '../utils/questionPresentationDefaults';

interface UseQuestionImportBatchOptions {
  isAdmin: boolean;
  collectionId?: string;
  defaultPathId: string;
  defaultSubjectId: string;
  batchId: string;
  text: string;
  setText: (next: string) => void;
  pending: ImportPendingKind;
  setPending: (next: ImportPendingKind) => void;
  mountedRef: MutableRefObject<boolean>;
  getCsrfToken: () => Promise<string>;
  discardSavedDraft: () => void;
  onImported: () => void;
  client?: typeof questionBankClient;
  authApi?: typeof authClient;
  defaultPresentation: QuestionPresentationPreset;
  taxonomySnapshot?: string;
  taxonomySkills: Array<{ id: string; kind: string; parentSkillId?: string }>;
}

export function useQuestionImportBatch({
  isAdmin,
  collectionId,
  defaultPathId,
  defaultSubjectId,
  batchId,
  text,
  setText,
  pending,
  setPending,
  mountedRef,
  getCsrfToken,
  discardSavedDraft,
  onImported,
  client = questionBankClient,
  authApi = authClient,
  defaultPresentation,
  taxonomySnapshot,
  taxonomySkills,
}: UseQuestionImportBatchOptions) {
  const { askConfirm, confirmDialog } = useConfirmDialog();
  const [allowRepeatedImages, setAllowRepeatedImages] = useState(false);
  const [reportRecord, setReportRecord] = useState<{ report: ImportResult; binding: object; snapshot?: string } | null>(null);
  const [mathWarnings, setMathWarnings] = useState<MathAuthoringFieldWarning[]>([]);
  const [detailsRecord, setDetailsRecord] = useState<{ details: ImportBatchDetails; binding: object } | null>(null);
  const [error, setError] = useState('');
  const [reviewedKeys, setReviewedKeys] = useState<Record<string, boolean>>({});
  const [expandedEditorIdx, setExpandedEditorIdx] = useState<number | null>(null);
  const [bulkDifficulty, setBulkDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [bulkMainSkillId, setBulkMainSkillId] = useState('');
  const [bankCandidates, setBankCandidates] = useState<
    Array<{ questionId: string; questionCode: string; dhash?: string }>
  >([]);
  const [bankSimilarityChecked, setBankSimilarityChecked] = useState(false);
  const [bankSimilarityLoading, setBankSimilarityLoading] = useState(false);
  const bankSimilarityController = useRef<AbortController | null>(null);
  const [bankSimilarityError, setBankSimilarityError] = useState('');
  const [bankSimilarityMeta, setBankSimilarityMeta] = useState<BankSimilarityMeta | null>(null);
  const [coverageSummary, setCoverageSummary] = useState<QuestionCoverage | null>(null);
  const [workflowNotes, setWorkflowNotes] = useState<Record<string, string>>({});
  const [workflowStateById, setWorkflowStateById] = useState<
    Record<string, { currentVersion: number; workflowStatus: QuestionWorkflowStatus }>
  >({});
  const [workflowBusyId, setWorkflowBusyId] = useState('');
  const [assignedTeacherId, setAssignedTeacherId] = useState('');
  const [assignedReviewerId, setAssignedReviewerId] = useState('');
  const [rowAssignments, setRowAssignments] = useState<
    Record<string, { teacherId: string; reviewerId: string }>
  >({});
  const [assignBusyId, setAssignBusyId] = useState('');
  const [lookupRequiredFor, setLookupRequiredForState] = useState<object|null>(null);
  const lookupRequiredRef=useRef<object|null>(null);
  function setLookupRequiredFor(next:object|null) {
    lookupRequiredRef.current=next;
    setLookupRequiredForState(next);
  }
  const [lookupNotice, setLookupNotice] = useState('');

  // Mirror the server's canonical batch identifier. A newly selected batch,
  // even if returning to a previously selected ID, needs its own lookup.
  const targetBatchId = batchId.trim().toUpperCase();
  const batchBinding = useMemo(() => ({ id: targetBatchId }), [targetBatchId]);
  const latestBatchBinding = useRef(batchBinding);
  latestBatchBinding.current = batchBinding;
  const batchDetails = detailsRecord?.binding === batchBinding ? detailsRecord.details : null;
  const needsFreshLookup=lookupRequiredFor===batchBinding;

  // Bind the visible report to the exact draft settings checked. No string
  // hashing, extra network requests, or stale PASS reused after an edit.
  const reportBinding = useMemo(() => ({
    batchBinding, text, defaultPresentation, allowRepeatedImages, assignedTeacherId,
    assignedReviewerId, collectionId, defaultPathId, defaultSubjectId, taxonomySnapshot,
  }), [
    batchBinding, text, defaultPresentation, allowRepeatedImages, assignedTeacherId,
    assignedReviewerId, collectionId, defaultPathId, defaultSubjectId, taxonomySnapshot,
  ]);
  const latestReportBinding = useRef(reportBinding);
  latestReportBinding.current = reportBinding;
  const result = reportRecord?.binding === reportBinding ? reportRecord.report : null;
  const canImport = result?.status === 'PASS' && result.mode === 'DRY_RUN';

  const currentBatch = () => mountedRef.current && latestBatchBinding.current === batchBinding;
  // A single operation owns this batch's mutable UI until its response is
  // reconciled. The ref closes the interval before React renders pending.
  const activeOperation = useRef<NonNullable<ImportPendingKind> | null>(null);
  function beginOperation(kind: NonNullable<ImportPendingKind>) {
    if (pending || activeOperation.current || !currentBatch() || (lookupRequiredRef.current===batchBinding && kind!=='lookup')) return false;
    activeOperation.current = kind;
    setPending(kind);
    return true;
  }
  function endOperation() {
    activeOperation.current = null;
    if (mountedRef.current) setPending(null);
  }
  function acceptBatchDetails(details: ImportBatchDetails) {
    if (!currentBatch()) return false;
    if (details?.batchId !== targetBatchId) {
      setDetailsRecord(null);
      throw new Error('حالة الدفعة المستلمة لا تطابق الدفعة الحالية.');
    }
    setDetailsRecord({ details, binding: batchBinding });
    return true;
  }

  useEffect(() => {
    setDetailsRecord(null);
    setWorkflowStateById({});
    setWorkflowNotes({});
    setRowAssignments({});
    setCoverageSummary(null);
    setLookupRequiredFor(null);
    setLookupNotice('');
  }, [batchBinding]);
  const clearReport = () => {
    setReportRecord(null);
    setMathWarnings([]);
    setError('');
  };

  const selectedStaffIds = useMemo(() => [
    assignedTeacherId, assignedReviewerId,
    ...Object.values(rowAssignments).flatMap(row=>[row.teacherId,row.reviewerId]),
    ...(batchDetails?.questions || []).flatMap(row=>[row.AssignedTeacherID || '',row.AssignedReviewerID || '']),
  ].filter(Boolean), [assignedTeacherId,assignedReviewerId,rowAssignments,batchDetails]);
  const staffDirectory = useImportStaffDirectory(isAdmin, authApi, selectedStaffIds);
  const eligibleStaff = staffDirectory.options;

  const preview = useMemo(() => inspectImportPreview(text), [text]);
  const parsedItems = preview.items;

  async function requireCsrf(): Promise<string> {
    return getCsrfToken().catch(() => {
      throw new Error('تعذر تأكيد جلسة الدخول. حدّث الصفحة ثم أعد المحاولة.');
    });
  }

  async function refreshCoverageSummary() {
    if (!defaultPathId || !defaultSubjectId) return;
    try {
      const cov = await client.coverage({ pathId: defaultPathId, subjectId: defaultSubjectId });
      if (currentBatch()) setCoverageSummary(cov);
    } catch {
      // non-blocking
    }
  }

  useLayoutEffect(() => () => {
    bankSimilarityController.current?.abort();
    bankSimilarityController.current = null;
  }, [defaultPathId, defaultSubjectId, isAdmin]);

  async function checkBankSimilarity() {
    if (!isAdmin || !defaultPathId || !defaultSubjectId || pending || activeOperation.current ||
      bankSimilarityController.current) return;
    const ctrl = new AbortController();
    bankSimilarityController.current = ctrl;
    const current = () => mountedRef.current && bankSimilarityController.current === ctrl && !ctrl.signal.aborted;
    setBankSimilarityLoading(true);
    setBankSimilarityError('');
    setBankSimilarityChecked(false);
    setBankCandidates([]);
    setBankSimilarityMeta(null);
    try {
      const { items, meta } = await fetchBankSimilarityCandidates(client, defaultPathId, defaultSubjectId, ctrl.signal);
      if (current()) {
        setBankCandidates(items);
        setBankSimilarityMeta(meta);
        setBankSimilarityChecked(true);
      }
    } catch {
      if (current()) setBankSimilarityError('تعذر فحص التشابه مع بنك المادة. أعد المحاولة.');
    } finally {
      if (bankSimilarityController.current === ctrl) {
        bankSimilarityController.current = null;
        if (mountedRef.current) setBankSimilarityLoading(false);
      }
    }
  }

  async function runQuestionWorkflow(questionId: string, nextStatus: QuestionWorkflowStatus) {
    if (batchDetails?.status !== 'imported' || !batchDetails.questions?.some((q) => q.ID === questionId) || !beginOperation('row-review')) return;
    setError('');
    setWorkflowBusyId(questionId);
    try {
      const csrf = await requireCsrf();
      if (!currentBatch()) return;
      const ver =
        workflowStateById[questionId]?.currentVersion ??
        (await client.get(questionId)).question.currentVersion;
      const notes = (workflowNotes[questionId] || '').trim();
      if (nextStatus === 'rejected' && !notes) {
        throw new Error('أدخل سبب الإرجاع للتعديل قبل إرجاع السؤال.');
      }
      if (!currentBatch()) return;
      const updated = await client.workflow(questionId, ver, nextStatus, notes, csrf, currentBatch);
      if (!currentBatch()) return;
      if (updated?.question?.id!==questionId || updated.question.currentVersion!==ver || updated.question.workflowStatus!==nextStatus) {
        setLookupRequiredFor(batchBinding);
        throw new Error('تعذر تأكيد حالة المراجعة. افحص حالة الدفعة قبل إعادة المحاولة.');
      }
      setWorkflowStateById((prev) => ({
        ...prev,
        [questionId]: {
          currentVersion: updated.question.currentVersion,
          workflowStatus: updated.question.workflowStatus,
        },
      }));
      if (targetBatchId) {
        const bRes = await client.getImportBatch(targetBatchId).catch(() => null);
        if (bRes && currentBatch()) acceptBatchDetails(bRes.batch);
      }
      await refreshCoverageSummary();
      if (currentBatch()) onImported();
    } catch (failure) {
      if (currentBatch()) {
        setError(failure instanceof Error ? failure.message : 'تعذر تحديث حالة المراجعة.');
      }
    } finally {
      if (mountedRef.current) setWorkflowBusyId('');
      endOperation();
    }
  }

  function runJsonEdit(transform: () => string | null, fallbackError: string) {
    if (pending || activeOperation.current) return;
    try {
      const next = transform();
      if (next !== null) {
        setText(next);
        clearReport();
      }
    } catch {
      setError(fallbackError);
    }
  }

  const applyBulkDifficulty = () =>
    runJsonEdit(
      () => applyBulkDifficultyToJson(text, bulkDifficulty),
      'تعذر تطبيق التعديل الجماعي لأن صيغة JSON غير صالحة.',
    );

  const applyBulkMainSkill = () => {
    if (pending || activeOperation.current || !bulkMainSkillId) return;
    try {
      const next = applyBulkMainSkillToJson(text, bulkMainSkillId, taxonomySkills);
      if (next !== null) { setText(next); clearReport(); }
    } catch (failure) {
      setError(failure instanceof SyntaxError ? 'تعذر تطبيق المهارة الرئيسية جماعيًا لأن صيغة JSON غير صالحة.' : failure instanceof Error ? failure.message : 'تعذر تطبيق المهارة الرئيسية.');
    }
  };

  const updateItem = (index: number, updater: (item: EditableImportItem) => EditableImportItem) =>
    runJsonEdit(
      () => updateImportItemInJson(text, index, updater),
      'تعذر تحديث العنصر لأن صيغة JSON غير صالحة.',
    );

  const removeItem = (index: number) =>
    runJsonEdit(
      () => removeImportItemInJson(text, index),
      'تعذر إزالة العنصر لأن صيغة JSON غير صالحة.',
    );

  async function lookupBatch() {
    if (!targetBatchId || !beginOperation('lookup')) return;
    setError('');
    setLookupNotice('');
    if (!needsFreshLookup) setDetailsRecord(null);
    try {
      const response = await client.getImportBatch(targetBatchId);
      if (!acceptBatchDetails(response.batch)) return;
      // Explicit lookup is the new authoritative baseline, even for the same ID.
      // Old overlays or unsaved assignment choices cannot overwrite it.
      setWorkflowStateById({});
      setRowAssignments({});
      setLookupRequiredFor(null);
      if(needsFreshLookup || Object.keys(rowAssignments).length>0) {
        setLookupNotice('تم تحديث بيانات الدفعة من الخادم. أعد اختيار الإسناد أو المراجعة المطلوبة بعد الاطلاع على البيانات الحالية.');
      }
    } catch (failure) {
      if (currentBatch()) {
        if (!needsFreshLookup) setDetailsRecord(null);
        setError(failure instanceof Error ? failure.message : 'تعذر جلب حالة الدفعة.');
      }
    } finally {
      endOperation();
    }
  }

  async function rollbackBatch() {
    if (!targetBatchId || batchDetails?.status !== 'imported' || !beginOperation('rollback')) return;
    setError('');
    try {
      const csrf = await requireCsrf();
      if (!currentBatch()) return;
      const res = await client.rollbackImportBatch(targetBatchId, csrf);
      if (!currentBatch()) return;
      if (res.batch?.status !== 'rolled_back') throw new Error('تعذر تأكيد التراجع. افحص حالة الدفعة قبل إعادة المحاولة.');
      if (!acceptBatchDetails(res.batch)) return;
      setReportRecord(null);
      onImported();
    } catch (failure) {
      if (currentBatch()) {
        setDetailsRecord(null);
        setError(failure instanceof Error ? failure.message : 'تعذر تأكيد التراجع. افحص حالة الدفعة قبل إعادة المحاولة.');
      }
    } finally {
      endOperation();
    }
  }

  async function saveRowAssignment(questionId: string) {
    if (batchDetails?.status !== 'imported') return;
    const existing = batchDetails.questions?.find((q) => q.ID === questionId);
    const draft = rowAssignments[questionId];
    if (!existing || !draft || (draft.teacherId === (existing.AssignedTeacherID || '') &&
      draft.reviewerId === (existing.AssignedReviewerID || '')) || !beginOperation('row-assignment')) return;
    setError('');
    setAssignBusyId(questionId);
    try {
      const csrf = await requireCsrf();
      if (!currentBatch()) return;
      const updated = await client.assignQuestion(
        questionId,
        { assignedTeacherId: draft.teacherId, assignedReviewerId: draft.reviewerId },
        csrf,
      );
      if (!currentBatch()) return;
      if (updated?.question?.id!==questionId || updated.question.assignedTeacherId!==draft.teacherId || updated.question.assignedReviewerId!==draft.reviewerId) {
        setLookupRequiredFor(batchBinding);
        throw new Error('تعذر تأكيد الإسناد. افحص حالة الدفعة قبل إعادة المحاولة.');
      }
      // Keep the confirmed row as the canonical baseline. A subsequent edit
      // starts from these actual saved fields, not the batch-wide defaults.
      setDetailsRecord((prev) => prev?.binding === batchBinding ? {
        ...prev,
        details: {
          ...prev.details,
          questions: prev.details.questions?.map((q) => q.ID === questionId ? {
            ...q,
            AssignedTeacherID: updated.question.assignedTeacherId || '',
            AssignedReviewerID: updated.question.assignedReviewerId || '',
          } : q),
        },
      } : prev);
      setRowAssignments((prev) => {
        const next = { ...prev };
        delete next[questionId];
        return next;
      });
      onImported();
    } catch (failure) {
      if (currentBatch()) {
        setError(failure instanceof Error ? failure.message : 'تعذر حفظ الإسناد الأكاديمي.');
      }
    } finally {
      if (mountedRef.current) setAssignBusyId('');
      endOperation();
    }
  }

  async function submit(dryRun: boolean, verified?: {snapshot?:string;isCurrent:()=>boolean}) {
    if (verified && !verified.isCurrent()) return;
    if (pending || activeOperation.current || (!dryRun && !canImport)) return;
    const submittedSnapshot = verified?.snapshot ?? (taxonomySnapshot || undefined);
    if (!dryRun && reportRecord?.snapshot !== submittedSnapshot) {
      clearReport();
      return setError('تغيّر تصنيف الدفعة. أعد الفحص قبل الاستيراد.');
    }
    if (!targetBatchId) { clearReport(); return setError('أدخل معرف دفعة الاستيراد (مثال: NAFES-MATH3M-NUM1-001).'); }
    let items: unknown[];
    try {
      if (preview.error || parsedItems.length < 1) throw new Error();
      items = applyQuestionPresentationDefaultsToImportItems(parsedItems, defaultPresentation);
    } catch {
      clearReport();
      return setError(preview.error || 'أدخل قائمة بصيغة JSON تحتوي على سؤال واحد إلى 100 سؤال.');
    }
    if (!beginOperation(dryRun ? 'check' : 'write')) return;
    try {
      const current = () => currentBatch() && latestReportBinding.current === reportBinding && (!verified || verified.isCurrent());
      const warnings = await inspectImportAuthoringMath(items.map(item => item !== null && typeof item === 'object' && 'version' in item ? item.version : {}), current);
      if (!warnings || !current()) return;
      setMathWarnings(warnings);
      if (!dryRun && !(await confirmAuthoringMathWarnings(warnings, (message) =>
        askConfirm({ title: 'تنبيه قبل الحفظ', description: message, confirmLabel: 'متابعة الحفظ', variant: 'primary' })))) return;
      if (!current()) return;
      clearReport();
      setMathWarnings(warnings);
      const csrf=await requireCsrf();
      if (!current()) return;
      const report = await client.importBatch(targetBatchId, dryRun, items, csrf, {
        allowRepeatedImages: allowRepeatedImages || undefined,
        collectionIds: collectionId ? [collectionId] : undefined,
        assignedTeacherId: assignedTeacherId || undefined,
        assignedReviewerId: assignedReviewerId || undefined,
        taxonomySnapshot: submittedSnapshot,
      });
      if (!current()) return;
      if (report?.batchId !== targetBatchId || report.mode !== (dryRun ? 'DRY_RUN' : 'WRITE')) {
        throw new Error(dryRun ? 'تقرير الفحص لا يطابق الدفعة الحالية.' : 'تعذر تأكيد حفظ الدفعة الحالية. افحص حالتها قبل إعادة المحاولة.');
      }
      setReportRecord({ report, binding: reportBinding, snapshot: submittedSnapshot });
      if (!dryRun && report.status === 'IMPORTED') {
        discardSavedDraft();
        const bRes = await client.getImportBatch(targetBatchId).catch(() => null);
        if (bRes && current()) acceptBatchDetails(bRes.batch);
        if (!current()) return;
        await refreshCoverageSummary();
        if (current()) onImported();
      }
    } catch (failure) {
      if (currentBatch() && latestReportBinding.current === reportBinding) {
        setError(failure instanceof Error ? failure.message : 'تعذر تنفيذ الطلب.');
      }
    } finally {
      endOperation();
    }
  }

  return {
    allowRepeatedImages, setAllowRepeatedImages, result, batchDetails, mathWarnings, error, setError, needsFreshLookup, lookupNotice,
    reviewedKeys, setReviewedKeys, expandedEditorIdx, setExpandedEditorIdx,
    bulkDifficulty, setBulkDifficulty, bulkMainSkillId, setBulkMainSkillId,
    bankCandidates, bankSimilarityChecked, bankSimilarityLoading, bankSimilarityError, bankSimilarityMeta,
    coverageSummary, workflowNotes, setWorkflowNotes, workflowStateById, workflowBusyId,
    eligibleStaff, staffDirectory, assignedTeacherId, setAssignedTeacherId, assignedReviewerId, setAssignedReviewerId,
    rowAssignments, setRowAssignments, assignBusyId, parsedItems, previewError: preview.error, canImport, clearReport,
    checkBankSimilarity, runQuestionWorkflow, applyBulkDifficulty, applyBulkMainSkill,
    updateItem, removeItem, lookupBatch, rollbackBatch, saveRowAssignment, submit,
    confirmDialog,
  };
}
