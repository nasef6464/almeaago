import katex from 'katex';
import { splitMathSegments, type QuestionMathDirection } from './questionMath.ts';
import { isRtlLatexSupported } from './rtlMath/arabicRtlMath.ts';

export type MathAuthoringWarning = 'invalid_tex' | 'unsupported_rtl' | 'unclosed_delimiter' | 'limit';

const MAX_FIELD_LENGTH = 20000;
const MAX_EXPRESSIONS = 30;
const MAX_EXPRESSION_LENGTH = 2000;

// These are the escaped characters emitted by the existing question rich-text
// pipeline. Decode only once, only inside an explicit formula, not whole HTML.
function mathEntities(value: string): string {
  return value.replace(/&(?:amp|lt|gt|apos|#0*39|#[xX]0*27);/g, (entity) => {
    if (entity === '&amp;') return '&';
    if (entity === '&lt;') return '<';
    if (entity === '&gt;') return '>';
    return "'";
  });
}

function hasUnclosedDelimiter(text: string): boolean {
  // Currency and standalone dollar signs are not necessarily math. Flag an
  // unmatched single dollar only when it clearly introduces TeX/math syntax.
  return /(?<!\\)\$\$|(?<!\\)\\[()[\]]|(?<!\\)\$(?=\s*(?:\\[A-Za-z]|[\p{L}\p{N}]+[\^_={}+*\/=<>-]))/u.test(text);
}

/**
 * Advisory syntax check, not an academic answer validator. The display tokenizer
 * retains ordinary Unicode content as-is. KaTeX validates only delimited
 * author-supplied expressions; unsupported syntax is a warning, never a rewrite.
 * Bound work because this runs on the user's browser before saving a draft.
 */
export function lintQuestionMathText(value: string, mathDirection: QuestionMathDirection = 'ltr'): MathAuthoringWarning[] {
  if (value.length > MAX_FIELD_LENGTH) return ['limit'];
  const segments = splitMathSegments(value);
  const formulae = segments.filter(segment => segment.kind === 'math');
  if (formulae.length > MAX_EXPRESSIONS || formulae.some(segment => segment.value.length > MAX_EXPRESSION_LENGTH)) {
    return ['limit'];
  }
  const warnings = new Set<MathAuthoringWarning>();
  for (const segment of segments) {
    if (segment.kind !== 'math') {
      if (hasUnclosedDelimiter(segment.value)) warnings.add('unclosed_delimiter');
      continue;
    }
    const latex = mathEntities(segment.value);
    if (mathDirection === 'rtl' && isRtlLatexSupported(latex)) continue;
    try {
      katex.renderToString(latex, {
        displayMode: segment.display,
        throwOnError: true,
        trust: false,
        strict: false,
        maxExpand: 100,
        maxSize: 10,
        output: 'mathml',
      });
      if (mathDirection === 'rtl') warnings.add('unsupported_rtl');
    } catch {
      warnings.add('invalid_tex');
    }
  }
  return [...warnings];
}

export interface MathAuthoringField {
  label: string;
  value: string;
  mathDirection?: QuestionMathDirection;
}
export interface MathAuthoringFieldWarning {
  label: string;
  warning: MathAuthoringWarning;
}

/** A second whole-action budget: a 100-question import must never render tens
 * of thousands of formulae during one click. Surface incomplete checks. */
export function lintQuestionMathFields(fields: readonly MathAuthoringField[]): MathAuthoringFieldWarning[] {
  const found: MathAuthoringFieldWarning[] = [];
  let expressions = 0;
  let bytes = 0;
  for (const field of fields) {
    if (!field.value.includes('$') && !/\\[()[\]]/.test(field.value)) continue;
    if (field.value.length > MAX_FIELD_LENGTH) {
      found.push({ label: field.label, warning: 'limit' });
    } else {
      bytes += field.value.length;
      expressions += splitMathSegments(field.value).filter(segment => segment.kind === 'math').length;
      if (expressions > 120 || bytes > 48000 || found.length >= 30) {
        found.push({ label: 'باقي المحتوى', warning: 'limit' });
        break;
      }
      for (const warning of lintQuestionMathText(field.value, field.mathDirection)) found.push({label: field.label, warning});
    }
    if (found.length >= 30) {
      found.push({label:'باقي المحتوى',warning:'limit'});
      break;
    }
  }
  return found;
}
