export type QuestionTextSegment =
  | { kind: 'text'; value: string }
  | { kind: 'math'; value: string; display: boolean; raw: string };

const SLASH_FRACTION_PATTERN = /(?<![\w/.])(\d{1,3})\/(\d{1,3})(?![\w/]|\.\d)/g;
const MATH_PATTERN = /(?<!\\)\$\$([\s\S]+?)(?<!\\)\$\$|(?<!\\)\\\[([\s\S]+?)\\\]|(?<!\\)\\\(([\s\S]+?)\\\)|(?<!\\)\$((?:\\\$|[^$\n])+?)(?<!\\)\$/g;

/** Tokenizes one text node only. HTML never enters this function. */
export function splitMathSegments(text: string): QuestionTextSegment[] {
  const segments: QuestionTextSegment[] = [];
  let last = 0;
  MATH_PATTERN.lastIndex = 0;
  for (let match = MATH_PATTERN.exec(text); match; match = MATH_PATTERN.exec(text)) {
    if (match.index > last) segments.push({ kind: 'text', value: text.slice(last, match.index) });
    const raw = match[0];
    const value = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? '').trim();
    const display = match[1] !== undefined || match[2] !== undefined;
    segments.push(value ? { kind: 'math', value, display, raw } : { kind: 'text', value: raw });
    last = match.index + raw.length;
  }
  if (last < text.length) segments.push({ kind: 'text', value: text.slice(last) });
  return segments;
}

function withSlashFractions(text: string): QuestionTextSegment[] {
  const segments: QuestionTextSegment[] = [];
  let last = 0;
  SLASH_FRACTION_PATTERN.lastIndex = 0;
  for (let match = SLASH_FRACTION_PATTERN.exec(text); match; match = SLASH_FRACTION_PATTERN.exec(text)) {
    if (match.index > last) segments.push({ kind: 'text', value: text.slice(last, match.index) });
    const [, numerator, denominator] = match;
    segments.push({ kind: 'math', value: `\\frac{${numerator}}{${denominator}}`, display: false, raw: match[0] });
    last = match.index + match[0].length;
  }
  if (last < text.length) segments.push({ kind: 'text', value: text.slice(last) });
  return segments;
}

/** Shared tokenizer for explicit LaTeX delimiters and standalone slash fractions. */
export function splitQuestionText(text: string): QuestionTextSegment[] {
  const segments: QuestionTextSegment[] = [];
  for (const segment of splitMathSegments(text)) {
    if (segment.kind === 'text') segments.push(...withSlashFractions(segment.value));
    else segments.push(segment);
  }
  return segments;
}

function escapeMathChar(char: string): string {
  if (char === '&') return '&amp;';
  if (char === '<') return '&lt;';
  if (char === '>') return '&gt;';
  return char;
}

/**
 * Protects LaTeX text from the HTML parser before DOMPurify. Angle brackets and
 * free ampersands inside math delimiters become entities, so `$a<b$`, matrices
 * and plain comparisons survive as text. Already-escaped ampersands, angle
 * brackets, and apostrophes round-trip through the HTML parser without double
 * escaping. Everything outside math is untouched so DOMPurify still strips
 * real markup.
 */
export function protectLatexForHtmlSanitizer(value: string): string {
  if (!value) return '';
  return splitMathSegments(value)
    .map((segment) =>
      segment.kind === 'math'
        ? segment.raw.replace(/[<>]/g, escapeMathChar).replace(/&(?!amp;|lt;|gt;|apos;|#0*39;|#[xX]0*27;)/g, '&amp;')
        : segment.value,
    )
    .join('');
}
