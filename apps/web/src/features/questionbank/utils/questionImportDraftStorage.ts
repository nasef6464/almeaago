import { isImportDraftWithinBytes } from './questionImportDraftLimits.ts';

export interface SavedImportDraft {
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

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readSavedImportDraft(
  draftStorageKey: string,
  storage: StorageLike | null = getDefaultStorage(),
): SavedImportDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(draftStorageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedImportDraft;
    const hasPdfResume = /^[a-f0-9]{64}$/i.test(parsed?.sourcePdfSha256 || '')
      && Number.isInteger(parsed?.pdfPageCount) && (parsed.pdfPageCount ?? 0) >= 1 && (parsed.pdfPageCount ?? 0) <= 200
      && Number.isInteger(parsed.pdfPage) && parsed.pdfPage >= 1 && parsed.pdfPage <= (parsed.pdfPageCount ?? 0);
    if (parsed && typeof parsed.text === 'string' && (parsed.text.trim() !== '[]' || parsed.batchId || hasPdfResume)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeSavedImportDraft(
  draftStorageKey: string,
  payload: SavedImportDraft,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage || !isImportDraftWithinBytes(payload.text)) return false;
  try {
    storage.setItem(draftStorageKey, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function removeSavedImportDraft(
  draftStorageKey: string,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(draftStorageKey);
  } catch {
    // Ignore storage removal errors
  }
}
