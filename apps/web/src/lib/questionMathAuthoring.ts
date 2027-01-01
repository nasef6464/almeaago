import katex from 'katex';
import 'katex/contrib/mhchem';
import { splitMathSegments, resolveFormulaNotation, inspectUnbracedArguments, type QuestionMathDirection } from './questionMath.ts';
import { isRtlLatexSupported } from './rtlMath/arabicRtlMath.ts';

export type MathAuthoringWarning = 'invalid_tex' | 'unsupported_rtl' | 'ambiguous_tex_argument' | 'unclosed_delimiter' | 'limit';

const MAX_FIELD_LENGTH = 20000;
const MAX_EXPRESSIONS = 30;
const MAX_EXPRESSION_LENGTH = 2000;

// These are the escaped characters emitted by the existing question rich-text
// pipeline. Decode only once, only inside an explicit formula, not whole HTML.
function mathEntities(value: string): string {
  return value.replace(/&(?:amp|lt|gt|apos|quot|QUOT|#0*39|#[xX]0*27|#0*34|#[xX]0*22);/g, (entity) => {
    if (entity === '&amp;') return '&';
    if (entity === '&lt;') return '<';
    if (entity === '&gt;') return '>';
    if (entity === '&quot;' || entity === '&QUOT;' || /^&#(?:0*34|[xX]0*22);$/.test(entity)) return '"';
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
type FormulaMemo = Map<string, MathAuthoringWarning | null>;

// One question, one memo. Never retain user-authored source across requests.
function inspectFormula(latex:string,direction:QuestionMathDirection,display:boolean):MathAuthoringWarning|null {
  if (direction === 'rtl' && isRtlLatexSupported(latex)) return null;
  try {
    let deniedTrust = false;
    katex.renderToString(latex, {
      displayMode: display,
      throwOnError: true,
      // Denied trust commands can produce error-coloured markup without throwing.
      trust: () => { deniedTrust = true; return false; },
      strict: false,
      maxExpand: 100,
      maxSize: 10,
      output: 'mathml',
    });
    if (deniedTrust) return 'invalid_tex';
    const ambiguity=inspectUnbracedArguments(latex);
    if(ambiguity.signedScript)return 'ambiguous_tex_argument';
    if (direction === 'rtl') return 'unsupported_rtl';
    return ambiguity.numericArgument ? 'ambiguous_tex_argument' : null;
  } catch { return 'invalid_tex'; }
}
export function lintQuestionMathText(value: string, mathDirection: QuestionMathDirection = 'ltr', memo:FormulaMemo=new Map()): MathAuthoringWarning[] {
  if (value.length > MAX_FIELD_LENGTH) return ['limit'];
  const segments = splitMathSegments(value);
  const formulae = segments.filter(segment => segment.kind === 'math');
  if (formulae.length > MAX_EXPRESSIONS || formulae.some(segment => segment.value.length > MAX_EXPRESSION_LENGTH)) return ['limit'];
  const warnings = new Set<MathAuthoringWarning>();
  for (const segment of segments) {
    if (segment.kind !== 'math') {
      if (hasUnclosedDelimiter(segment.value)) warnings.add('unclosed_delimiter');
      continue;
    }
    const notation=resolveFormulaNotation(mathEntities(segment.value),mathDirection);
    if(!notation){warnings.add('invalid_tex');continue;}
    const {latex,direction}=notation;
    const key=JSON.stringify([direction,segment.display,latex]);
    let result=memo.get(key);
    if (result===undefined) {
      result=inspectFormula(latex,direction,segment.display);
      memo.set(key,result);
    }
    if(result)warnings.add(result);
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
  const memo:FormulaMemo=new Map();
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
      for (const warning of lintQuestionMathText(field.value, field.mathDirection,memo)) found.push({label: field.label, warning});
    }
    if (found.length >= 30) {
      found.push({label:'باقي المحتوى',warning:'limit'});
      break;
    }
  }
  return found;
}
