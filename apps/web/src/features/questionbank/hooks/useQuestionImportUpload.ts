import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { apiFetch } from '../../../shared/api/http';
import { questionBankClient } from '../api/questionbank-client';
import type { EditableImportItem } from '../components/QuestionImportItemReview';
import type { CroppedQuestionPayload } from '../components/QuestionPageCropper';
import {
  executeBatchImageUpload,
  revokeTrackedBlobUrls,
  type ImportPendingKind,
  type ImportUploadClient,
} from '../utils/questionImportUploadExecutor';

export { executeBatchImageUpload, type ImportPendingKind, type ImportUploadClient };

interface UseQuestionImportUploadOptions {
  pending: ImportPendingKind;
  setPending: (next: ImportPendingKind) => void;
  mountedRef: MutableRefObject<boolean>;
  sourceArchiveCacheRef: MutableRefObject<Map<string, { id: string; sha256: string }>>;
  text: string;
  setText: (next: string) => void;
  docCode: string;
  pdfPage: number;
  printedPage: number;
  startQuestionNum: number;
  setStartQuestionNum: (next: number) => void;
  skillId: string;
  defaultPathId: string;
  defaultSubjectId: string;
  defaultDifficulty: 'easy' | 'medium' | 'hard';
  defaultCorrectIndex: string;
  batchPresentation?: LearnerQuestionPresentation;
  questionCodePrefix?: string;
  batchId: string;
  setBatchId: (next: string) => void;
  expandedEditorIdx: number | null;
  getCsrfToken: () => Promise<string>;
  clearReport: () => void;
  setError: (msg: string) => void;
  client?: ImportUploadClient;
}

export function useQuestionImportUpload(opts: UseQuestionImportUploadOptions) {
  const { expandedEditorIdx, text, mountedRef, client = questionBankClient } = opts;
  const [uploadStatus, setUploadStatus] = useState('');
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const uploadLockRef = useRef(false);
  const createdBlobUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const trackedUrls = createdBlobUrlsRef.current;
    return () => {
      revokeTrackedBlobUrls(trackedUrls);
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
    const controller = new AbortController();
    apiFetch(`/api/v1/media/assets/${encodeURIComponent(assetId)}`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { asset?: { publicUrl?: string } } | null) => {
        if (!controller.signal.aborted && mountedRef.current && data?.asset?.publicUrl) {
          setPreviewUrls((prev) => ({ ...prev, [assetId]: data.asset!.publicUrl! }));
        }
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [expandedEditorIdx, text, previewUrls, mountedRef]);

  async function uploadFilesToBatch(
    files: File[],
    questionNumStart: number,
    extraSourceMeta?: CroppedQuestionPayload['extraSourceMeta'],
    sourceFile?: File,
  ): Promise<void> {
    await executeBatchImageUpload({
      files,
      questionNumStart,
      extraSourceMeta,
      sourceFile,
      pending: opts.pending,
      uploadLockRef,
      mountedRef,
      sourceArchiveCacheRef: opts.sourceArchiveCacheRef,
      text: opts.text,
      docCode: opts.docCode,
      pdfPage: opts.pdfPage,
      printedPage: opts.printedPage,
      skillId: opts.skillId,
      defaultPathId: opts.defaultPathId,
      defaultSubjectId: opts.defaultSubjectId,
      defaultDifficulty: opts.defaultDifficulty,
      defaultCorrectIndex: opts.defaultCorrectIndex,
      batchPresentation: opts.batchPresentation,
      questionCodePrefix: opts.questionCodePrefix,
      batchId: opts.batchId,
      getCsrfToken: opts.getCsrfToken,
      clearReport: opts.clearReport,
      setPending: opts.setPending,
      setError: opts.setError,
      setUploadStatus,
      setPreviewUrls,
      setText: opts.setText,
      setStartQuestionNum: opts.setStartQuestionNum,
      setBatchId: opts.setBatchId,
      client,
      createObjectUrl: (file) => {
        const url = URL.createObjectURL(file);
        if (url.startsWith('blob:')) {
          createdBlobUrlsRef.current.add(url);
        }
        return url;
      },
    });
  }

  async function handleBatchImageUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    await uploadFilesToBatch(Array.from(files), opts.startQuestionNum).catch(() => undefined);
  }

  return {
    uploadStatus,
    setUploadStatus,
    previewUrls,
    uploadFilesToBatch,
    handleBatchImageUpload,
  };
}
