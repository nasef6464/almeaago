import katex from 'katex';

// Must stay aligned with the Go whiteboard formula limit in
// internal/realtime/application/whiteboard.go (maxWhiteboardFormulaRunes).
export const MAX_WHITEBOARD_FORMULA_LENGTH = 2000;

/**
 * Whiteboard author preview and saved annotation share the same bounded,
 * strictly parsed LTR formula renderer. Keep raw source unchanged.
 * Returns null when callers must fall back to plain text; never return the
 * untrusted latex string as HTML.
 */
export function renderWhiteboardFormula(latex: unknown): string | null {
  if (typeof latex !== 'string') return null;
  if ([...latex].length > MAX_WHITEBOARD_FORMULA_LENGTH) return null;
  const source = latex.trim();
  if (!source) return null;
  try {
    let deniedTrust = false;
    const html = katex.renderToString(source, {
      displayMode: true,
      throwOnError: true,
      trust: () => { deniedTrust = true; return false; },
      strict: false,
      maxExpand: 100,
      maxSize: 10,
      output: 'htmlAndMathml',
    });
    return deniedTrust ? null : html;
  } catch {
    return null;
  }
}
