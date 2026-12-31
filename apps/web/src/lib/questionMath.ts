export type QuestionMathDirection = 'ltr' | 'rtl';

export type QuestionTextSegment =
  | { kind: 'text'; value: string }
  | { kind: 'ltr-sequence'; value: string }
  | { kind: 'ltr-notation'; value: string }
  | { kind: 'repeating-decimal'; value: string }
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
  const end = String.raw`(?![${WORD_CHARACTER}${NUMERIC_JOINER}]|\.\p{N}|[\p{Zs}\t]*[\^_])`;
  return `${start}(?<numerator>${digit}{1,3})/(?<denominator>${digit}{1,3})${end}`;
}

// Only a simple adjacent atom is inferred. Grouped or scripted radicands
// require explicit LaTeX, so their scope is not guessed by this tokenizer.
const RADICAND = String.raw`${RTL_DIGIT}+|[A-Za-z]|[\u0621-\u063A\u0641-\u064A][\u064B-\u065F]*`;
const BARE_RADICAL = String.raw`(?<![${WORD_CHARACTER}√])√(?<radicand>${RADICAND})(?![${WORD_CHARACTER}${NUMERIC_JOINER}^]|\.\p{N}|[\p{Zs}\t]+/)`;
const LATIN_ARROW_SEQUENCE = String.raw`(?<![${WORD_CHARACTER}→])(?<sequence>[A-Za-z](?:[ \t]*→[ \t]*[A-Za-z])+)`;
const ISOLATED_LATIN_ARROW_SEQUENCE = /^([ \t]*)(\u2066[A-Za-z]\u2069(?:[ \t]*→[ \t]*\u2066[A-Za-z]\u2069)+)([ \t]*)$/u;
// In LTR math mode, isolate only complete simple comparisons and signed
// numeric literals. Arabic prose remains RTL; an explicit math direction
// is not a licence to reverse comparison signs or reorder numeric atoms.
const PLAIN_NUMBER = String.raw`[-−]?${RTL_DIGIT}+(?:[.,٫]${RTL_DIGIT}+)?`;
const COMPARE_ATOM = String.raw`(?:${PLAIN_NUMBER}|[A-Za-z]|[\u0621-\u063A\u0641-\u064A])`;
const PLAIN_START = `(?<![${WORD_CHARACTER}${NUMERIC_JOINER}.+−*/√^-])`;
const PLAIN_END = String.raw`(?![${WORD_CHARACTER}${NUMERIC_JOINER}+−*/√^-]|[.,]\p{N})`;
const LTR_COMPARISON = String.raw`${PLAIN_START}(?<comparison>${COMPARE_ATOM}(?:[ \t]*[<>≤≥][ \t]*${COMPARE_ATOM})+)${PLAIN_END}`;
const LTR_SIGNED_NUMBER = String.raw`${PLAIN_START}(?<signed>[-−]${RTL_DIGIT}+(?:[.,٫]${RTL_DIGIT}+)?)${PLAIN_END}`;
const REPEATING_DECIMAL = String.raw`${PLAIN_START}(?<repeating>[-−]?${RTL_DIGIT}+[.,٫]${RTL_DIGIT}*(?:${RTL_DIGIT}\u0305)+${RTL_DIGIT}*)${PLAIN_END}`;
// A keyboard power is inferred for display only when its base and integer
// exponent are isolated. No arithmetic expression or stored TeX is rewritten.
const POWER_INTEGER = String.raw`[-−+]?${RTL_DIGIT}{1,12}`;
const BARE_POWER = String.raw`${PLAIN_START}(?<![.,٫])(?<powerBase>${RTL_DIGIT}{1,12}|[A-Za-z]|[\u0621-\u063A\u0641-\u064A])[ \t]*\^[ \t]*(?<powerExponent>${POWER_INTEGER}|\(${POWER_INTEGER}\)|\{${POWER_INTEGER}\})${PLAIN_END}`;
const LTR_PLAIN_NOTATION = new RegExp(`${BARE_POWER}|${REPEATING_DECIMAL}|${LTR_COMPARISON}|${LTR_SIGNED_NUMBER}|${slashFractionPattern(String.raw`\d`)}|${LATIN_ARROW_SEQUENCE}`, 'gu');
const RTL_PLAIN_NOTATION = new RegExp(`${BARE_POWER}|${REPEATING_DECIMAL}|${slashFractionPattern(RTL_DIGIT)}|${BARE_RADICAL}|${LATIN_ARROW_SEQUENCE}`, 'gu');
const SEQUENCE_END = new RegExp(String.raw`^(?:[${WORD_CHARACTER}]|[ \t]*→)`, 'u');
const SINGLE_DIGIT_FAMILY = /^(?:[0-9]+|[\u0660-\u0669]+|[\u06F0-\u06F9]+)$/;

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) backslashes++;
  return backslashes % 2 === 1;
}

function findUnescapedDelimiter(text: string, delimiter: string, from: number, allowNewline: boolean): number {
  for (let i = from; i <= text.length - delimiter.length; i++) {
    if (!allowNewline && text[i] === '\n') return -1;
    if (text.startsWith(delimiter, i) && !isEscaped(text, i)) {
      return i;
    }
  }
  return -1;
}

/** Tokenizes one text node only. HTML never enters this function. */
export function splitMathSegments(text: string): QuestionTextSegment[] {
  const segments: QuestionTextSegment[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const prev = segments[segments.length - 1];
    if (prev && prev.kind === 'text') prev.value += value;
    else segments.push({ kind: 'text', value });
  };

  let cursor = 0;
  while (cursor < text.length) {
    if (text[cursor] === '$' && !isEscaped(text, cursor)) {
      if (text[cursor + 1] === '$') {
        // Leave an extra leading `$` (e.g. `$$$x$$$`) as literal text instead of capturing `$x`.
        if (text[cursor + 2] === '$') {
          pushText('$');
          cursor += 1;
          continue;
        }
        const close = findUnescapedDelimiter(text, '$$', cursor + 2, true);
        if (close > cursor + 2) {
          const raw = text.slice(cursor, close + 2);
          const value = text.slice(cursor + 2, close).trim();
          segments.push(value ? { kind: 'math', value, display: true, raw } : { kind: 'text', value: raw });
          cursor = close + 2;
          continue;
        }
      } else {
        const close = findUnescapedDelimiter(text, '$', cursor + 1, false);
        if (close > cursor + 1) {
          const raw = text.slice(cursor, close + 1);
          const value = text.slice(cursor + 1, close).trim();
          segments.push(value ? { kind: 'math', value, display: false, raw } : { kind: 'text', value: raw });
          cursor = close + 1;
          continue;
        }
      }
    } else if (text[cursor] === '\\' && !isEscaped(text, cursor)) {
      if (text[cursor + 1] === '[') {
        const close = findUnescapedDelimiter(text, '\\]', cursor + 2, true);
        if (close > cursor + 2) {
          const raw = text.slice(cursor, close + 2);
          const value = text.slice(cursor + 2, close).trim();
          segments.push(value ? { kind: 'math', value, display: true, raw } : { kind: 'text', value: raw });
          cursor = close + 2;
          continue;
        }
      } else if (text[cursor + 1] === '(') {
        const close = findUnescapedDelimiter(text, '\\)', cursor + 2, true);
        if (close > cursor + 2) {
          const raw = text.slice(cursor, close + 2);
          const value = text.slice(cursor + 2, close).trim();
          segments.push(value ? { kind: 'math', value, display: false, raw } : { kind: 'text', value: raw });
          cursor = close + 2;
          continue;
        }
      }
    }
    pushText(text[cursor]);
    cursor += 1;
  }
  return segments;
}

function followsIncompleteAttachment(text: string, offset: number): boolean {
  let index = offset - 1;
  while (index >= 0 && HORIZONTAL_SPACE.test(text[index])) index -= 1;
  return text[index] === '√' || text[index] === '^' || text[index] === '_';
}

const ADJACENT_MATH_OPERATOR = /[\p{Sm}^_*\/−%°-]/u;

function hasAdjacentMathOperator(text: string, offset: number, step: -1 | 1): boolean {
  for (let i = offset; i >= 0 && i < text.length; i += step) {
    if (!HORIZONTAL_SPACE.test(text[i])) return ADJACENT_MATH_OPERATOR.test(text[i]);
  }
  return false;
}

// Inspect only the adjacent whitespace and first token, never rescan an
// entire prefix per match. A single nearby Latin variable can be a unit.
function hasAdjacentNumericFactor(text:string,offset:number,step:-1|1):boolean {
  if(!HORIZONTAL_SPACE.test(text[offset]??''))return false;
  let index=offset;
  while(HORIZONTAL_SPACE.test(text[index]??''))index+=step;
  if(/\p{Nd}/u.test(text[index]??''))return true;
  return step===1 && /[A-Za-z]/.test(text[index]??'') && !/[\p{L}\p{M}\p{N}_]/u.test(text[index+1]??'');
}

function withPlainNotation(text: string, direction: QuestionMathDirection): QuestionTextSegment[] {
  // A single comparison choice names a glyph; there are no operands to reorder.
  const lone = /^([ \t]*)([<>≤≥])([ \t]*)$/u.exec(text);
  if (lone) return [{ kind: 'text', value: lone[1] }, { kind: 'ltr-notation', value: lone[2] }, { kind: 'text', value: lone[3] }].filter(segment => segment.value) as QuestionTextSegment[];
  const pattern = direction === 'rtl' ? RTL_PLAIN_NOTATION : LTR_PLAIN_NOTATION;
  const hasRawCommand=text.includes('\\');
  const segments: QuestionTextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const { numerator, denominator, radicand, sequence, comparison, signed, repeating, powerBase, powerExponent } = match.groups ?? {};
    const raw = match[0];
    const end = match.index + raw.length;
    // Consume a candidate once, even if it ends inside a word or incomplete
    // chain. Letting the regex retry every suffix makes long chains costly.
    if (sequence && SEQUENCE_END.test(text.slice(end))) continue;
    // Do not render part of a slash expression when a bare radical makes the
    // scope unclear, or infer a fraction from mixed digit families.
    if (numerator && denominator && (
      followsIncompleteAttachment(text, match.index) || !SINGLE_DIGIT_FAMILY.test(numerator + denominator)
    )) continue;
    if (radicand && STARTS_WITH_DIGIT.test(radicand) && !SINGLE_DIGIT_FAMILY.test(radicand)) continue;
    // Avoid formatting a fragment of a larger arithmetic expression.
    if ((comparison || signed || repeating || powerBase) &&
        (hasAdjacentMathOperator(text, match.index - 1, -1) || hasAdjacentMathOperator(text, end, 1))) continue;
    if (powerBase && powerExponent) {
      const exponentDigits=powerExponent.replace(/^[({]|[)}]$/g,'').replace(/^[-−+]/,'');
      if ((STARTS_WITH_DIGIT.test(powerBase)&&!SINGLE_DIGIT_FAMILY.test(powerBase))||!SINGLE_DIGIT_FAMILY.test(exponentDigits)) continue;
      // Do not infer a power in undelimited raw commands, measured units,
      // adjacent numeric factors, or an implicit product with a lone variable.
      if (hasRawCommand || (!STARTS_WITH_DIGIT.test(powerBase)&&hasAdjacentNumericFactor(text,match.index-1,-1)) ||
          hasAdjacentNumericFactor(text,end,1)) continue;
    }
    if (match.index > last) segments.push({ kind: 'text', value: text.slice(last, match.index) });
    if (powerBase && powerExponent) {
      const exponent=powerExponent.replace(/^[({]|[)}]$/g,'');
      segments.push({kind:'math',value:`${powerBase}^{${exponent}}`,display:false,raw});
    } else if (comparison || signed || repeating) {
      segments.push({ kind: repeating ? 'repeating-decimal' : 'ltr-notation', value: raw });
    } else if (sequence) {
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

// TeX consumes one token after
// bare ^, _ or \sqrt; a following adjacent digit can be a separate atom.
// Braces can express either intended meaning without changing valid notation.
// This is deliberately not a TeX parser: do not infer adjacent letters,
// expand macros, inspect literal text/mhchem arguments or require braces for
// valid single-digit scripts, radicals or the two-argument \frac shorthand.
const LITERAL_ARGUMENT_COMMANDS = new Set([
  'ce', 'pu', 'text', 'textnormal', 'textup', 'textmd', 'textsf', 'textit',
  'textsl', 'textbf', 'texttt', 'textsc', 'textrm', 'textsuperscript',
  'textsubscript', 'mbox', 'hbox', 'fbox', 'operatorname',
]);

function afterComment(source: string, index: number): number {
  const end = source.indexOf('\n', index + 1);
  return end === -1 ? source.length : end + 1;
}

function afterTrivia(source: string, index: number): number {
  while (index < source.length) {
    if (/\s/.test(source[index])) index++;
    else if (source[index] === '%') index = afterComment(source, index);
    else break;
  }
  return index;
}

/** Skip an optional root index or a literal braced argument. Braces inside
 * the optional index do not end it. The caller retains renderer syntax checks. */
function afterGroup(source: string, start: number, close: '}' | ']'): number {
  let braces = close === '}' ? 1 : 0;
  for (let i = start + 1; i < source.length; i++) {
    if (source[i] === '\\') { i++; continue; }
    if (source[i] === '%') { i = afterComment(source, i) - 1; continue; }
    if (source[i] === '{') braces++;
    else if (source[i] === '}') {
      if (--braces === 0 && close === '}') return i + 1;
    } else if (source[i] === ']' && close === ']' && braces === 0) return i + 1;
  }
  return source.length;
}

export function inspectUnbracedArguments(source: string): { signedScript:boolean; numericArgument:boolean } {
  const result={signedScript:false,numericArgument:false};
  const multipleNumeric=/\p{Nd}(?:\p{Nd}|[.٫]\p{Nd})/uy;
  const sign=/[+\-−±∓]|\\(?:pm|mp)(?![A-Za-z])/uy;
  const magnitude=/[\p{N}\p{L}]/uy;
  const control=/\\([A-Za-z]+|[\s\S])/y;
  const startsWithMultipleNumericTokens=(index:number)=>{multipleNumeric.lastIndex=index;return multipleNumeric.test(source);};
  const hasSignedMagnitude=(index:number)=>{
    sign.lastIndex=index;
    if(!sign.test(source))return false;
    magnitude.lastIndex=afterTrivia(source,sign.lastIndex);
    return magnitude.test(source);
  };
  for (let i = 0; i < source.length;) {
    if (source[i] === '%') { i = afterComment(source, i); continue; }
    if (source[i] === '^' || source[i] === '_') {
      const operand=afterTrivia(source,i+1);
      if(startsWithMultipleNumericTokens(operand))result.numericArgument=true;
      if(hasSignedMagnitude(operand))result.signedScript=true;
      i++;
      continue;
    }
    if (source[i] !== '\\') { i++; continue; }
    control.lastIndex=i;
    const command=control.exec(source);
    if (!command) break;
    i += command[0].length;
    const name = command[1];
    if (name === 'verb') {
      if (source[i] === '*') i++;
      const delimiter = source[i++];
      const end = delimiter ? source.indexOf(delimiter, i) : -1;
      i = end < 0 ? source.length : end + 1;
    } else if (LITERAL_ARGUMENT_COMMANDS.has(name)) {
      if (name === 'operatorname' && source[i] === '*') i++;
      const start = afterTrivia(source, i);
      if (source[start] === '{') i = afterGroup(source, start, '}');
    } else if (name === 'sqrt') {
      let operand = afterTrivia(source, i);
      if (source[operand] === '[') operand = afterTrivia(source, afterGroup(source, operand, ']'));
      if(startsWithMultipleNumericTokens(operand))result.numericArgument=true;
    }
  }
  return result;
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
 * brackets, and quotes round-trip without double escaping. Incomplete
 * one-letter comparisons are protected outside math; real markup remains
 * under the existing DOMPurify boundary.
 */
export function protectLatexForHtmlSanitizer(value: string): string {
  if (!value) return '';
  return protectPlainQuestionComparisons(splitMathSegments(value)
    .map((segment) =>
      segment.kind === 'math'
        ? segment.raw.replace(/[<>]/g, escapeMathChar).replace(/&(?!amp;|lt;|gt;|apos;|quot;|QUOT;|#0*39;|#[xX]0*27;|#0*34;|#[xX]0*22;)/g, '&amp;')
        : segment.value,
    )
    .join(''));
}

// Keep genuine tags (including quoted attributes) at the existing DOMPurify
// boundary. Only protect an incomplete one-letter tag-shaped comparison.
// Ambiguous HTML-shaped expressions (a<b > c) require explicit math delimiters.
function completeQuestionTagEnd(value: string, start: number): number {
  if (!/[A-Za-z/!?]/.test(value[start + 1] ?? '')) return -1;
  if (value.startsWith('<!--', start)) {
    const end = value.indexOf('-->', start + 4);
    return end < 0 ? -1 : end + 3;
  }
  if (/[A-Za-z]/.test(value[start + 1]) && /[,.;'"\)\]\}+-]/.test(value[start + 2] ?? '')) return -1;
  let quote = '';
  for (let i = start + 2; i < value.length; i += 1) {
    const ch = value[i];
    if (quote) { if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '<') return -1;
    if (ch === '>') return i + 1;
  }
  return quote ? value.length : -1;
}

// Walk backwards by Unicode codepoint, including mathematical italic letters,
// and skip whitespace immediately before an otherwise incomplete comparison.
function previousNonSpaceCodepoint(value: string, end: number): string {
  while (end > 0) {
    const last = value.charCodeAt(end - 1);
    const start = last >= 0xdc00 && last <= 0xdfff && end > 1 &&
      value.charCodeAt(end - 2) >= 0xd800 && value.charCodeAt(end - 2) <= 0xdbff ? end - 2 : end - 1;
    const codepoint = value.slice(start, end);
    if (!/\p{White_Space}/u.test(codepoint)) return codepoint;
    end = start;
  }
  return '';
}

function protectPlainQuestionComparisons(value: string): string {
  let out = '';
  for (let i = 0; i < value.length;) {
    if (value[i] !== '<') { out += value[i++]; continue; }
    const end = completeQuestionTagEnd(value, i);
    if (end >= 0) { out += value.slice(i, end); i = end; continue; }
    const next = value.codePointAt(i + 2);
    const after = next === undefined ? '' : String.fromCodePoint(next);
    const modifier = /[⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉⁺⁻⁼⁽⁾₊₋₌₍₎′″‴⁗]/u.test(after);
    if (/[\p{L}\p{N})\]}]/u.test(previousNonSpaceCodepoint(value, i)) &&
        /[A-Za-z]/.test(value[i + 1] ?? '') &&
        (modifier || !/[\p{L}\p{N}\p{M}_]/u.test(after))) {
      out += '&lt;'; i += 1; continue;
    }
    out += value[i++];
  }
  return out;
}


// Authoring fields can display ordinary human-readable comparisons and quotes
// without converting arbitrary stored HTML back into executable markup.
// Existing rich HTML and escaped tag-shaped literals remain source text.
export function editableQuestionSource(value?: string | null): string {
  if (!value) return '';
  if (/<[A-Za-z/!?]/.test(value)) return value;
  const simpleEntities = /&(?:lt|gt|apos|quot|QUOT|#0*39|#[xX]0*27|#0*34|#[xX]0*22);/g;
  const decode = (text: string) => text.replace(simpleEntities, entity => {
    if (entity === '&lt;') return '<';
    if (entity === '&gt;') return '>';
    if (entity === '&apos;' || /^&#(?:0*39|[xX]0*27);$/.test(entity)) return "'";
    return '"';
  });
  return splitMathSegments(value).map(segment => {
    if (segment.kind === 'math') return decode(segment.raw).replace(/&amp;(?!#(?:[xX][0-9a-fA-F]+|[0-9]+);|[A-Za-z]+;)/g, '&');
    const decoded = decode(segment.value);
    return /<[A-Za-z/!?]/.test(protectPlainQuestionComparisons(decoded)) ? segment.value : decoded;
  }).join('');
}

/** Explicit per-expression direction. A platform marker is accepted only as
 * one complete, balanced outer group, never as an arbitrary nested macro.
 * Chemistry/unit-only expressions use their conventional Latin notation. */
export function resolveFormulaNotation(value:string,defaultDirection:QuestionMathDirection):{latex:string;direction:QuestionMathDirection;explicit:boolean}|null {
  const source=value.trim();
  const marker=/^\\almeaa(LTR|RTL)\{/.exec(source);
  if(!marker){
    if(/\\almeaa(?:LTR|RTL)\b/.test(source))return null;
    const science=/^\\(?:ce|pu)\{/.test(source);
    return {latex:source,direction:science?'ltr':defaultDirection,explicit:false};
  }
  let depth=1;
  const start=marker[0].length;
  for(let i=start;i<source.length;i++){
    if(source[i]==='\\'){i++;continue;}
    if(source[i]==='{')depth++;
    else if(source[i]==='}'&&--depth===0){
      if(i!==source.length-1)return null;
      const latex=source.slice(start,i).trim();
      if(!latex||/\\almeaa(?:LTR|RTL)\b/.test(latex))return null;
      return {latex,direction:marker[1]==='RTL'?'rtl':'ltr',explicit:true};
    }
  }
  return null;
}
