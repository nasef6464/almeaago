import type { MutableRefObject } from 'react';
import { optionLabel, type LearnerQuestionPresentation } from '../../../shared/questionPresentation.ts';
import type { MediaAsset } from '../api/questionbank-client';
import type { CroppedQuestionPayload } from '../components/QuestionPageCropper';

export type ImportPendingKind = 'check' | 'write' | 'upload' | 'lookup' | 'rollback' | 'row-assignment' | 'row-review' | null;

export interface ImportUploadClient {
  uploadAsset(
    file: File,
    code: string,
    purpose: 'question_import_image' | 'question_source_page',
    csrf: string,
  ): Promise<Pick<MediaAsset, 'id' | 'sha256'>>;
}

export interface ExecuteBatchUploadParams {
  files: File[];
  questionNumStart: number;
  extraSourceMeta?: CroppedQuestionPayload['extraSourceMeta'];
  sourceFile?: File;
  pending: ImportPendingKind;
  uploadLockRef: MutableRefObject<boolean>;
  mountedRef: MutableRefObject<boolean>;
  sourceArchiveCacheRef: MutableRefObject<Map<string, { id: string; sha256: string }>>;
  text: string;
  docCode: string;
  pdfPage: number;
  printedPage: number;
  skillId: string;
  defaultPathId: string;
  defaultSubjectId: string;
  defaultDifficulty: 'easy' | 'medium' | 'hard';
  defaultCorrectIndex: string;
  batchPresentation?: LearnerQuestionPresentation;
  questionCodePrefix?: string;
  batchId: string;
  getCsrfToken: () => Promise<string>;
  clearReport: () => void;
  setPending: (next: ImportPendingKind) => void;
  setError: (msg: string) => void;
  setUploadStatus: (msg: string) => void;
  setPreviewUrls: (updater: (prev: Record<string, string>) => Record<string, string>) => void;
  setText: (next: string) => void;
  setStartQuestionNum: (next: number) => void;
  setBatchId: (next: string) => void;
  client: ImportUploadClient;
  createObjectUrl?: (file: File) => string;
}

export function revokeTrackedBlobUrls(
  urls: Set<string>,
  revoke: (url: string) => void = (url) => URL.revokeObjectURL(url),
): void {
  for (const url of urls) {
    if (url.startsWith('blob:')) {
      revoke(url);
    }
  }
  urls.clear();
}

export async function executeBatchImageUpload({
  files,
  questionNumStart,
  extraSourceMeta,
  sourceFile,
  pending,
  uploadLockRef,
  mountedRef,
  sourceArchiveCacheRef,
  text,
  docCode,
  pdfPage,
  printedPage,
  skillId,
  defaultPathId,
  defaultSubjectId,
  defaultDifficulty,
  defaultCorrectIndex,
  batchPresentation,
  questionCodePrefix = 'QDR-QNT',
  batchId,
  getCsrfToken,
  clearReport,
  setPending,
  setError,
  setUploadStatus,
  setPreviewUrls,
  setText,
  setStartQuestionNum,
  setBatchId,
  client,
  createObjectUrl = (f) => URL.createObjectURL(f),
}: ExecuteBatchUploadParams): Promise<void> {
  if (files.length === 0 || !mountedRef.current) return;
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
  const frozenPrefix = questionCodePrefix.trim().toUpperCase() || 'QDR-QNT';
  if (!/^[A-Z0-9_-]{2,48}$/.test(frozenPrefix)) {
    const msg = 'بادئة رمز السؤال غير صالحة؛ تحقق من كودي المسار والمادة.';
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
  if (!/^[0-3]$/.test(defaultCorrectIndex)) {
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
  const frozenPresentation = batchPresentation ? { ...batchPresentation, ...(batchPresentation.optionLabels ? { optionLabels:[...batchPresentation.optionLabels] } : {}) } : undefined;

  uploadLockRef.current = true;
  setPending('upload');
  const working = [...existing];
  let uploadedCount = 0;
  try {
    const csrf = await getCsrfToken().catch(() => {
      throw new Error('تعذر تأكيد جلسة الدخول. حدّث الصفحة ثم أعد المحاولة.');
    });
    if (!mountedRef.current) return;
    const pdf3 = String(frozenPdfPage).padStart(3, '0');
    const p3 = String(frozenPrintedPage).padStart(3, '0');
    let archivedSourceMeta: Record<string, unknown> = {};
    const archiveKey = extraSourceMeta?.sourcePdfSha256 || extraSourceMeta?.sourcePageSha256;
    if (sourceFile && archiveKey) {
      let cached = sourceArchiveCacheRef.current.get(archiveKey);
      if (!cached) {
        setUploadStatus('جارٍ أرشفة صفحة المصدر الأصلية في المخزن الخاص...');
        const srcCode = `SRC-PAGE-${frozenDocCode}-P${p3}`;
        const srcAsset = await client.uploadAsset(
          sourceFile,
          srcCode,
          'question_source_page',
          csrf,
        );
        if (!mountedRef.current) return;
        cached = { id: srcAsset.id, sha256: srcAsset.sha256 };
        sourceArchiveCacheRef.current.set(archiveKey, cached);
      }
      archivedSourceMeta = {
        sourcePageAssetId: cached.id,
        sourcePageArchiveSha256: cached.sha256,
      };
    }
    for (let i = 0; i < files.length; i++) {
      if (!mountedRef.current) return;
      const file = files[i];
      const qNum = frozenStartNum + i;
      const q2 = String(qNum).padStart(2, '0');
      const questionCode = `${frozenPrefix}-${frozenDocCode}-P${p3}-Q${q2}`;
      const sourceItemId = `${frozenDocCode}-PDF${pdf3}-P${p3}-N${q2}`;
      setUploadStatus(`جارٍ تحويل ورفع صورة ${i + 1} من ${files.length} إلى WebP على R2...`);
      const asset = await client.uploadAsset(file, questionCode, 'question_import_image', csrf);
      if (!mountedRef.current) return;
      const objUrl = createObjectUrl(file);
      setPreviewUrls((prev) => ({ ...prev, [asset.id]: objUrl }));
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
          options: [0,1,2,3].map(index => ({ text: optionLabel(index, frozenPresentation), assetId: '' })),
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
    if (!mountedRef.current) return;
    setStartQuestionNum(frozenStartNum + uploadedCount);
    if (!batchId.trim()) {
      setBatchId(`BATCH_${frozenDocCode}_P${p3}`);
    }
    setUploadStatus(`تم تحويل ورفع ${uploadedCount} صورة بصيغة WebP إلى R2 وبناء الدفعة بنجاح.`);
  } catch (failure) {
    if (!mountedRef.current) return;
    const baseMsg = failure instanceof Error ? failure.message : 'تعذر رفع صور الدفعة إلى R2.';
    setError(
      uploadedCount > 0
        ? `${baseMsg} (تم حفظ ${uploadedCount} صورة مرفوعة في القائمة دون فقدها).`
        : baseMsg,
    );
    throw failure instanceof Error ? failure : new Error(baseMsg);
  } finally {
    uploadLockRef.current = false;
    if (mountedRef.current) setPending(null);
  }
}
