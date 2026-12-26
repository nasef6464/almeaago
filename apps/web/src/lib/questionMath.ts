export type QuestionMathDirection = 'ltr' | 'rtl';

export type QuestionTextSegment =
  | { kind: 'text'; value: string }
  | { kind: 'ltr-sequence'; value: string }
  | { kind: 'math'; value: string; display: boolean; raw: string };

const RTL_DIGIT = String.raw`[0-9\u0660-\u0669\u06F0-\u06F9]`;
const STARTS_WITH_DIGIT = new RegExp(`^${RTL_DIGIT}`, 'u');
const WORD_CHARACTER = String.raw`\p{L}\p{M}\p{N}_`;
const NUMERIC_JOINER = String.raw`/\u066B\u066C`;
const HORIZONTAL_SPACE = /[\p{Zs}\t]/u;

function slashFractionPattern(digit: string): string {
  // The boundaries use all Unicode numbers even in LTR mode. Otherwise the
  // ASCII tail of a mixed digit run (e.g. ٥2/3) becomes a different fraction.
  const start = `(?<![${WORD_CHARACTER}${NUMERIC_JOINER}.])`;
  const end = String.raw`(?![${WORD_CHARACTER}${NUMERIC_JOINER}]|\.\p{N})`;
  return `${start}(?<numerator>${digit}{1,3})/(?<denominator>${digit}{1,3})${end}`;
}

// Only a simple adjacent atom is inferred. Grouped or scripted radicands
// require explicit LaTeX, so their scope is not guessed by this tokenizer.
const RADICAND = String.raw`${RTL_DIGIT}+|[A-Za-z]|[\u0621-\u063A\u0641-\u064A][\u064B-\u065F]*`;
const BARE_RADICAL = String.raw`(?<![${WORD_CHARACTER}√])√(?<radicand>${RADICAND})(?![${WORD_CHARACTER}${NUMERIC_JOINER}^]|\.\p{N}|[\p{Zs}\t]+/)`;
const LATIN_ARROW_SEQUENCE = String.raw`(?<![${WORD_CHARACTER}→])(?<sequence>[A-Za-z](?:[ \t]*→[ \t]*[A-Za-z])+)`;
const ISOLATED_LATIN_ARROW_SEQUENCE = /^([ \t]*)(\u2066[A-Za-z]\u2069(?:[ \t]*→[ \t]*\u2066[A-Za-z]\u2069)+)([ \t]*)$/u;
const LTR_PLAIN_NOTATION = new RegExp(`${slashFractionPattern(String.raw`\d`)}|${LATIN_ARROW_SEQUENCE}`, 'gu');
const RTL_PLAIN_NOTATION = new RegExp(`${slashFractionPattern(RTL_DIGIT)}|${BARE_RADICAL}|${LATIN_ARROW_SEQUENCE}`, 'gu');
const SEQUENCE_END = new RegExp(String.raw`^(?:[${WORD_CHARACTER}]|[ \t]*→)`, 'u');
const SINGLE_DIGIT_FAMILY = /^(?:[0-9]+|[\u0660-\u0669]+|[\u06F0-\u06F9]+)$/;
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

function followsBareRadical(text: string, offset: number): boolean {
  let index = offset - 1;
  while (index >= 0 && HORIZONTAL_SPACE.test(text[index])) index -= 1;
  return text[index] === '√';
}

function withPlainNotation(text: string, direction: QuestionMathDirection): QuestionTextSegment[] {
  const pattern = direction === 'rtl' ? RTL_PLAIN_NOTATION : LTR_PLAIN_NOTATION;
  const segments: QuestionTextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const { numerator, denominator, radicand, sequence } = match.groups ?? {};
    const raw = match[0];
    const end = match.index + raw.length;
    // Consume a candidate once, even if it ends inside a word or incomplete
    // chain. Letting the regex retry every suffix makes long chains costly.
    if (sequence && SEQUENCE_END.test(text.slice(end))) continue;
    // Do not render part of a slash expression when a bare radical makes the
    // scope unclear, or infer a fraction from mixed digit families.
    if (numerator && denominator && (
      followsBareRadical(text, match.index) || !SINGLE_DIGIT_FAMILY.test(numerator + denominator)
    )) continue;
    if (radicand && STARTS_WITH_DIGIT.test(radicand) && !SINGLE_DIGIT_FAMILY.test(radicand)) continue;
    if (match.index > last) segments.push({ kind: 'text', value: text.slice(last, match.index) });
    if (sequence) {
      segments.push({ kind: 'ltr-sequence', value: sequence });
    } else {
      const value = radicand ? `\\sqrt{${radicand}}` : `\\frac{${numerator}}{${denominator}}`;
      segments.push({ kind: 'math', value, display: false, raw });
    }
    last = end;
  }
  if (last < text.length) segments.push({ kind: 'text', value: text.slice(last) });
  return segments;
}

/** Explicit LaTeX takes precedence over plain notation in the same text node. */
export function splitQuestionText(text: string, direction: QuestionMathDirection = 'ltr'): QuestionTextSegment[] {
  // Some stored choices isolate each label individually. Group only a whole
  // text node matching that format; leave controls in other text untouched.
  const isolated = ISOLATED_LATIN_ARROW_SEQUENCE.exec(text);
  if (isolated && isolated[0] === text) {
    const [, leading, chain, trailing] = isolated;
    const segments: QuestionTextSegment[] = [];
    if (leading) segments.push({ kind: 'text', value: leading });
    segments.push({ kind: 'ltr-sequence', value: chain.replace(/[\u2066\u2069]/gu, '') });
    if (trailing) segments.push({ kind: 'text', value: trailing });
    return segments;
  }
  const segments: QuestionTextSegment[] = [];
  for (const segment of splitMathSegments(text)) {
    if (segment.kind === 'text') segments.push(...withPlainNotation(segment.value, direction));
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
