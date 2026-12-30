import { useEffect, useMemo, useState, type MutableRefObject } from 'react';
import { authClient } from '../../auth/api/auth-client';
import {
  questionBankClient,
  type ImportBatchDetails,
  type ImportResult,
  type QuestionCoverage,
  type QuestionWorkflowStatus,
} from '../api/questionbank-client';
import type { EditableImportItem } from '../components/QuestionImportItemReview';
import {
  applyBulkDifficultyToJson,
  applyBulkMainSkillToJson,
  fetchBankSimilarityCandidates,
  parseImportItems,
  removeImportItemInJson,
  updateImportItemInJson,
  type BankSimilarityMeta,
} from '../utils/questionImportBatchHelpers';
import type { ImportPendingKind } from './useQuestionImportUpload';
import { confirmAuthoringMathWarnings, inspectImportAuthoringMath } from '../utils/questionAuthoringMathWarnings';
import type { MathAuthoringFieldWarning } from '../../../lib/questionMathAuthoring';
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
  const [allowRepeatedImages, setAllowRepeatedImages] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [mathWarnings, setMathWarnings] = useState<MathAuthoringFieldWarning[]>([]);
  const [batchDetails, setBatchDetails] = useState<ImportBatchDetails | null>(null);
  const [error, setError] = useState('');
  const [reviewedKeys, setReviewedKeys] = useState<Record<string, boolean>>({});
  const [expandedEditorIdx, setExpandedEditorIdx] = useState<number | null>(null);
  const [bulkDifficulty, setBulkDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [bulkMainSkillId, setBulkMainSkillId] = useState('');
  const [bankCandidates, setBankCandidates] = useState<
    Array<{ questionId: string; questionCode: string; dhash?: string }>
  >([]);
  const [bankSimilarityChecked, setBankSimilarityChecked] = useState(false);
  const [bankSimilarityError, setBankSimilarityError] = useState('');
  const [bankSimilarityMeta, setBankSimilarityMeta] = useState<BankSimilarityMeta | null>(null);
  const [coverageSummary, setCoverageSummary] = useState<QuestionCoverage | null>(null);
  const [workflowNotes, setWorkflowNotes] = useState<Record<string, string>>({});
  const [workflowStateById, setWorkflowStateById] = useState<
    Record<string, { currentVersion: number; workflowStatus: QuestionWorkflowStatus }>
  >({});
  const [workflowBusyId, setWorkflowBusyId] = useState('');
  const [eligibleStaff, setEligibleStaff] = useState<
    Array<{ id: string; name: string; email: string }>
  >([]);
  const [assignedTeacherId, setAssignedTeacherId] = useState('');
  const [assignedReviewerId, setAssignedReviewerId] = useState('');
  const [rowAssignments, setRowAssignments] = useState<
    Record<string, { teacherId: string; reviewerId: string }>
  >({});
  const [assignBusyId, setAssignBusyId] = useState('');

  const canImport = result?.status === 'PASS' && result.mode === 'DRY_RUN';
  const clearReport = () => {
    setResult(null);
    setMathWarnings([]);
    setError('');
  };

  useEffect(() => {
    if (!isAdmin) return;
    const ctrl = new AbortController();
    authApi
      .adminListUsers({ role: 'teacher', limit: 100, isActive: true }, ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted && mountedRef.current) {
          setEligibleStaff((res.users || []).map((u) => ({ id: u.id, name: u.name, email: u.email })));
        }
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [isAdmin, authApi, mountedRef]);

  const parsedItems = useMemo<EditableImportItem[]>(() => parseImportItems(text), [text]);

  async function requireCsrf(): Promise<string> {
    return getCsrfToken().catch(() => {
      throw new Error('تعذر تأكيد جلسة الدخول. حدّث الصفحة ثم أعد المحاولة.');
    });
  }

  async function refreshCoverageSummary() {
    if (!defaultPathId || !defaultSubjectId) return;
    try {
      const cov = await client.coverage({ pathId: defaultPathId, subjectId: defaultSubjectId });
      if (mountedRef.current) setCoverageSummary(cov);
    } catch {
      // non-blocking
    }
  }

  async function checkBankSimilarity() {
    if (!defaultPathId || !defaultSubjectId) return;
    setBankSimilarityError('');
    try {
      const { items, meta } = await fetchBankSimilarityCandidates(
        client,
        defaultPathId,
        defaultSubjectId,
      );
      if (mountedRef.current) {
        setBankCandidates(items);
        setBankSimilarityMeta(meta);
        setBankSimilarityChecked(true);
      }
    } catch {
      if (mountedRef.current) {
        setBankSimilarityChecked(false);
        setBankSimilarityError('تعذر فحص التشابه مع بنك المادة. أعد المحاولة.');
      }
    }
  }

  async function runQuestionWorkflow(questionId: string, nextStatus: QuestionWorkflowStatus) {
    if (workflowBusyId) return;
    setError('');
    setWorkflowBusyId(questionId);
    try {
      const csrf = await requireCsrf();
      const ver =
        workflowStateById[questionId]?.currentVersion ??
        (await client.get(questionId)).question.currentVersion;
      const notes = (workflowNotes[questionId] || '').trim();
      if (nextStatus === 'rejected' && !notes) {
        throw new Error('أدخل سبب الإرجاع للتعديل قبل إرجاع السؤال.');
      }
      const updated = await client.workflow(questionId, ver, nextStatus, notes, csrf, () => mountedRef.current);
      if (!mountedRef.current) return;
      setWorkflowStateById((prev) => ({
        ...prev,
        [questionId]: {
          currentVersion: updated.question.currentVersion,
          workflowStatus: updated.question.workflowStatus,
        },
      }));
      if (batchId.trim()) {
        const bRes = await client.getImportBatch(batchId.trim()).catch(() => null);
        if (bRes && mountedRef.current) setBatchDetails(bRes.batch);
      }
      await refreshCoverageSummary();
      onImported();
    } catch (failure) {
      if (mountedRef.current) {
        setError(failure instanceof Error ? failure.message : 'تعذر تحديث حالة المراجعة.');
      }
    } finally {
      if (mountedRef.current) setWorkflowBusyId('');
    }
  }

  function runJsonEdit(transform: () => string | null, fallbackError: string) {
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
    if (!bulkMainSkillId) return;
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
    if (pending || !batchId.trim()) return;
    setError('');
    setPending('lookup');
    try {
      setBatchDetails((await client.getImportBatch(batchId.trim())).batch);
    } catch (failure) {
      setBatchDetails(null);
      setError(failure instanceof Error ? failure.message : 'تعذر جلب حالة الدفعة.');
    } finally {
      setPending(null);
    }
  }

  async function rollbackBatch() {
    const targetId = batchDetails?.batchId || batchId.trim();
    if (pending || !targetId) return;
    setError('');
    setPending('rollback');
    try {
      const res = await client.rollbackImportBatch(targetId, await requireCsrf());
      setBatchDetails(res.batch);
      setResult(null);
      onImported();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'تعذر التراجع عن الدفعة.');
    } finally {
      setPending(null);
    }
  }

  async function saveRowAssignment(questionId: string) {
    if (assignBusyId) return;
    setError('');
    setAssignBusyId(questionId);
    try {
      const current = rowAssignments[questionId] || {
        teacherId: assignedTeacherId,
        reviewerId: assignedReviewerId,
      };
      const updated = await client.assignQuestion(
        questionId,
        { assignedTeacherId: current.teacherId || '', assignedReviewerId: current.reviewerId || '' },
        await requireCsrf(),
      );
      if (!mountedRef.current) return;
      setRowAssignments((prev) => ({
        ...prev,
        [questionId]: {
          teacherId: updated.question.assignedTeacherId || '',
          reviewerId: updated.question.assignedReviewerId || '',
        },
      }));
      onImported();
    } catch (failure) {
      if (mountedRef.current) {
        setError(failure instanceof Error ? failure.message : 'تعذر حفظ الإسناد الأكاديمي.');
      }
    } finally {
      if (mountedRef.current) setAssignBusyId('');
    }
  }

  async function submit(dryRun: boolean, verified?: {snapshot?:string;isCurrent:()=>boolean}) {
    if (verified && !verified.isCurrent()) return;
    if (pending || (!dryRun && !canImport)) return;
    if (!batchId.trim()) { clearReport(); return setError('أدخل معرف دفعة الاستيراد (مثال: NAFES-MATH3M-NUM1-001).'); }
    let items: unknown[];
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 100) throw new Error();
      items = applyQuestionPresentationDefaultsToImportItems(parsed, defaultPresentation);
    } catch {
      clearReport();
      return setError('أدخل قائمة بصيغة JSON تحتوي على سؤال واحد إلى 100 سؤال.');
    }
    setPending(dryRun ? 'check' : 'write');
    try {
      const current = () => mountedRef.current && (!verified || verified.isCurrent());
      const warnings = await inspectImportAuthoringMath(items.map(item => item !== null && typeof item === 'object' && 'version' in item ? item.version : {}), current);
      if (!warnings || !current()) return;
      setMathWarnings(warnings);
      if (!dryRun && !confirmAuthoringMathWarnings(warnings)) return;
      clearReport();
      setMathWarnings(warnings);
      const csrf=await requireCsrf();
      if(verified&&!verified.isCurrent())return;
      const report = await client.importBatch(batchId.trim(), dryRun, items, csrf, {
        allowRepeatedImages: allowRepeatedImages || undefined,
        collectionIds: collectionId ? [collectionId] : undefined,
        assignedTeacherId: assignedTeacherId || undefined,
        assignedReviewerId: assignedReviewerId || undefined,
        taxonomySnapshot: verified?.snapshot ?? (taxonomySnapshot || undefined),
      });
      if (!current()) return;
      setResult(report);
      if (!dryRun && report.status === 'IMPORTED') {
        discardSavedDraft();
        const bRes = await client.getImportBatch(batchId.trim()).catch(() => null);
        if (bRes && mountedRef.current) setBatchDetails(bRes.batch);
        await refreshCoverageSummary();
        onImported();
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'تعذر تنفيذ الطلب.');
    } finally {
      setPending(null);
    }
  }

  return {
    allowRepeatedImages, setAllowRepeatedImages, result, batchDetails, mathWarnings, error, setError,
    reviewedKeys, setReviewedKeys, expandedEditorIdx, setExpandedEditorIdx,
    bulkDifficulty, setBulkDifficulty, bulkMainSkillId, setBulkMainSkillId,
    bankCandidates, bankSimilarityChecked, bankSimilarityError, bankSimilarityMeta,
    coverageSummary, workflowNotes, setWorkflowNotes, workflowStateById, workflowBusyId,
    eligibleStaff, assignedTeacherId, setAssignedTeacherId, assignedReviewerId, setAssignedReviewerId,
    rowAssignments, setRowAssignments, assignBusyId, parsedItems, canImport, clearReport,
    checkBankSimilarity, runQuestionWorkflow, applyBulkDifficulty, applyBulkMainSkill,
    updateItem, removeItem, lookupBatch, rollbackBatch, saveRowAssignment, submit,
  };
}
