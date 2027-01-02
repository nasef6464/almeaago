// Draft persistence for the public barcode assessment. Answers and the
// participant identity fields live in sessionStorage keyed by session code +
// attempt id, so a page refresh (same tab) restores the in-progress sitting
// while a new attempt or a closed tab starts clean. Nothing here is sent
// anywhere; submission still goes through the server contract, and the draft
// is cleared after a successful submit.
export interface PublicBarcodeDraft {
  answers: Record<string, number>;
  name: string;
  school: string;
  classroom: string;
  contact: string;
  // Original sitting start, so timeSpentSeconds survives a refresh too.
  startedAtMs: number;
}

interface DraftQuestion {
  id: string;
  options: Array<{ index: number }>;
}

type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const MAX_FIELD_LENGTH = 500;

export function publicBarcodeDraftKey(code: string, attemptId: string): string {
  return `almeaa:public-draft:${JSON.stringify([code, attemptId])}`;
}

function cleanField(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, MAX_FIELD_LENGTH) : '';
}

export function parsePublicBarcodeDraft(
  raw: string | null,
  questions: readonly DraftQuestion[],
): PublicBarcodeDraft | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const row = parsed as Record<string, unknown>;
  const validOptions = new Map(
    questions.map((question) => [question.id, new Set(question.options.map((option) => option.index))]),
  );
  const answers: Record<string, number> = {};
  if (row.answers && typeof row.answers === 'object' && !Array.isArray(row.answers)) {
    for (const [questionId, selected] of Object.entries(row.answers as Record<string, unknown>)) {
      if (typeof selected === 'number' && Number.isInteger(selected) &&
          validOptions.get(questionId)?.has(selected)) {
        answers[questionId] = selected;
      }
    }
  }
  const draft: PublicBarcodeDraft = {
    answers,
    name: cleanField(row.name),
    school: cleanField(row.school),
    classroom: cleanField(row.classroom),
    contact: cleanField(row.contact),
    startedAtMs: typeof row.startedAtMs === 'number' && Number.isFinite(row.startedAtMs) && row.startedAtMs > 0
      ? Math.floor(row.startedAtMs)
      : 0,
  };
  if (Object.keys(answers).length === 0 && !draft.name && !draft.school &&
      !draft.classroom && !draft.contact) {
    return null;
  }
  return draft;
}

export function readPublicBarcodeDraft(
  storage: DraftStorage,
  code: string,
  attemptId: string,
  questions: readonly DraftQuestion[],
): PublicBarcodeDraft | null {
  try {
    return parsePublicBarcodeDraft(storage.getItem(publicBarcodeDraftKey(code, attemptId)), questions);
  } catch {
    return null;
  }
}

export function writePublicBarcodeDraft(
  storage: DraftStorage,
  code: string,
  attemptId: string,
  draft: PublicBarcodeDraft,
): void {
  try {
    storage.setItem(publicBarcodeDraftKey(code, attemptId), JSON.stringify(draft));
  } catch {
    // Storage may be unavailable (private mode/quota); the attempt continues
    // in memory exactly as before this draft existed.
  }
}

export function clearPublicBarcodeDraft(
  storage: DraftStorage,
  code: string,
  attemptId: string,
): void {
  try {
    storage.removeItem(publicBarcodeDraftKey(code, attemptId));
  } catch {
    // Best effort only; a stale draft is scoped to this attempt id.
  }
}
