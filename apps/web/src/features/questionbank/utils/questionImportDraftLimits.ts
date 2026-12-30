export const IMPORT_DRAFT_MAX_BYTES = 5 * 1024 * 1024;
export const IMPORT_DRAFT_MAX_ITEMS = 100;
const IMPORT_DRAFT_MAX_DEPTH = 64;

export function isImportDraftWithinBytes(text: string): boolean {
  // A UTF-16 code unit requires at most three UTF-8 bytes; short drafts
  // can skip encoding and oversized drafts never need an encoded copy.
  return text.length <= IMPORT_DRAFT_MAX_BYTES &&
    (text.length <= IMPORT_DRAFT_MAX_BYTES / 3 || new TextEncoder().encode(text).byteLength <= IMPORT_DRAFT_MAX_BYTES);
}

export function isImportDraftWithinDepth(text: string): boolean {
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i);
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === 92) escaped = true;
      else if (char === 34) quoted = false;
    } else if (char === 34) quoted = true;
    else if (char === 123 || char === 91) {
      if (++depth > IMPORT_DRAFT_MAX_DEPTH) return false;
    } else if (char === 125 || char === 93) depth--;
  }
  // JSON.parse separately verifies grammar. This scan only bounds containers.
  return true;
}
