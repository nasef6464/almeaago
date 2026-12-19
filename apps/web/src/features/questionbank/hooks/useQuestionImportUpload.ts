import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { apiFetch } from '../../../shared/api/http';
import { questionBankClient } from '../api/questionbank-client';
import type { EditableImportItem } from '../components/QuestionImportItemReview';
import type { CroppedQuestionPayload } from '../components/QuestionPageCropper';
import {
  executeBatchImageUpload,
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
