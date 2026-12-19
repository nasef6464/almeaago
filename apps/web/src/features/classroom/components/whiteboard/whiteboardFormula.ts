import katex from 'katex';

// Must stay aligned with the Go whiteboard formula limit in
// internal/realtime/application/whiteboard.go (maxWhiteboardFormulaRunes).
export const MAX_WHITEBOARD_FORMULA_LENGTH = 2000;

/**
 * Renders a whiteboard formula only through KaTeX with trust disabled.
 * Returns null when callers must fall back to plain text; never return the
 * untrusted latex string as HTML.
 */
export function renderWhiteboardFormula(latex: unknown): string | null {
  if (typeof latex !== 'string') return null;
  const source = latex.trim();
  if (!source || [...source].length > MAX_WHITEBOARD_FORMULA_LENGTH) return null;
  try {
    return katex.renderToString(source, {
      displayMode: true,
      throwOnError: false,
      trust: false,
    });
  } catch {
    return null;
  }
}
