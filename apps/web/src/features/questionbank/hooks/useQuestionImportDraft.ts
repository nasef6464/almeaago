import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  readSavedImportDraft,
  removeSavedImportDraft,
  writeSavedImportDraft,
  type SavedImportDraft,
  type StorageLike,
} from '../utils/questionImportDraftStorage';

export {
  readSavedImportDraft,
  removeSavedImportDraft,
  writeSavedImportDraft,
  type SavedImportDraft,
  type StorageLike,
};

interface UseQuestionImportDraftOptions {
  draftStorageKey: string;
  defaultSkillId: string;
  onResumed?: () => void;
  onSetUploadStatus: (updater: string | ((prev: string) => string)) => void;
  storage?: StorageLike | null;
}

export function useQuestionImportDraft({
  draftStorageKey,
  defaultSkillId,
  onResumed,
  onSetUploadStatus,
  storage,
}: UseQuestionImportDraftOptions) {
  const [batchId, setBatchId] = useState('');
  const [text, setText] = useState('[]');
  const [draftPersistenceFailed, setDraftPersistenceFailed] = useState(false);
  const [docCode, setDocCode] = useState('DOC01');
  const [pdfPage, setPdfPage] = useState(1);
  const [printedPage, setPrintedPage] = useState(1);
  const [startQuestionNum, setStartQuestionNum] = useState(1);
  const [skillId, setSkillId] = useState(defaultSkillId);
  const [defaultDifficulty, setDefaultDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [defaultCorrectIndex, setDefaultCorrectIndex] = useState<string>('');
  const [activePdfMeta, setActivePdfMeta] = useState<{
    sha256: string;
    name: string;
    pageCount: number;
  } | null>(null);
  const [pendingResumePdf, setPendingResumePdf] = useState<{
    sha256: string;
    name: string;
    pageCount?: number;
  } | null>(null);
  const sourceArchiveCacheRef: MutableRefObject<Map<string, { id: string; sha256: string }>> =
    useRef(new Map());
  const [savedDraft, setSavedDraft] = useState<SavedImportDraft | null>(() =>
    readSavedImportDraft(draftStorageKey, storage),
  );

  useEffect(() => {
    if (
      text.trim() === '[]' &&
      !batchId.trim() &&
      sourceArchiveCacheRef.current.size === 0 &&
      !activePdfMeta &&
      !pendingResumePdf
    ) {
      setDraftPersistenceFailed(false);
      return;
    }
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
    const saved = writeSavedImportDraft(draftStorageKey, payload, storage);
    // Storage acknowledgement is separate from an upload's success message.
    setDraftPersistenceFailed(!saved);
  }, [
    draftStorageKey,
    docCode,
    batchId,
    pdfPage,
    printedPage,
    startQuestionNum,
    skillId,
    defaultDifficulty,
    defaultCorrectIndex,
    text,
    activePdfMeta,
    pendingResumePdf,
    storage,
  ]);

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
      onSetUploadStatus(
        `تم استئناف قائمة الدفعة؛ أعد اختيار نفس ملف PDF (${savedDraft.sourcePdfName || savedDraft.sourcePdfSha256.slice(0, 10)}…) لمواصلة القص من صفحة ${savedDraft.pdfPage || 1} دون إعادة رفعه.`,
      );
    } else {
      setPendingResumePdf(null);
    }
    setSavedDraft(null);
    onResumed?.();
  }

  function discardSavedDraft() {
    removeSavedImportDraft(draftStorageKey, storage);
    setSavedDraft(null);
    setPendingResumePdf(null);
  }

  return {
    batchId,
    setBatchId,
    text,
    setText,
    draftPersistenceFailed,
    docCode,
    setDocCode,
    pdfPage,
    setPdfPage,
    printedPage,
    setPrintedPage,
    startQuestionNum,
    setStartQuestionNum,
    skillId,
    setSkillId,
    defaultDifficulty,
    setDefaultDifficulty,
    defaultCorrectIndex,
    setDefaultCorrectIndex,
    activePdfMeta,
    setActivePdfMeta,
    pendingResumePdf,
    setPendingResumePdf,
    sourceArchiveCacheRef,
    savedDraft,
    resumeSavedDraft,
    discardSavedDraft,
  };
}
