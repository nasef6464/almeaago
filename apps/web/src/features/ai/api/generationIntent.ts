// Keep the request identity across a retry/reload until a complete response is
// received. Only the source digest and request UUID are retained in this tab.
interface GenerationIntentInput {
  actorId?: string;
  promptText?: string;
  schoolId?: string;
  pathId?: string;
  subjectId?: string;
  media?: { data: string; mimeType: string };
  file?: File;
}

async function digest(data: ArrayBuffer): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), b => b.toString(16).padStart(2, '0')).join('');
}

export async function generationIntent(input: GenerationIntentInput): Promise<{ id?: string; complete: () => void }> {
  const fallback = { complete: () => {} };
  if (!input.actorId || typeof crypto === 'undefined' || !crypto.subtle || !crypto.randomUUID) return fallback;
  try {
    const mediaHash = input.file ? await digest(await input.file.arrayBuffer())
      : input.media ? await digest(new TextEncoder().encode(input.media.data).buffer) : '';
    const identity = JSON.stringify([
      input.actorId, input.pathId || '', input.subjectId || '', input.schoolId || '',
      (input.promptText || '').trim(), input.file?.type || input.media?.mimeType || '', mediaHash,
    ]);
    const key = 'almeaa:ai-gen:v1:' + await digest(new TextEncoder().encode(identity).buffer);
    const id = sessionStorage.getItem(key) || crypto.randomUUID();
    sessionStorage.setItem(key, id); // Fail closed to legacy server dedupe if storage is unavailable.
    return { id, complete: () => { try { if (sessionStorage.getItem(key) === id) sessionStorage.removeItem(key); } catch { /* existing server request remains safe */ } } };
  } catch {
    return fallback;
  }
}
