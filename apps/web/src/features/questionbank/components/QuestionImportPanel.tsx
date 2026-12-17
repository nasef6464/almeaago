import { apiFetch } from '../../../shared/api/http';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Loader2, RotateCcw, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { authClient } from '../../auth/api/auth-client';
import { useAuth } from '../../auth/state/AuthProvider';
import { questionBankClient, type ImportBatchDetails, type ImportResult, type QuestionCoverage, type QuestionWorkflowStatus } from '../api/questionbank-client';
import { classifyVisualSimilarity, hammingDistance, suggestSkillForText } from '../utils/smartQuestionFactory';
import { QuestionPageCropper, type CroppedQuestionPayload } from './QuestionPageCropper';

const statusLabels: Record<ImportResult['status'], string> = {
  PASS: 'الدفعة جاهزة للاستيراد.',
  INVALID: 'تحتاج الدفعة إلى تصحيح.',
  CONFLICT: 'بعض الأسئلة تتعارض مع أسئلة موجودة.',
  IMPORTED: 'تم حفظ الأسئلة كمسودات.',
};

const issueLabels: Readonly<Record<string, string>> = {
  INVALID_TAXONOMY: 'تصنيف السؤال غير صالح. راجع المسار والمادة والمهارة.',
  INVALID_SOURCE_META: 'أكمل بيانات مصدر السؤال.',
  INVALID_SOURCE_IDENTITY: 'راجع صفحة المصدر ورقم السؤال وبصمة الصورة.',
  QUESTION_CODE_MISMATCH: 'رمز السؤال لا يطابق بيانات المصدر.',
  SOURCE_ITEM_MISMATCH: 'معرف عنصر المصدر لا يطابق بيانات السؤال.',
  INVALID_QUESTION: 'راجع بيانات السؤال وإجابته وتصنيفه.',
  IMAGE_REQUIRED: 'أرفق صورة WebP موثقة للسؤال.',
  MEDIA_NOT_VERIFIED: 'صورة السؤال غير متاحة. تحقق من رفعها وتوثيقها.',
  MEDIA_IDENTITY_MISMATCH: 'الصورة الموثقة لا تطابق رمز السؤال أو بصمة الصورة.',
  DUPLICATE_QUESTION_CODE: 'رمز السؤال مكرر في الدفعة.',
  DUPLICATE_SOURCE_ITEM_ID: 'معرف عنصر المصدر مكرر في الدفعة.',
  DUPLICATE_IMAGE_HASH: 'صورة السؤال مكررة في الدفعة.',
  INVALID_SOURCE_PDF_HASH: 'بصمة ملف PDF المصدر غير صالحة.',
  INVALID_SOURCE_PAGE_HASH: 'بصمة صفحة المصدر المصيّرة غير صالحة.',
  INVALID_PDF_PAGE_RANGE: 'رقم صفحة PDF خارج عدد صفحات الملف.',
  INVALID_CROP_RECT: 'إحداثيات منطقة القص غير صالحة.',
  CROP_RECT_OUT_OF_BOUNDS: 'منطقة القص تتجاوز أبعاد صفحة المصدر.',
  SOURCE_PAGE_MEDIA_NOT_VERIFIED: 'أصل صفحة المصدر غير موثق أو غير متاح.',
  SOURCE_PAGE_MEDIA_INVALID: 'أصل صفحة المصدر يجب أن يكون ملفًا خاصًا نشطًا.',
  SOURCE_PAGE_HASH_MISMATCH: 'بصمة أصل صفحة المصدر لا تطابق البيانات المرسلة.',
  SOURCE_ARCHIVE_HASH_CONFLICT: 'بصمة PDF المصدر تتعارض مع بصمة الملف المؤرشف.',
  CROP_DIMENSIONS_MISMATCH: 'أبعاد القص المرسلة لا تطابق إحداثيات منطقة القص.',
};

function ImportReport({ result }: { result: ImportResult }) {
  const rejected = result.status === 'INVALID' || result.status === 'CONFLICT';
  return (
    <div className={`rounded-xl border p-3 text-sm ${rejected ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
      <p role={rejected ? 'alert' : 'status'} className="font-black">{statusLabels[result.status]}</p>
      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        <div><dt className="text-xs">عدد العناصر</dt><dd className="font-bold">{result.requested}</dd></div>
        <div><dt className="text-xs">اجتازت الفحص الأولي</dt><dd className="font-bold">{result.prepared}</dd></div>
        <div><dt className="text-xs">حُفظت كمسودات</dt><dd className="font-bold">{result.inserted}</dd></div>
      </dl>
      {result.issues.length > 0 && (
        <ul aria-label="ملاحظات الفحص" className="mt-3 list-disc space-y-2 ps-5 text-amber-950">
          {result.issues.map((issue, index) => (
            <li key={`${issue.index}-${issue.code}-${index}`}>
              <span className="font-bold">العنصر {issue.index + 1}</span>{' '}
              {issue.questionCode && <><bdi className="break-all">{issue.questionCode}</bdi>{' '}</>}
              <span>{issueLabels[issue.code] ?? 'راجع بيانات هذا العنصر ثم أعد الفحص.'}</span>
            </li>
          ))}
        </ul>
      )}
      {result.conflicts.length > 0 && (
        <ul aria-label="الأسئلة المتعارضة" className="mt-3 list-disc space-y-2 ps-5 text-amber-950">
          {result.conflicts.map(conflict => (
            <li key={conflict.ID}>
              <bdi className="break-all font-bold">{conflict.QuestionCode}</bdi>{' '}
              {conflict.ImportBatchID ? <>مرتبط بالدفعة <bdi className="break-all">{conflict.ImportBatchID}</bdi></> : 'موجود في بنك الأسئلة.'}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export interface QuestionImportPanelProps {
  getCsrfToken: () => Promise<string>;
  collectionId?: string;
  defaultPathId?: string;
  defaultSubjectId?: string;
  defaultSkillId?: string;
  skills?: Array<{ id: string; name: string; code?: string }>;
  onImported: () => void;
}

export function QuestionImportPanel(props: QuestionImportPanelProps) {
  const { user } = useAuth();
  const actorKey = user?.id || user?.email || 'anon';
  const isAdmin = Boolean(user?.roles?.includes('admin'));
  const draftStorageKey = `qbank_import_draft_v1:${actorKey}:${props.defaultPathId || ''}:${props.defaultSubjectId || ''}:${props.collectionId || 'all'}`;
  return <QuestionImportPanelInner key={draftStorageKey} draftStorageKey={draftStorageKey} isAdmin={isAdmin} {...props} />;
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
}: QuestionImportPanelProps & { draftStorageKey: string; isAdmin: boolean }) {
  const [allowRepeatedImages,setAllowRepeatedImages]=useState(false);
  const [batchId, setBatchId] = useState('');
  const [text, setText] = useState('[]');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [batchDetails, setBatchDetails] = useState<ImportBatchDetails | null>(null);
  const [pending, setPending] = useState<'check' | 'write' | 'upload' | 'lookup' | 'rollback' | null>(null);
  const [error, setError] = useState('');
  const [docCode, setDocCode] = useState('DOC01');
  const [pdfPage, setPdfPage] = useState(1);
  const [printedPage, setPrintedPage] = useState(1);
  const [startQuestionNum, setStartQuestionNum] = useState(1);
  const [skillId, setSkillId] = useState(defaultSkillId);
  const [defaultDifficulty, setDefaultDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [defaultCorrectIndex, setDefaultCorrectIndex] = useState<string>('');
  const [uploadStatus, setUploadStatus] = useState('');
  const [reviewedKeys, setReviewedKeys] = useState<Record<string, boolean>>({});
  const [expandedEditorIdx, setExpandedEditorIdx] = useState<number | null>(null);
  const [bulkDifficulty, setBulkDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [bulkMainSkillId, setBulkMainSkillId] = useState('');
  const [bankCandidates, setBankCandidates] = useState<Array<{ questionId: string; questionCode: string; dhash?: string }>>([]);
  const [bankSimilarityChecked, setBankSimilarityChecked] = useState(false);
  const [bankSimilarityError, setBankSimilarityError] = useState('');
  const [bankSimilarityMeta, setBankSimilarityMeta] = useState<{ totalQuestions: number; withDHashCount: number; missingDHashCount: number; scannedCount: number; hasMore: boolean } | null>(null);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [coverageSummary, setCoverageSummary] = useState<QuestionCoverage | null>(null);
  const [workflowNotes, setWorkflowNotes] = useState<Record<string, string>>({});
  const [workflowStateById, setWorkflowStateById] = useState<Record<string, { currentVersion: number; workflowStatus: QuestionWorkflowStatus }>>({});
  const [workflowBusyId, setWorkflowBusyId] = useState<string>('');
  const [eligibleStaff, setEligibleStaff] = useState<Array<{ id: string; name: string; email: string }>>([]);
  const [assignedTeacherId, setAssignedTeacherId] = useState('');
  const [assignedReviewerId, setAssignedReviewerId] = useState('');
  const [rowAssignments, setRowAssignments] = useState<Record<string, { teacherId: string; reviewerId: string }>>({});
  const [assignBusyId, setAssignBusyId] = useState('');
  const [activePdfMeta, setActivePdfMeta] = useState<{ sha256: string; name: string; pageCount: number } | null>(null);
  const [pendingResumePdf, setPendingResumePdf] = useState<{ sha256: string; name: string; pageCount?: number } | null>(null);
  const uploadLockRef = useRef(false);
  const mountedRef = useRef(true);
  const sourceArchiveCacheRef = useRef<Map<string, { id: string; sha256: string }>>(new Map());
  interface SavedImportDraft {
    docCode: string;
    batchId: string;
    pdfPage: number;
    printedPage: number;
    startQuestionNum: number;
    skillId: string;
    defaultDifficulty: 'easy' | 'medium' | 'hard';
    defaultCorrectIndex: string;
    text: string;
    archivedSources: Array<[string, { id: string; sha256: string }]>;
    sourcePdfSha256?: string;
    sourcePdfName?: string;
    pdfPageCount?: number;
  }
  const [savedDraft, setSavedDraft] = useState<SavedImportDraft | null>(() => {
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SavedImportDraft;
      if (parsed && typeof parsed.text === 'string' && (parsed.text.trim() !== '[]' || parsed.batchId)) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (expandedEditorIdx === null) return;
    let items: EditableImportItem[] = [];
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) items = parsed as EditableImportItem[];
    } catch {
      return;
    }
    const assetId = items[expandedEditorIdx]?.version?.imageAssetId;
    if (!assetId || previewUrls[assetId]) return;
    let active = true;
    apiFetch(`/api/v1/media/assets/${encodeURIComponent(assetId)}`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { asset?: { publicUrl?: string } } | null) => {
        if (active && mountedRef.current && data?.asset?.publicUrl) {
          setPreviewUrls((prev) => ({ ...prev, [assetId]: data.asset!.publicUrl! }));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [expandedEditorIdx, text, previewUrls]);

  useEffect(() => {
    if (text.trim() === '[]' && !batchId.trim() && sourceArchiveCacheRef.current.size === 0 && !activePdfMeta) {
      return;
    }
    try {
      const payload: SavedImportDraft = {
        docCode,
        batchId,
        pdfPage,
        printedPage,
        startQuestionNum,
        skillId,
        defaultDifficulty,
        defaultCorrectIndex,
        text,
        archivedSources: Array.from(sourceArchiveCacheRef.current.entries()),
        ...(activePdfMeta
          ? {
              sourcePdfSha256: activePdfMeta.sha256,
              sourcePdfName: activePdfMeta.name,
              pdfPageCount: activePdfMeta.pageCount,
            }
          : pendingResumePdf
            ? {
                sourcePdfSha256: pendingResumePdf.sha256,
                sourcePdfName: pendingResumePdf.name,
                pdfPageCount: pendingResumePdf.pageCount,
              }
            : {}),
      };
      window.localStorage.setItem(draftStorageKey, JSON.stringify(payload));
    } catch {
      setUploadStatus((prev) => prev || 'تعذر حفظ المسودة محليًا لامتلاء مساحة المتصفح.');
    }
  }, [draftStorageKey, docCode, batchId, pdfPage, printedPage, startQuestionNum, skillId, defaultDifficulty, defaultCorrectIndex, text, activePdfMeta, pendingResumePdf]);

  function resumeSavedDraft() {
    if (!savedDraft) return;
    setDocCode(savedDraft.docCode || 'DOC01');
    setBatchId(savedDraft.batchId || '');
    setPdfPage(savedDraft.pdfPage || 1);
    setPrintedPage(savedDraft.printedPage || 1);
    setStartQuestionNum(savedDraft.startQuestionNum || 1);
    if (savedDraft.skillId) setSkillId(savedDraft.skillId);
    setDefaultDifficulty(savedDraft.defaultDifficulty || 'medium');
    setDefaultCorrectIndex(savedDraft.defaultCorrectIndex ?? '');
    setText(savedDraft.text || '[]');
    sourceArchiveCacheRef.current = new Map(savedDraft.archivedSources || []);
    if (savedDraft.sourcePdfSha256) {
      setPendingResumePdf({
        sha256: savedDraft.sourcePdfSha256,
        name: savedDraft.sourcePdfName || 'PDF',
        pageCount: savedDraft.pdfPageCount,
      });
      setUploadStatus(
        `تم استئناف قائمة الدفعة؛ أعد اختيار نفس ملف PDF (${savedDraft.sourcePdfName || savedDraft.sourcePdfSha256.slice(0, 10)}…) لمواصلة القص من صفحة ${savedDraft.pdfPage || 1} دون إعادة رفعه.`,
      );
    } else {
      setPendingResumePdf(null);
    }
    setSavedDraft(null);
    clearReport();
  }

  function discardSavedDraft() {
    try {
      window.localStorage.removeItem(draftStorageKey);
    } catch {
      // Ignore
    }
    setSavedDraft(null);
    setPendingResumePdf(null);
  }
  const canImport = result?.status === 'PASS' && result.mode === 'DRY_RUN';

  type EditableImportItem = {
    questionCode?: string;
    version?: {
      difficulty?: 'easy' | 'medium' | 'hard';
      correctOptionIndex?: number;
      imageAssetId?: string;
      explanation?: string;
      hint?: string;
      solvingStrategy?: string;
      aiContext?: {
        readableText?: string;
        speechText?: string;
        visualDescription?: string;
        optionTexts?: string[];
      };
      skillLinks?: Array<{ skillId?: string; relationType?: string }>;
      sourceMeta?: {
        sourceItemId?: string;
        printedPageNumber?: number;
        printedQuestionNumber?: number;
        dhash?: string;
        detectedText?: string;
        sourcePageAssetId?: string;
        cropRect?: { x: number; y: number; w: number; h: number };
      };
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };

  function itemReviewKey(item: EditableImportItem): string {
    const v = item.version || {};
    const skillsKey = Array.isArray(v.skillLinks)
      ? v.skillLinks.map((l) => `${l?.relationType || ''}:${l?.skillId || ''}`).join(',')
      : '';
    return [
      item.questionCode || '',
      v.imageAssetId || '',
      String(v.correctOptionIndex ?? ''),
      v.difficulty || '',
      skillsKey,
      v.explanation || '',
      v.hint || '',
      v.solvingStrategy || '',
      JSON.stringify(v.aiContext || {}),
    ].join('|');
  }

  async function checkBankSimilarity() {
    if (!defaultPathId || !defaultSubjectId) return;
    setBankSimilarityError('');
    try {
      const collected: Array<{ questionId: string; questionCode: string; dhash?: string }> = [];
      let offset = 0;
      let lastMeta: { totalQuestions: number; withDHashCount: number; missingDHashCount: number; scannedCount: number; hasMore: boolean } | null = null;
      for (let page = 0; page < 5; page++) {
        const res = await questionBankClient.getImportSimilarityCandidates(defaultPathId, defaultSubjectId, 100, offset);
        collected.push(...(res.items || []));
        lastMeta = {
          totalQuestions: res.totalQuestions ?? collected.length,
          withDHashCount: res.withDHashCount ?? collected.length,
          missingDHashCount: res.missingDHashCount ?? 0,
          scannedCount: res.scannedCount ?? collected.length,
          hasMore: Boolean(res.hasMore),
        };
        if (!res.hasMore || (res.nextOffset ?? 0) <= offset) break;
        offset = res.nextOffset ?? offset + 100;
      }
      if (mountedRef.current) {
        setBankCandidates(collected);
        setBankSimilarityMeta(lastMeta);
        setBankSimilarityChecked(true);
      }
    } catch {
      if (mountedRef.current) {
        setBankSimilarityChecked(false);
        setBankSimilarityError('تعذر فحص التشابه مع بنك المادة. أعد المحاولة.');
      }
    }
  }

  async function refreshCoverageSummary() {
    if (!defaultPathId || !defaultSubjectId) return;
    try {
      const cov = await questionBankClient.coverage({ pathId: defaultPathId, subjectId: defaultSubjectId });
      if (mountedRef.current) setCoverageSummary(cov);
    } catch {
      // non-blocking
    }
  }

  async function runQuestionWorkflow(questionId: string, nextStatus: QuestionWorkflowStatus) {
    if (workflowBusyId) return;
    setError('');
    setWorkflowBusyId(questionId);
    try {
      const csrf = await getCsrfToken().catch(() => {
        throw new Error('تعذر تأكيد جلسة الدخول. حدّث الصفحة ثم أعد المحاولة.');
      });
      let ver = workflowStateById[questionId]?.currentVersion;
      if (!ver) {
        const detail = await questionBankClient.get(questionId);
        ver = detail.question.currentVersion;
      }
      const notes = (workflowNotes[questionId] || '').trim();
      if (nextStatus === 'rejected' && !notes) {
        throw new Error('أدخل سبب الإرجاع للتعديل قبل إرجاع السؤال.');
      }
      const updated = await questionBankClient.workflow(questionId, ver, nextStatus, notes, csrf);
      if (!mountedRef.current) return;
      setWorkflowStateById((prev) => ({
        ...prev,
        [questionId]: {
          currentVersion: updated.question.currentVersion,
          workflowStatus: updated.question.workflowStatus,
        },
      }));
      if (batchId.trim()) {
        const bRes = await questionBankClient.getImportBatch(batchId.trim()).catch(() => null);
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

  function applyBulkDifficulty() {
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed) || parsed.length === 0) return;
      const next = (parsed as EditableImportItem[]).map((cur) => ({
        ...cur,
        version: { ...(cur.version || {}), difficulty: bulkDifficulty },
      }));
      setText(JSON.stringify(next, null, 2));
      clearReport();
    } catch {
      setError('تعذر تطبيق التعديل الجماعي لأن صيغة JSON غير صالحة.');
    }
  }

  function applyBulkMainSkill() {
    if (!bulkMainSkillId) return;
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed) || parsed.length === 0) return;
      const next = (parsed as EditableImportItem[]).map((cur) => {
        const otherLinks = (Array.isArray(cur.version?.skillLinks) ? cur.version!.skillLinks : []).filter(
          (l) => l?.relationType !== 'main',
        );
        return {
          ...cur,
          version: {
            ...(cur.version || {}),
            skillLinks: [{ skillId: bulkMainSkillId, relationType: 'main' }, ...otherLinks],
          },
        };
      });
      setText(JSON.stringify(next, null, 2));
      clearReport();
    } catch {
      setError('تعذر تطبيق المهارة الرئيسية جماعيًا لأن صيغة JSON غير صالحة.');
    }
  }

  const parsedItems = useMemo<EditableImportItem[]>(() => {
    try {
      const parsed: unknown = JSON.parse(text);
      return Array.isArray(parsed) ? (parsed as EditableImportItem[]) : [];
    } catch {
      return [];
    }
  }, [text]);

  function updateItem(index: number, updater: (item: EditableImportItem) => EditableImportItem) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed) || index < 0 || index >= parsed.length) return;
      const next = [...(parsed as EditableImportItem[])];
      next[index] = updater(next[index]);
      setText(JSON.stringify(next, null, 2));
      clearReport();
    } catch {
      setError('تعذر تحديث العنصر لأن صيغة JSON غير صالحة.');
    }
  }

  function removeItem(index: number) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed) || index < 0 || index >= parsed.length) return;
      const next = (parsed as EditableImportItem[]).filter((_, i) => i !== index);
      setText(JSON.stringify(next, null, 2));
      clearReport();
    } catch {
      setError('تعذر إزالة العنصر لأن صيغة JSON غير صالحة.');
    }
  }

  async function lookupBatch() {
    if (pending || !batchId.trim()) return;
    setError('');
    setPending('lookup');
    try {
      const res = await questionBankClient.getImportBatch(batchId.trim());
      setBatchDetails(res.batch);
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
      const csrf = await getCsrfToken().catch(() => {
        throw new Error('تعذر تأكيد جلسة الدخول. حدّث الصفحة ثم أعد المحاولة.');
      });
      const res = await questionBankClient.rollbackImportBatch(targetId, csrf);
      setBatchDetails(res.batch);
      setResult(null);
      onImported();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'تعذر التراجع عن الدفعة.');
    } finally {
      setPending(null);
    }
  }

  function clearReport() {
    setResult(null);
    setError('');
  }

  async function uploadFilesToBatch(
    files: File[],
    questionNumStart: number,
    extraSourceMeta?: CroppedQuestionPayload['extraSourceMeta'],
    sourceFile?: File,
  ): Promise<void> {
    if (files.length === 0) return;
    if (pending || uploadLockRef.current) {
      throw new Error('عملية رفع أخرى قيد التنفيذ حاليًا.');
    }
    clearReport();
    setUploadStatus('');
    let existing: unknown[];
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) throw new Error();
      existing = parsed;
    } catch {
      const msg = 'حقل JSON الحالي غير صالح. صحّح القائمة الحالية قبل إضافة صور جديدة.';
      setError(msg);
      throw new Error(msg);
    }
    if (existing.length + files.length > 100) {
      const msg = 'إجمالي عناصر الدفعة بعد الرفع يتجاوز الحد الأقصى (100 سؤال).';
      setError(msg);
      throw new Error(msg);
    }
    if (files.length > 25) {
      const msg = 'الحد الأقصى للرفع في المرة الواحدة هو 25 صورة.';
      setError(msg);
      throw new Error(msg);
    }
    const frozenDocCode = docCode.trim().toUpperCase();
    if (!/^[A-Z0-9_]{2,24}$/.test(frozenDocCode)) {
      const msg = 'أدخل رمز مستند صالحًا (2 إلى 24 حرفًا أو رقمًا بالإنجليزية).';
      setError(msg);
      throw new Error(msg);
    }
    if (
      !Number.isSafeInteger(pdfPage) ||
      pdfPage < 1 ||
      !Number.isSafeInteger(printedPage) ||
      printedPage < 1 ||
      !Number.isSafeInteger(questionNumStart) ||
      questionNumStart < 0
    ) {
      const msg = 'أرقام الصفحة والسؤال يجب أن تكون أعدادًا صحيحة وموجبة.';
      setError(msg);
      throw new Error(msg);
    }
    if (defaultCorrectIndex === '') {
      const msg = 'حدّد الإجابة الصحيحة الافتراضية أو عدّل كل سؤال قبل الاستيراد.';
      setError(msg);
      throw new Error(msg);
    }
    const frozenSkillId = skillId.trim();
    if (!frozenSkillId) {
      const msg = 'اختر مهارة رئيسية صالحة قبل رفع دفعة الأسئلة.';
      setError(msg);
      throw new Error(msg);
    }
    const frozenPdfPage = pdfPage;
    const frozenPrintedPage = printedPage;
    const frozenStartNum = questionNumStart;
    const frozenPathId = defaultPathId;
    const frozenSubjectId = defaultSubjectId;
    const frozenDifficulty = defaultDifficulty;
    const frozenCorrect = Number(defaultCorrectIndex);

    uploadLockRef.current = true;
    setPending('upload');
    const working = [...existing];
    let uploadedCount = 0;
    try {
      const csrf = await getCsrfToken().catch(() => {
        throw new Error('تعذر تأكيد جلسة الدخول. حدّث الصفحة ثم أعد المحاولة.');
      });
      const pdf3 = String(frozenPdfPage).padStart(3, '0');
      const p3 = String(frozenPrintedPage).padStart(3, '0');
      let archivedSourceMeta: Record<string, unknown> = {};
      const archiveKey = extraSourceMeta?.sourcePdfSha256 || extraSourceMeta?.sourcePageSha256;
      if (sourceFile && archiveKey) {
        let cached = sourceArchiveCacheRef.current.get(archiveKey);
        if (!cached) {
          setUploadStatus('جارٍ أرشفة صفحة المصدر الأصلية في المخزن الخاص...');
          const srcCode = `SRC-PAGE-${frozenDocCode}-P${p3}`;
          const srcAsset = await questionBankClient.uploadAsset(sourceFile, srcCode, 'question_source_page', csrf);
          cached = { id: srcAsset.id, sha256: srcAsset.sha256 };
          sourceArchiveCacheRef.current.set(archiveKey, cached);
        }
        archivedSourceMeta = {
          sourcePageAssetId: cached.id,
          sourcePageArchiveSha256: cached.sha256,
        };
      }
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const qNum = frozenStartNum + i;
        const q2 = String(qNum).padStart(2, '0');
        const questionCode = `QDR-QNT-${frozenDocCode}-P${p3}-Q${q2}`;
        const sourceItemId = `${frozenDocCode}-PDF${pdf3}-P${p3}-N${q2}`;
        setUploadStatus(`جارٍ تحويل ورفع صورة ${i + 1} من ${files.length} إلى WebP على R2...`);
        const asset = await questionBankClient.uploadAsset(file, questionCode, 'question_import_image', csrf);
        if (mountedRef.current) {
          const objUrl = URL.createObjectURL(file);
          setPreviewUrls((prev) => ({ ...prev, [asset.id]: objUrl }));
        }
        working.push({
          questionCode,
          version: {
            pathId: frozenPathId,
            subjectId: frozenSubjectId,
            type: 'mcq',
            difficulty: frozenDifficulty,
            text: '',
            optionsEmbeddedInImage: true,
            correctOptionIndex: frozenCorrect,
            options: [
              { text: 'أ', assetId: '' },
              { text: 'ب', assetId: '' },
              { text: 'ج', assetId: '' },
              { text: 'د', assetId: '' },
            ],
            imageAssetId: asset.id,
            skillLinks: [{ skillId: frozenSkillId, relationType: 'main' }],
            sourceMeta: {
              documentCode: frozenDocCode,
              sourceItemId,
              imageHash: asset.sha256,
              pdfPageIndex: frozenPdfPage,
              printedPageNumber: frozenPrintedPage,
              printedQuestionNumber: qNum,
              ...(extraSourceMeta ? extraSourceMeta : {}),
              ...archivedSourceMeta,
            },
          },
        });
        uploadedCount++;
        setText(JSON.stringify(working, null, 2));
      }
      setStartQuestionNum(frozenStartNum + uploadedCount);
      if (!batchId.trim()) {
        setBatchId(`BATCH_${frozenDocCode}_P${p3}`);
      }
      setUploadStatus(`تم تحويل ورفع ${uploadedCount} صورة بصيغة WebP إلى R2 وبناء الدفعة بنجاح.`);
    } catch (failure) {
      const baseMsg = failure instanceof Error ? failure.message : 'تعذر رفع صور الدفعة إلى R2.';
      setError(uploadedCount > 0 ? `${baseMsg} (تم حفظ ${uploadedCount} صورة مرفوعة في القائمة دون فقدها).` : baseMsg);
      throw failure instanceof Error ? failure : new Error(baseMsg);
    } finally {
      uploadLockRef.current = false;
      setPending(null);
    }
  }

  async function handleBatchImageUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    await uploadFilesToBatch(Array.from(files), startQuestionNum).catch(() => undefined);
  }

  useEffect(() => {
    if (!isAdmin) return;
    const ctrl = new AbortController();
    authClient
      .adminListUsers({ role: 'teacher', limit: 100, isActive: true }, ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted && mountedRef.current) {
          setEligibleStaff((res.users || []).map((u) => ({ id: u.id, name: u.name, email: u.email })));
        }
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [isAdmin]);

  async function saveRowAssignment(questionId: string) {
    if (assignBusyId) return;
    setError('');
    setAssignBusyId(questionId);
    try {
      const csrf = await getCsrfToken().catch(() => {
        throw new Error('تعذر تأكيد جلسة الدخول. حدّث الصفحة ثم أعد المحاولة.');
      });
      const current = rowAssignments[questionId] || { teacherId: assignedTeacherId, reviewerId: assignedReviewerId };
      const updated = await questionBankClient.assignQuestion(
        questionId,
        { assignedTeacherId: current.teacherId || '', assignedReviewerId: current.reviewerId || '' },
        csrf,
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

  async function submit(dryRun: boolean) {
    if (pending || (!dryRun && !canImport)) return;
    clearReport();
    if (!batchId.trim()) {
      setError('أدخل معرف دفعة الاستيراد.');
      return;
    }
    let items: unknown[];
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 100) throw new Error();
      items = parsed;
    } catch {
      setError('أدخل قائمة بصيغة JSON تحتوي على سؤال واحد إلى 100 سؤال.');
      return;
    }
    setPending(dryRun ? 'check' : 'write');
    try {
      const csrf = await getCsrfToken().catch(() => {
        throw new Error('تعذر تأكيد جلسة الدخول. حدّث الصفحة ثم أعد المحاولة.');
      });
      const report = await questionBankClient.importBatch(batchId.trim(), dryRun, items, csrf, {
        allowRepeatedImages: allowRepeatedImages || undefined,
        collectionIds: collectionId ? [collectionId] : undefined,
        assignedTeacherId: assignedTeacherId || undefined,
        assignedReviewerId: assignedReviewerId || undefined,
      });
      setResult(report);
      if (!dryRun && report.status === 'IMPORTED') {
        discardSavedDraft();
        const bRes = await questionBankClient.getImportBatch(batchId.trim()).catch(() => null);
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

  return (
    <section aria-labelledby="question-import-heading" className="space-y-4 rounded-3xl border bg-white p-4 shadow-sm sm:p-5" dir="rtl">
      <header>
        <h2 id="question-import-heading" className="flex items-center gap-2 font-black">
          <ShieldCheck size={18} className="text-sky-700" aria-hidden="true" /> استيراد الأسئلة
        </h2>
        <p className="mt-2 text-sm leading-7 text-gray-600">افحص دفعة من 100 سؤال كحد أقصى، ثم احفظ الأسئلة كمسودات للمراجعة.</p>
      </header>
      <div data-testid="question-import-media-factory" className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-black text-indigo-950">مصنع الصور الجماعي (تحويل WebP + بصمة SHA-256 + رفع R2)</div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && eligibleStaff.length > 0 ? (
              <div data-testid="batch-academic-assignment" className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="المؤلف المكلف للدفعة"
                  value={assignedTeacherId}
                  onChange={(e) => setAssignedTeacherId(e.target.value)}
                  disabled={pending !== null}
                  className="rounded-lg border bg-white px-2 py-1 text-xs"
                >
                  <option value="">المؤلف المكلف (اختياري)</option>
                  {eligibleStaff.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.email})</option>
                  ))}
                </select>
                <select
                  aria-label="المراجع العلمي المكلف للدفعة"
                  value={assignedReviewerId}
                  onChange={(e) => setAssignedReviewerId(e.target.value)}
                  disabled={pending !== null}
                  className="rounded-lg border bg-white px-2 py-1 text-xs"
                >
                  <option value="">المراجع العلمي المكلف (اختياري)</option>
                  {eligibleStaff.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.email})</option>
                  ))}
                </select>
              </div>
            ) : null}
            <input aria-label="رمز المستند" dir="ltr" value={docCode} onChange={e => setDocCode(e.target.value)} disabled={pending !== null} placeholder="DOC01" className="w-20 rounded-lg border bg-white px-2 py-1 text-xs font-mono" />
            <input aria-label="صفحة PDF" type="number" min={1} value={pdfPage} onChange={e => setPdfPage(Number(e.target.value) || 1)} disabled={pending !== null} className="w-16 rounded-lg border bg-white px-2 py-1 text-xs" />
            <input aria-label="الصفحة المطبوعة" type="number" min={1} value={printedPage} onChange={e => setPrintedPage(Number(e.target.value) || 1)} disabled={pending !== null} className="w-16 rounded-lg border bg-white px-2 py-1 text-xs" />
            <input aria-label="أول رقم سؤال" type="number" min={0} value={startQuestionNum} onChange={e => setStartQuestionNum(Number(e.target.value) || 0)} disabled={pending !== null} className="w-16 rounded-lg border bg-white px-2 py-1 text-xs" />
            <select aria-label="الصعوبة الافتراضية" value={defaultDifficulty} onChange={e => setDefaultDifficulty(e.target.value as 'easy' | 'medium' | 'hard')} disabled={pending !== null} className="rounded-lg border bg-white px-2 py-1 text-xs font-bold">
              <option value="easy">سهل</option>
              <option value="medium">متوسط</option>
              <option value="hard">صعب</option>
            </select>
            <select aria-label="الإجابة الصحيحة" value={defaultCorrectIndex} onChange={e => setDefaultCorrectIndex(e.target.value)} disabled={pending !== null} className="rounded-lg border bg-white px-2 py-1 text-xs font-bold">
              <option value="">اختر الإجابة...</option>
              <option value="0">أ (0)</option>
              <option value="1">ب (1)</option>
              <option value="2">ج (2)</option>
              <option value="3">د (3)</option>
            </select>
            {skills.length > 0 ? (
              <select aria-label="المهارة الرئيسية للاستيراد" value={skillId} onChange={e => setSkillId(e.target.value)} disabled={pending !== null} className="rounded-lg border bg-white px-2 py-1 text-xs font-bold">
                <option value="">اختر المهارة الرئيسية...</option>
                {skills.map(sk => (
                  <option key={sk.id} value={sk.id}>{sk.name}</option>
                ))}
              </select>
            ) : (
              <input aria-label="المهارة الرئيسية للاستيراد" dir="ltr" value={skillId} onChange={e => setSkillId(e.target.value)} disabled={pending !== null} placeholder="Skill UUID" className="w-40 rounded-lg border bg-white px-2 py-1 text-xs font-mono" />
            )}
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-black text-white hover:bg-indigo-700">
              {pending === 'upload' ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
              <span>رفع صور الأسئلة (WebP/R2)</span>
              <input type="file" multiple accept="image/png,image/jpeg,image/webp" disabled={pending !== null} className="hidden" onChange={e => void handleBatchImageUpload(e.target.files)} />
            </label>
          </div>
        </div>
        {uploadStatus && <p role="status" className="text-xs font-bold text-indigo-900">{uploadStatus}</p>}
      </div>
      {savedDraft ? (
        <div data-testid="question-import-resume-banner" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs">
          <span className="font-bold text-amber-950">
            {savedDraft.sourcePdfSha256
              ? `يوجد مشروع استيراد محفوظ (${savedDraft.docCode} · صفحة PDF ${savedDraft.pdfPage}). عند الاستئناف ستتم استعادة الدفعة، ثم أعد اختيار ملف PDF (${savedDraft.sourcePdfName || savedDraft.sourcePdfSha256.slice(0, 10)}…) لمواصلة القص.`
              : `يوجد مشروع استيراد محفوظ (${savedDraft.docCode} · صفحة PDF ${savedDraft.pdfPage}). استأنف دون إعادة رفع الملفات الناجحة.`}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={resumeSavedDraft} className="rounded-lg bg-amber-700 px-2.5 py-1 font-black text-white hover:bg-amber-800">استئناف المشروع</button>
            <button type="button" onClick={discardSavedDraft} className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 font-bold text-amber-900 hover:bg-amber-100">مسح المسودة</button>
          </div>
        </div>
      ) : null}
      {pendingResumePdf ? (
        <div data-testid="question-import-reselect-pdf-prompt" className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-950">
          بانتظار إعادة اختيار ملف PDF المطابق (<bdi dir="ltr">{pendingResumePdf.name}</bdi> · <bdi dir="ltr" className="font-mono">{pendingResumePdf.sha256.slice(0, 10)}…</bdi>) لمواصلة القص من صفحة {pdfPage} دون إعادة الرفع.
        </div>
      ) : null}
      <QuestionPageCropper
        key={draftStorageKey}
        disabled={pending !== null}
        initialQuestionNumber={startQuestionNum}
        initialPdfPage={pdfPage}
        expectedResumePdfSha256={pendingResumePdf?.sha256 || ''}
        expectedResumePdfName={pendingResumePdf?.name || ''}
        onPdfPageChange={setPdfPage}
        onPdfLoaded={(meta) => {
          setActivePdfMeta(meta);
          setPendingResumePdf(null);
          setUploadStatus(`تم التحقق من ملف PDF (${meta.name}) وجاهز للقص من صفحة ${pdfPage}.`);
        }}
        onCropReady={({ file, sourceFile, questionNumber, extraSourceMeta }) =>
          uploadFilesToBatch([file], questionNumber, extraSourceMeta, sourceFile)
        }
      />
      <div className="grid gap-3 lg:grid-cols-[1fr_2fr]">
        <label className="min-w-0 space-y-1 text-sm font-bold">
          <span>معرف دفعة الاستيراد</span>
          <input dir="ltr" value={batchId} onChange={event => { setBatchId(event.target.value); clearReport(); }} disabled={pending !== null} className="block w-full rounded-xl border p-2.5 text-sm" />
        </label>
        <label className="min-w-0 space-y-1 text-sm font-bold">
          <span>عناصر الدفعة بصيغة JSON</span>
          <textarea dir="ltr" spellCheck={false} value={text} onChange={event => { setText(event.target.value); clearReport(); }} disabled={pending !== null} className="block min-h-40 w-full rounded-xl border p-3 font-mono text-xs" />
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={allowRepeatedImages} disabled={pending !== null}
          onChange={event => { setAllowRepeatedImages(event.target.checked); clearReport(); }} />
        <span>السماح بصورة سبق إدراجها من مصدر مختلف. يظل المصدر نفسه غير قابل للتكرار.</span>
      </label>
      {collectionId && <p className="text-xs">تُربط الدفعة بالبنك المحدد في فلتر المركز.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending !== null} onClick={() => void submit(true)} className="min-h-11 rounded-xl bg-sky-700 px-4 py-2 text-sm font-black text-white disabled:opacity-50">فحص الدفعة قبل الاستيراد</button>
        <button type="button" disabled={!canImport || pending !== null} onClick={() => void submit(false)} className="min-h-11 rounded-xl bg-slate-950 px-4 py-2 text-sm font-black text-white disabled:opacity-40">استيراد الأسئلة كمسودات</button>
        <button type="button" disabled={pending !== null || !batchId.trim()} onClick={() => void lookupBatch()} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-black text-slate-800 hover:bg-slate-50 disabled:opacity-40">
          {pending === 'lookup' ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
          <span>فحص حالة الدفعة</span>
        </button>
        {batchDetails?.status === 'imported' ? (
          <button type="button" disabled={pending !== null} onClick={() => void rollbackBatch()} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-black text-rose-800 hover:bg-rose-100 disabled:opacity-40">
            {pending === 'rollback' ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
            <span>التراجع عن الدفعة</span>
          </button>
        ) : null}
      </div>
      {parsedItems.length > 0 ? (
        <div data-testid="question-import-item-review" className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black text-slate-800">
            <span>مراجعة وتخصيص كل سؤال قبل الفحص ({parsedItems.length})</span>
            <div className="flex flex-wrap items-center gap-2">
              {defaultPathId && defaultSubjectId ? (
                <button
                  type="button"
                  data-testid="check-bank-similarity-btn"
                  onClick={() => void checkBankSimilarity()}
                  className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-bold text-amber-950 hover:bg-amber-100"
                >
                  {bankSimilarityError
                    ? 'إعادة فحص التشابه'
                    : bankSimilarityChecked && bankSimilarityMeta
                      ? `تم فحص ${bankSimilarityMeta.scannedCount} من أصل ${bankSimilarityMeta.withDHashCount} ببصمة dHash${bankSimilarityMeta.missingDHashCount > 0 ? ` (${bankSimilarityMeta.missingDHashCount} بدون dHash)` : ''}`
                      : 'فحص التشابه مع بنك المادة'}
                </button>
              ) : null}
              <span className="text-emerald-800">
                جاهز للمسودة {parsedItems.filter((it) => Boolean(reviewedKeys[itemReviewKey(it)])).length} من {parsedItems.length} (لا يُعد اعتمادًا أكاديميًا)
              </span>
            </div>
          </div>
          <div data-testid="question-import-bulk-bar" className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 text-xs">
            <span className="font-bold text-slate-700">تعديل جماعي (لا يغيّر مفتاح الإجابة):</span>
            <select
              aria-label="تطبيق الصعوبة جماعيًا"
              value={bulkDifficulty}
              onChange={(e) => setBulkDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
              className="rounded-lg border bg-white px-2 py-1 font-bold"
            >
              <option value="easy">سهل</option>
              <option value="medium">متوسط</option>
              <option value="hard">صعب</option>
            </select>
            <button type="button" onClick={applyBulkDifficulty} className="rounded-lg border bg-slate-100 px-2 py-1 font-bold hover:bg-slate-200">
              تطبيق الصعوبة
            </button>
            {skills.length > 0 ? (
              <>
                <select
                  aria-label="تطبيق المهارة الرئيسية جماعيًا"
                  value={bulkMainSkillId}
                  onChange={(e) => setBulkMainSkillId(e.target.value)}
                  className="rounded-lg border bg-white px-2 py-1 font-bold"
                >
                  <option value="">اختر مهارة للتطبيق...</option>
                  {skills.map((sk) => (
                    <option key={sk.id} value={sk.id}>{sk.name}</option>
                  ))}
                </select>
                <button type="button" onClick={applyBulkMainSkill} disabled={!bulkMainSkillId} className="rounded-lg border bg-slate-100 px-2 py-1 font-bold hover:bg-slate-200 disabled:opacity-40">
                  تطبيق المهارة
                </button>
              </>
            ) : null}
          </div>
          <div className="space-y-2">
            {parsedItems.map((item, idx) => {
              const v = item.version || {};
              const reviewKey = itemReviewKey(item);
              const mainLink = Array.isArray(v.skillLinks) ? v.skillLinks.find(l => l?.relationType === 'main') : undefined;
              const secondaryLink = Array.isArray(v.skillLinks) ? v.skillLinks.find(l => l?.relationType === 'secondary') : undefined;
              const currentSkillId = mainLink?.skillId || '';
              const itemDHash = typeof v.sourceMeta?.dhash === 'string' ? v.sourceMeta.dhash : '';
              let batchMatch: { idx: number; dist: number; tier: string } | null = null;
              let bankMatch: { questionCode: string; dist: number; tier: string } | null = null;
              if (itemDHash) {
                for (let j = 0; j < parsedItems.length; j++) {
                  if (j === idx) continue;
                  const otherDHash = typeof parsedItems[j]?.version?.sourceMeta?.dhash === 'string' ? parsedItems[j]!.version!.sourceMeta!.dhash! : '';
                  if (!otherDHash) continue;
                  const dist = hammingDistance(itemDHash, otherDHash);
                  const tier = classifyVisualSimilarity(dist);
                  if (tier !== 'distinct' && (!batchMatch || dist < batchMatch.dist)) {
                    batchMatch = { idx: j, dist, tier };
                  }
                }
                for (const bc of bankCandidates) {
                  if (!bc.dhash || bc.questionCode === item.questionCode) continue;
                  const dist = hammingDistance(itemDHash, bc.dhash);
                  const tier = classifyVisualSimilarity(dist);
                  if (tier !== 'distinct' && (!bankMatch || dist < bankMatch.dist)) {
                    bankMatch = { questionCode: bc.questionCode, dist, tier };
                  }
                }
              }
              const suggestedSkill =
                typeof v.sourceMeta?.detectedText === 'string' && v.sourceMeta.detectedText
                  ? suggestSkillForText(v.sourceMeta.detectedText, skills)
                  : null;
              const aiCtx = v.aiContext || {};
              const optionTexts = Array.isArray(aiCtx.optionTexts) ? aiCtx.optionTexts : ['', '', '', ''];
              return (
                <div key={`${item.questionCode || 'item'}-${idx}`} data-testid={`import-item-row-${idx}`} className="space-y-2 rounded-xl border bg-white p-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="font-mono font-bold text-slate-900">
                        <span>#{idx + 1} · {item.questionCode || 'بدون رمز'}</span>
                        {v.sourceMeta?.sourceItemId ? <span className="ms-2 text-[11px] font-normal text-slate-500">({v.sourceMeta.sourceItemId})</span> : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {batchMatch ? (
                          <span data-testid={`similarity-badge-${idx}`} className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                            تشابه بصري داخل الدفعة مع #{batchMatch.idx + 1} (مسافة {batchMatch.dist})
                          </span>
                        ) : null}
                        {bankMatch ? (
                          <span data-testid={`bank-similarity-badge-${idx}`} className="rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-900">
                            مرشح تشابه مع سؤال حالي <bdi dir="ltr">{bankMatch.questionCode}</bdi> (مسافة {bankMatch.dist}) — للمراجعة فقط
                          </span>
                        ) : null}
                        {suggestedSkill && suggestedSkill.skillId !== currentSkillId ? (
                          <button
                            type="button"
                            onClick={() =>
                              updateItem(idx, cur => {
                                const otherLinks = (Array.isArray(cur.version?.skillLinks) ? cur.version!.skillLinks : []).filter(
                                  l => l?.relationType !== 'main',
                                );
                                return {
                                  ...cur,
                                  version: {
                                    ...(cur.version || {}),
                                    skillLinks: [{ skillId: suggestedSkill.skillId, relationType: 'main' }, ...otherLinks],
                                  },
                                };
                              })
                            }
                            className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100"
                          >
                            اقتراح مهارة: {suggestedSkill.skillName} — تطبيق
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1 font-bold text-slate-700">
                        <input
                          type="checkbox"
                          checked={Boolean(reviewedKeys[reviewKey])}
                          onChange={(e) => setReviewedKeys((prev) => ({ ...prev, [reviewKey]: e.target.checked }))}
                        />
                        <span>جاهز للمسودة</span>
                      </label>
                      <button
                        type="button"
                        data-testid={`toggle-ai-context-${idx}`}
                        onClick={() => setExpandedEditorIdx(expandedEditorIdx === idx ? null : idx)}
                        className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 font-bold text-sky-900 hover:bg-sky-100"
                      >
                        {expandedEditorIdx === idx ? 'إغلاق AI Context' : 'تحرير AI Context والشرح'}
                      </button>
                    <select
                      aria-label={`إجابة السؤال ${idx + 1}`}
                      value={v.correctOptionIndex ?? ''}
                      disabled={pending !== null}
                      onChange={e => updateItem(idx, cur => ({ ...cur, version: { ...(cur.version || {}), correctOptionIndex: Number(e.target.value) } }))}
                      className="rounded-lg border bg-white px-2 py-1 font-bold"
                    >
                      <option value="0">أ (0)</option>
                      <option value="1">ب (1)</option>
                      <option value="2">ج (2)</option>
                      <option value="3">د (3)</option>
                    </select>
                    <select
                      aria-label={`صعوبة السؤال ${idx + 1}`}
                      value={v.difficulty || 'medium'}
                      disabled={pending !== null}
                      onChange={e => updateItem(idx, cur => ({ ...cur, version: { ...(cur.version || {}), difficulty: e.target.value as 'easy' | 'medium' | 'hard' } }))}
                      className="rounded-lg border bg-white px-2 py-1 font-bold"
                    >
                      <option value="easy">سهل</option>
                      <option value="medium">متوسط</option>
                      <option value="hard">صعب</option>
                    </select>
                    {skills.length > 0 ? (
                      <select
                        aria-label={`مهارة السؤال ${idx + 1}`}
                        value={currentSkillId}
                        disabled={pending !== null}
                        onChange={e =>
                          updateItem(idx, cur => {
                            const otherLinks = (Array.isArray(cur.version?.skillLinks) ? cur.version!.skillLinks : []).filter(
                              l => l?.relationType !== 'main',
                            );
                            return {
                              ...cur,
                              version: {
                                ...(cur.version || {}),
                                skillLinks: [{ skillId: e.target.value, relationType: 'main' }, ...otherLinks],
                              },
                            };
                          })
                        }
                        className="rounded-lg border bg-white px-2 py-1 font-bold"
                      >
                        <option value="">اختر مهارة...</option>
                        {skills.map(sk => <option key={sk.id} value={sk.id}>{sk.name}</option>)}
                      </select>
                    ) : null}
                    <button
                      type="button"
                      aria-label={`إزالة السؤال ${idx + 1}`}
                      disabled={pending !== null}
                      onClick={() => removeItem(idx)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 font-bold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 size={12} />
                      <span>إزالة</span>
                    </button>
                  </div>
                  </div>
                  {expandedEditorIdx === idx ? (
                    <div data-testid={`ai-context-editor-${idx}`} className="mt-2 grid gap-2 rounded-xl border border-sky-200 bg-sky-50/40 p-3 text-xs sm:grid-cols-2">
                      <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
                        <span>
                          الأصل محفوظ دون تعديل: صورة السؤال <bdi dir="ltr" className="font-mono">{v.imageAssetId || '—'}</bdi>
                          {v.sourceMeta?.sourcePageAssetId ? <> · أصل المصدر <bdi dir="ltr" className="font-mono">{v.sourceMeta.sourcePageAssetId}</bdi></> : null}
                        </span>
                        {v.sourceMeta?.cropRect ? (
                          <bdi dir="ltr" className="font-mono">
                            crop({v.sourceMeta.cropRect.x},{v.sourceMeta.cropRect.y},{v.sourceMeta.cropRect.w}×{v.sourceMeta.cropRect.h})
                          </bdi>
                        ) : null}
                      </div>
                      {v.imageAssetId && previewUrls[v.imageAssetId] ? (
                        <div className="sm:col-span-2 rounded-lg border bg-white p-2">
                          <div className="mb-1 text-[11px] font-bold text-slate-600">معاينة صورة السؤال المقصوصة للمراجع (الأصل الثابت):</div>
                          <img loading="lazy" decoding="async" src={previewUrls[v.imageAssetId]} alt={`معاينة ${item.questionCode || idx + 1}`} className="max-h-40 rounded border object-contain" />
                        </div>
                      ) : null}
                      <label className="space-y-1 font-bold sm:col-span-2">
                        <span>النص المقروء (aiContext.readableText)</span>
                        <textarea
                          rows={2}
                          value={aiCtx.readableText || ''}
                          onChange={e =>
                            updateItem(idx, cur => ({
                              ...cur,
                              version: { ...(cur.version || {}), aiContext: { ...(cur.version?.aiContext || {}), readableText: e.target.value } },
                            }))
                          }
                          className="block w-full rounded-lg border bg-white p-2 font-normal"
                        />
                      </label>
                      {(['أ', 'ب', 'ج', 'د'] as const).map((lbl, optIdx) => (
                        <label key={lbl} className="space-y-1 font-bold">
                          <span>نص الخيار ({lbl}) في AI Context</span>
                          <input
                            value={optionTexts[optIdx] || ''}
                            onChange={e =>
                              updateItem(idx, cur => {
                                const prevOpts = Array.isArray(cur.version?.aiContext?.optionTexts)
                                  ? [...cur.version!.aiContext!.optionTexts!]
                                  : ['', '', '', ''];
                                while (prevOpts.length < 4) prevOpts.push('');
                                prevOpts[optIdx] = e.target.value;
                                return {
                                  ...cur,
                                  version: { ...(cur.version || {}), aiContext: { ...(cur.version?.aiContext || {}), optionTexts: prevOpts } },
                                };
                              })
                            }
                            className="block w-full rounded-lg border bg-white px-2 py-1 font-normal"
                          />
                        </label>
                      ))}
                      <label className="space-y-1 font-bold">
                        <span>وصف الرسم / الشكل (aiContext.visualDescription)</span>
                        <input
                          value={aiCtx.visualDescription || ''}
                          onChange={e =>
                            updateItem(idx, cur => ({
                              ...cur,
                              version: { ...(cur.version || {}), aiContext: { ...(cur.version?.aiContext || {}), visualDescription: e.target.value } },
                            }))
                          }
                          className="block w-full rounded-lg border bg-white px-2 py-1 font-normal"
                        />
                      </label>
                      <label className="space-y-1 font-bold">
                        <span>قراءة الصوت (aiContext.speechText)</span>
                        <input
                          value={aiCtx.speechText || ''}
                          onChange={e =>
                            updateItem(idx, cur => ({
                              ...cur,
                              version: { ...(cur.version || {}), aiContext: { ...(cur.version?.aiContext || {}), speechText: e.target.value } },
                            }))
                          }
                          className="block w-full rounded-lg border bg-white px-2 py-1 font-normal"
                        />
                      </label>
                      {skills.length > 0 ? (
                        <label className="space-y-1 font-bold">
                          <span>مهارة ثانوية (اختياري)</span>
                          <select
                            aria-label={`مهارة ثانوية للسؤال ${idx + 1}`}
                            value={secondaryLink?.skillId || ''}
                            onChange={e =>
                              updateItem(idx, cur => {
                                const otherLinks = (Array.isArray(cur.version?.skillLinks) ? cur.version!.skillLinks : []).filter(
                                  l => l?.relationType !== 'secondary',
                                );
                                const nextSec = e.target.value ? [{ skillId: e.target.value, relationType: 'secondary' }] : [];
                                return {
                                  ...cur,
                                  version: { ...(cur.version || {}), skillLinks: [...otherLinks, ...nextSec] },
                                };
                              })
                            }
                            className="block w-full rounded-lg border bg-white px-2 py-1 font-bold"
                          >
                            <option value="">بدون مهارة ثانوية</option>
                            {skills.map(sk => (
                              <option key={sk.id} value={sk.id}>{sk.name}</option>
                            ))}
                          </select>
                        </label>
                      ) : null}
                      <label className="space-y-1 font-bold sm:col-span-2">
                        <span>الشرح المقترح في المسودة (غير معتمد أكاديميًا)</span>
                        <textarea
                          rows={2}
                          value={v.explanation || ''}
                          onChange={e =>
                            updateItem(idx, cur => ({
                              ...cur,
                              version: { ...(cur.version || {}), explanation: e.target.value },
                            }))
                          }
                          className="block w-full rounded-lg border bg-white p-2 font-normal"
                        />
                      </label>
                      <label className="space-y-1 font-bold">
                        <span>التلميح</span>
                        <input
                          value={v.hint || ''}
                          onChange={e =>
                            updateItem(idx, cur => ({
                              ...cur,
                              version: { ...(cur.version || {}), hint: e.target.value },
                            }))
                          }
                          className="block w-full rounded-lg border bg-white px-2 py-1 font-normal"
                        />
                      </label>
                      <label className="space-y-1 font-bold">
                        <span>استراتيجية الحل</span>
                        <input
                          value={v.solvingStrategy || ''}
                          onChange={e =>
                            updateItem(idx, cur => ({
                              ...cur,
                              version: { ...(cur.version || {}), solvingStrategy: e.target.value },
                            }))
                          }
                          className="block w-full rounded-lg border bg-white px-2 py-1 font-normal"
                        />
                      </label>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
      {bankSimilarityError ? (
        <p role="alert" className="rounded-xl bg-rose-50 p-2.5 text-xs font-bold text-rose-800">{bankSimilarityError}</p>
      ) : null}
      {batchDetails ? (
        <div data-testid="question-import-batch-status" className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-bold text-slate-800">
          <div>
            الدفعة <bdi dir="ltr">{batchDetails.batchId}</bdi> · الحالة: <span>{batchDetails.status}</span> · المدرجة: {batchDetails.insertedCount} / {batchDetails.requestedCount}
          </div>
          {Array.isArray(batchDetails.questions) && batchDetails.questions.length > 0 ? (
            <div data-testid="batch-workflow-handoff" className="space-y-2 border-t border-slate-200 pt-2">
              <div className="text-slate-900">إسناد ومراجعة واعتماد مسودات الدفعة (لا يظهر للطالب قبل الاعتماد):</div>
              {batchDetails.questions.map((q) => {
                const st = workflowStateById[q.ID]?.workflowStatus || q.WorkflowStatus;
                return (
                  <div key={q.ID} data-testid={`batch-workflow-row-${q.QuestionCode}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-2 font-normal">
                    <div>
                      <bdi dir="ltr" className="font-mono font-bold text-slate-900">{q.QuestionCode}</bdi>
                      <span className="ms-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold">{st}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isAdmin && eligibleStaff.length > 0 ? (
                        <>
                          <select
                            aria-label={`مؤلف ${q.QuestionCode}`}
                            value={rowAssignments[q.ID]?.teacherId ?? q.AssignedTeacherID ?? ''}
                            onChange={(e) =>
                              setRowAssignments((prev) => ({
                                ...prev,
                                [q.ID]: {
                                  teacherId: e.target.value,
                                  reviewerId: prev[q.ID]?.reviewerId ?? q.AssignedReviewerID ?? '',
                                },
                              }))
                            }
                            className="rounded border bg-white px-1.5 py-1 text-xs"
                          >
                            <option value="">بلا مؤلف</option>
                            {eligibleStaff.map((s) => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                          </select>
                          <select
                            aria-label={`مراجع ${q.QuestionCode}`}
                            value={rowAssignments[q.ID]?.reviewerId ?? q.AssignedReviewerID ?? ''}
                            onChange={(e) =>
                              setRowAssignments((prev) => ({
                                ...prev,
                                [q.ID]: {
                                  teacherId: prev[q.ID]?.teacherId ?? q.AssignedTeacherID ?? '',
                                  reviewerId: e.target.value,
                                },
                              }))
                            }
                            className="rounded border bg-white px-1.5 py-1 text-xs"
                          >
                            <option value="">بلا مراجع</option>
                            {eligibleStaff.map((s) => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={assignBusyId === q.ID}
                            onClick={() => void saveRowAssignment(q.ID)}
                            className="rounded border border-indigo-300 bg-indigo-50 px-2 py-1 font-bold text-indigo-900 hover:bg-indigo-100 disabled:opacity-40"
                          >
                            حفظ الإسناد
                          </button>
                        </>
                      ) : null}
                      <input
                        aria-label={`ملاحظة مراجعة ${q.QuestionCode}`}
                        placeholder="سبب الإرجاع أو ملاحظة المراجع..."
                        value={workflowNotes[q.ID] || ''}
                        onChange={(e) => setWorkflowNotes((prev) => ({ ...prev, [q.ID]: e.target.value }))}
                        className="w-48 rounded border bg-white px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        disabled={workflowBusyId === q.ID}
                        onClick={() => void runQuestionWorkflow(q.ID, 'pending_review')}
                        className="rounded border border-sky-300 bg-sky-50 px-2 py-1 font-bold text-sky-900 hover:bg-sky-100 disabled:opacity-40"
                      >
                        تقديم للمراجعة
                      </button>
                      <button
                        type="button"
                        disabled={workflowBusyId === q.ID}
                        onClick={() => void runQuestionWorkflow(q.ID, 'rejected')}
                        className="rounded border border-amber-300 bg-amber-50 px-2 py-1 font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-40"
                      >
                        إرجاع للتعديل
                      </button>
                      <button
                        type="button"
                        disabled={workflowBusyId === q.ID}
                        onClick={() => void runQuestionWorkflow(q.ID, 'approved')}
                        className="rounded border border-emerald-300 bg-emerald-600 px-2 py-1 font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
                      >
                        اعتماد أكاديمي
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
          {coverageSummary ? (
            <div data-testid="batch-coverage-gaps" className="flex flex-wrap gap-3 border-t border-slate-200 pt-2 text-[11px] text-slate-700">
              <span>تغطية المادة: الإجمالي {coverageSummary.questionsTotal}</span>
              <span>المعتمد {coverageSummary.approved}</span>
              <span>بانتظار المراجعة {coverageSummary.pendingReview}</span>
              <span>غير مرتبط مهاريًا {coverageSummary.unlinked}</span>
              <span>تغطية المهارات الرئيسية {coverageSummary.mainSkillCoverage}</span>
            </div>
          ) : null}
        </div>
      ) : null}
      {pending && <p role="status" className="text-sm font-bold text-sky-900">{pending === 'check' ? 'جارٍ فحص الدفعة…' : 'جارٍ حفظ الأسئلة كمسودات…'}</p>}
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-800">{error}</p>}
      {result && <ImportReport result={result} />}
    </section>
  );
}
