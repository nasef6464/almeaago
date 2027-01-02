var modules={};var katexFacade={renderToString:function(latex,options){__loadAlmeaaKatex();return katex.renderToString(latex,options);}};
modules["lib/questionMath.ts"]=(function(){var exports={};var aliases={};var require=(n)=>n==="katex"?katexFacade:n==="katex/contrib/mhchem"?{}:modules[aliases[n]];
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.splitMathSegments = splitMathSegments;
exports.splitQuestionText = splitQuestionText;
exports.inspectUnbracedArguments = inspectUnbracedArguments;
exports.protectLatexForHtmlSanitizer = protectLatexForHtmlSanitizer;
exports.editableQuestionSource = editableQuestionSource;
exports.resolveFormulaNotation = resolveFormulaNotation;
const RTL_DIGIT = String.raw `[0-9\u0660-\u0669\u06F0-\u06F9]`;
const STARTS_WITH_DIGIT = new RegExp(`^${RTL_DIGIT}`, 'u');
const WORD_CHARACTER = String.raw `\p{L}\p{M}\p{N}_`;
const NUMERIC_JOINER = String.raw `/\u066B\u066C`;
const HORIZONTAL_SPACE = /[\p{Zs}\t]/u;
function slashFractionPattern(digit) {
    // The boundaries use all Unicode numbers even in LTR mode. Otherwise the
    // ASCII tail of a mixed digit run (e.g. ٥2/3) becomes a different fraction.
    const start = `(?<![${WORD_CHARACTER}${NUMERIC_JOINER}.])`;
    const end = String.raw `(?![${WORD_CHARACTER}${NUMERIC_JOINER}]|\.\p{N}|[\p{Zs}\t]*[\^_])`;
    return `${start}(?<numerator>${digit}{1,3})/(?<denominator>${digit}{1,3})${end}`;
}
// Only a simple adjacent atom is inferred. Grouped or scripted radicands
// require explicit LaTeX, so their scope is not guessed by this tokenizer.
const RADICAND = String.raw `${RTL_DIGIT}+|[A-Za-z]|[\u0621-\u063A\u0641-\u064A][\u064B-\u065F]*`;
const BARE_RADICAL = String.raw `(?<![${WORD_CHARACTER}√])√(?<radicand>${RADICAND})(?![${WORD_CHARACTER}${NUMERIC_JOINER}^]|\.\p{N}|[\p{Zs}\t]+/)`;
const LATIN_ARROW_SEQUENCE = String.raw `(?<![${WORD_CHARACTER}→])(?<sequence>[A-Za-z](?:[ \t]*→[ \t]*[A-Za-z])+)`;
const ISOLATED_LATIN_ARROW_SEQUENCE = /^([ \t]*)(\u2066[A-Za-z]\u2069(?:[ \t]*→[ \t]*\u2066[A-Za-z]\u2069)+)([ \t]*)$/u;
// In LTR math mode, isolate only complete simple comparisons and signed
// numeric literals. Arabic prose remains RTL; an explicit math direction
// is not a licence to reverse comparison signs or reorder numeric atoms.
const PLAIN_NUMBER = String.raw `[-−]?${RTL_DIGIT}+(?:[.,٫]${RTL_DIGIT}+)?`;
const COMPARE_ATOM = String.raw `(?:${PLAIN_NUMBER}|[A-Za-z]|[\u0621-\u063A\u0641-\u064A])`;
const PLAIN_START = `(?<![${WORD_CHARACTER}${NUMERIC_JOINER}.+−*/√^-])`;
const PLAIN_END = String.raw `(?![${WORD_CHARACTER}${NUMERIC_JOINER}+−*/√^-]|[.,]\p{N})`;
const LTR_COMPARISON = String.raw `${PLAIN_START}(?<comparison>${COMPARE_ATOM}(?:[ \t]*[<>≤≥][ \t]*${COMPARE_ATOM})+)${PLAIN_END}`;
const LTR_SIGNED_NUMBER = String.raw `${PLAIN_START}(?<signed>[-−]${RTL_DIGIT}+(?:[.,٫]${RTL_DIGIT}+)?)${PLAIN_END}`;
const REPEATING_DECIMAL = String.raw `${PLAIN_START}(?<repeating>[-−]?${RTL_DIGIT}+[.,٫]${RTL_DIGIT}*(?:${RTL_DIGIT}\u0305)+${RTL_DIGIT}*)${PLAIN_END}`;
// A keyboard power is inferred for display only when its base and integer
// exponent are isolated. No arithmetic expression or stored TeX is rewritten.
const POWER_INTEGER = String.raw `[-−+]?${RTL_DIGIT}{1,12}`;
const BARE_POWER = String.raw `${PLAIN_START}(?<![.,٫])(?<powerBase>${RTL_DIGIT}{1,12}|[A-Za-z]|[\u0621-\u063A\u0641-\u064A])[ \t]*\^[ \t]*(?<powerExponent>${POWER_INTEGER}|\(${POWER_INTEGER}\)|\{${POWER_INTEGER}\})${PLAIN_END}`;
const LTR_PLAIN_NOTATION = new RegExp(`${BARE_POWER}|${REPEATING_DECIMAL}|${LTR_COMPARISON}|${LTR_SIGNED_NUMBER}|${slashFractionPattern(String.raw `\d`)}|${LATIN_ARROW_SEQUENCE}`, 'gu');
const RTL_PLAIN_NOTATION = new RegExp(`${BARE_POWER}|${REPEATING_DECIMAL}|${slashFractionPattern(RTL_DIGIT)}|${BARE_RADICAL}|${LATIN_ARROW_SEQUENCE}`, 'gu');
const SEQUENCE_END = new RegExp(String.raw `^(?:[${WORD_CHARACTER}]|[ \t]*→)`, 'u');
const SINGLE_DIGIT_FAMILY = /^(?:[0-9]+|[\u0660-\u0669]+|[\u06F0-\u06F9]+)$/;
function isEscaped(text, index) {
    let backslashes = 0;
    for (let i = index - 1; i >= 0 && text[i] === '\\'; i--)
        backslashes++;
    return backslashes % 2 === 1;
}
function findUnescapedDelimiter(text, delimiter, from, allowNewline) {
    for (let i = from; i <= text.length - delimiter.length; i++) {
        if (!allowNewline && text[i] === '\n')
            return -1;
        if (text.startsWith(delimiter, i) && !isEscaped(text, i)) {
            return i;
        }
    }
    return -1;
}
/** Tokenizes one text node only. HTML never enters this function. */
function splitMathSegments(text) {
    const segments = [];
    const pushText = (value) => {
        if (!value)
            return;
        const prev = segments[segments.length - 1];
        if (prev && prev.kind === 'text')
            prev.value += value;
        else
            segments.push({ kind: 'text', value });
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
            }
            else {
                const close = findUnescapedDelimiter(text, '$', cursor + 1, false);
                if (close > cursor + 1) {
                    const raw = text.slice(cursor, close + 1);
                    const value = text.slice(cursor + 1, close).trim();
                    segments.push(value ? { kind: 'math', value, display: false, raw } : { kind: 'text', value: raw });
                    cursor = close + 1;
                    continue;
                }
            }
        }
        else if (text[cursor] === '\\' && !isEscaped(text, cursor)) {
            if (text[cursor + 1] === '[') {
                const close = findUnescapedDelimiter(text, '\\]', cursor + 2, true);
                if (close > cursor + 2) {
                    const raw = text.slice(cursor, close + 2);
                    const value = text.slice(cursor + 2, close).trim();
                    segments.push(value ? { kind: 'math', value, display: true, raw } : { kind: 'text', value: raw });
                    cursor = close + 2;
                    continue;
                }
            }
            else if (text[cursor + 1] === '(') {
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
function followsIncompleteAttachment(text, offset) {
    let index = offset - 1;
    while (index >= 0 && HORIZONTAL_SPACE.test(text[index]))
        index -= 1;
    return text[index] === '√' || text[index] === '^' || text[index] === '_';
}
const ADJACENT_MATH_OPERATOR = /[\p{Sm}^_*\/−%°-]/u;
function hasAdjacentMathOperator(text, offset, step) {
    for (let i = offset; i >= 0 && i < text.length; i += step) {
        if (!HORIZONTAL_SPACE.test(text[i]))
            return ADJACENT_MATH_OPERATOR.test(text[i]);
    }
    return false;
}
// Inspect only the adjacent whitespace and first token, never rescan an
// entire prefix per match. A single nearby Latin variable can be a unit.
function hasAdjacentNumericFactor(text, offset, step) {
    if (!HORIZONTAL_SPACE.test(text[offset] ?? ''))
        return false;
    let index = offset;
    while (HORIZONTAL_SPACE.test(text[index] ?? ''))
        index += step;
    if (/\p{Nd}/u.test(text[index] ?? ''))
        return true;
    return step === 1 && /[A-Za-z]/.test(text[index] ?? '') && !/[\p{L}\p{M}\p{N}_]/u.test(text[index + 1] ?? '');
}
function withPlainNotation(text, direction) {
    // A single comparison choice names a glyph; there are no operands to reorder.
    const lone = /^([ \t]*)([<>≤≥])([ \t]*)$/u.exec(text);
    if (lone)
        return [{ kind: 'text', value: lone[1] }, { kind: 'ltr-notation', value: lone[2] }, { kind: 'text', value: lone[3] }].filter(segment => segment.value);
    const pattern = direction === 'rtl' ? RTL_PLAIN_NOTATION : LTR_PLAIN_NOTATION;
    const hasRawCommand = text.includes('\\');
    const segments = [];
    let last = 0;
    for (const match of text.matchAll(pattern)) {
        const { numerator, denominator, radicand, sequence, comparison, signed, repeating, powerBase, powerExponent } = match.groups ?? {};
        const raw = match[0];
        const end = match.index + raw.length;
        // Consume a candidate once, even if it ends inside a word or incomplete
        // chain. Letting the regex retry every suffix makes long chains costly.
        if (sequence && SEQUENCE_END.test(text.slice(end)))
            continue;
        // Do not render part of a slash expression when a bare radical makes the
        // scope unclear, or infer a fraction from mixed digit families.
        if (numerator && denominator && (followsIncompleteAttachment(text, match.index) || !SINGLE_DIGIT_FAMILY.test(numerator + denominator)))
            continue;
        if (radicand && STARTS_WITH_DIGIT.test(radicand) && !SINGLE_DIGIT_FAMILY.test(radicand))
            continue;
        // Avoid formatting a fragment of a larger arithmetic expression.
        if ((comparison || signed || repeating || powerBase) &&
            (hasAdjacentMathOperator(text, match.index - 1, -1) || hasAdjacentMathOperator(text, end, 1)))
            continue;
        if (powerBase && powerExponent) {
            const exponentDigits = powerExponent.replace(/^[({]|[)}]$/g, '').replace(/^[-−+]/, '');
            if ((STARTS_WITH_DIGIT.test(powerBase) && !SINGLE_DIGIT_FAMILY.test(powerBase)) || !SINGLE_DIGIT_FAMILY.test(exponentDigits))
                continue;
            // Do not infer a power in undelimited raw commands, measured units,
            // adjacent numeric factors, or an implicit product with a lone variable.
            if (hasRawCommand || (!STARTS_WITH_DIGIT.test(powerBase) && hasAdjacentNumericFactor(text, match.index - 1, -1)) ||
                hasAdjacentNumericFactor(text, end, 1))
                continue;
        }
        if (match.index > last)
            segments.push({ kind: 'text', value: text.slice(last, match.index) });
        if (powerBase && powerExponent) {
            const exponent = powerExponent.replace(/^[({]|[)}]$/g, '');
            segments.push({ kind: 'math', value: `${powerBase}^{${exponent}}`, display: false, raw });
        }
        else if (comparison || signed || repeating) {
            segments.push({ kind: repeating ? 'repeating-decimal' : 'ltr-notation', value: raw });
        }
        else if (sequence) {
            segments.push({ kind: 'ltr-sequence', value: sequence });
        }
        else {
            const value = radicand ? `\\sqrt{${radicand}}` : `\\frac{${numerator}}{${denominator}}`;
            segments.push({ kind: 'math', value, display: false, raw });
        }
        last = end;
    }
    if (last < text.length)
        segments.push({ kind: 'text', value: text.slice(last) });
    return segments;
}
/** Explicit LaTeX takes precedence over plain notation in the same text node. */
function splitQuestionText(text, direction = 'ltr') {
    // Some stored choices isolate each label individually. Group only a whole
    // text node matching that format; leave controls in other text untouched.
    const isolated = ISOLATED_LATIN_ARROW_SEQUENCE.exec(text);
    if (isolated && isolated[0] === text) {
        const [, leading, chain, trailing] = isolated;
        const segments = [];
        if (leading)
            segments.push({ kind: 'text', value: leading });
        segments.push({ kind: 'ltr-sequence', value: chain.replace(/[\u2066\u2069]/gu, '') });
        if (trailing)
            segments.push({ kind: 'text', value: trailing });
        return segments;
    }
    const segments = [];
    for (const segment of splitMathSegments(text)) {
        if (segment.kind === 'text')
            segments.push(...withPlainNotation(segment.value, direction));
        else
            segments.push(segment);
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
function afterComment(source, index) {
    const end = source.indexOf('\n', index + 1);
    return end === -1 ? source.length : end + 1;
}
function afterTrivia(source, index) {
    while (index < source.length) {
        if (/\s/.test(source[index]))
            index++;
        else if (source[index] === '%')
            index = afterComment(source, index);
        else
            break;
    }
    return index;
}
/** Skip an optional root index or a literal braced argument. Braces inside
 * the optional index do not end it. The caller retains renderer syntax checks. */
function afterGroup(source, start, close) {
    let braces = close === '}' ? 1 : 0;
    for (let i = start + 1; i < source.length; i++) {
        if (source[i] === '\\') {
            i++;
            continue;
        }
        if (source[i] === '%') {
            i = afterComment(source, i) - 1;
            continue;
        }
        if (source[i] === '{')
            braces++;
        else if (source[i] === '}') {
            if (--braces === 0 && close === '}')
                return i + 1;
        }
        else if (source[i] === ']' && close === ']' && braces === 0)
            return i + 1;
    }
    return source.length;
}
function inspectUnbracedArguments(source) {
    const result = { signedScript: false, numericArgument: false };
    const multipleNumeric = /\p{Nd}(?:\p{Nd}|[.٫]\p{Nd})/uy;
    const sign = /[+\-−±∓]|\\(?:pm|mp)(?![A-Za-z])/uy;
    const magnitude = /[\p{N}\p{L}]/uy;
    const control = /\\([A-Za-z]+|[\s\S])/y;
    const startsWithMultipleNumericTokens = (index) => { multipleNumeric.lastIndex = index; return multipleNumeric.test(source); };
    const hasSignedMagnitude = (index) => {
        sign.lastIndex = index;
        if (!sign.test(source))
            return false;
        magnitude.lastIndex = afterTrivia(source, sign.lastIndex);
        return magnitude.test(source);
    };
    for (let i = 0; i < source.length;) {
        if (source[i] === '%') {
            i = afterComment(source, i);
            continue;
        }
        if (source[i] === '^' || source[i] === '_') {
            const operand = afterTrivia(source, i + 1);
            if (startsWithMultipleNumericTokens(operand))
                result.numericArgument = true;
            if (hasSignedMagnitude(operand))
                result.signedScript = true;
            i++;
            continue;
        }
        if (source[i] !== '\\') {
            i++;
            continue;
        }
        control.lastIndex = i;
        const command = control.exec(source);
        if (!command)
            break;
        i += command[0].length;
        const name = command[1];
        if (name === 'verb') {
            if (source[i] === '*')
                i++;
            const delimiter = source[i++];
            const end = delimiter ? source.indexOf(delimiter, i) : -1;
            i = end < 0 ? source.length : end + 1;
        }
        else if (LITERAL_ARGUMENT_COMMANDS.has(name)) {
            if (name === 'operatorname' && source[i] === '*')
                i++;
            const start = afterTrivia(source, i);
            if (source[start] === '{')
                i = afterGroup(source, start, '}');
        }
        else if (name === 'sqrt') {
            let operand = afterTrivia(source, i);
            if (source[operand] === '[')
                operand = afterTrivia(source, afterGroup(source, operand, ']'));
            if (startsWithMultipleNumericTokens(operand))
                result.numericArgument = true;
        }
    }
    return result;
}
function escapeMathChar(char) {
    if (char === '&')
        return '&amp;';
    if (char === '<')
        return '&lt;';
    if (char === '>')
        return '&gt;';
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
function protectLatexForHtmlSanitizer(value) {
    if (!value)
        return '';
    return protectPlainQuestionComparisons(splitMathSegments(value)
        .map((segment) => segment.kind === 'math'
        ? segment.raw.replace(/[<>]/g, escapeMathChar).replace(/&(?!amp;|lt;|gt;|apos;|quot;|QUOT;|#0*39;|#[xX]0*27;|#0*34;|#[xX]0*22;)/g, '&amp;')
        : segment.value)
        .join(''));
}
// Keep genuine tags (including quoted attributes) at the existing DOMPurify
// boundary. Only protect an incomplete one-letter tag-shaped comparison.
// Ambiguous HTML-shaped expressions (a<b > c) require explicit math delimiters.
function completeQuestionTagEnd(value, start) {
    if (!/[A-Za-z/!?]/.test(value[start + 1] ?? ''))
        return -1;
    if (value.startsWith('<!--', start)) {
        const end = value.indexOf('-->', start + 4);
        return end < 0 ? -1 : end + 3;
    }
    if (/[A-Za-z]/.test(value[start + 1]) && /[,.;'"\)\]\}+-]/.test(value[start + 2] ?? ''))
        return -1;
    let quote = '';
    for (let i = start + 2; i < value.length; i += 1) {
        const ch = value[i];
        if (quote) {
            if (ch === quote)
                quote = '';
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            continue;
        }
        if (ch === '<')
            return -1;
        if (ch === '>')
            return i + 1;
    }
    return quote ? value.length : -1;
}
// Walk backwards by Unicode codepoint, including mathematical italic letters,
// and skip whitespace immediately before an otherwise incomplete comparison.
function previousNonSpaceCodepoint(value, end) {
    while (end > 0) {
        const last = value.charCodeAt(end - 1);
        const start = last >= 0xdc00 && last <= 0xdfff && end > 1 &&
            value.charCodeAt(end - 2) >= 0xd800 && value.charCodeAt(end - 2) <= 0xdbff ? end - 2 : end - 1;
        const codepoint = value.slice(start, end);
        if (!/\p{White_Space}/u.test(codepoint))
            return codepoint;
        end = start;
    }
    return '';
}
function protectPlainQuestionComparisons(value) {
    let out = '';
    for (let i = 0; i < value.length;) {
        if (value[i] !== '<') {
            out += value[i++];
            continue;
        }
        const end = completeQuestionTagEnd(value, i);
        if (end >= 0) {
            out += value.slice(i, end);
            i = end;
            continue;
        }
        const next = value.codePointAt(i + 2);
        const after = next === undefined ? '' : String.fromCodePoint(next);
        const modifier = /[⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉⁺⁻⁼⁽⁾₊₋₌₍₎′″‴⁗]/u.test(after);
        if (/[\p{L}\p{N})\]}]/u.test(previousNonSpaceCodepoint(value, i)) &&
            /[A-Za-z]/.test(value[i + 1] ?? '') &&
            (modifier || !/[\p{L}\p{N}\p{M}_]/u.test(after))) {
            out += '&lt;';
            i += 1;
            continue;
        }
        out += value[i++];
    }
    return out;
}
// Authoring fields can display ordinary human-readable comparisons and quotes
// without converting arbitrary stored HTML back into executable markup.
// Existing rich HTML and escaped tag-shaped literals remain source text.
function editableQuestionSource(value) {
    if (!value)
        return '';
    if (/<[A-Za-z/!?]/.test(value))
        return value;
    const simpleEntities = /&(?:lt|gt|apos|quot|QUOT|#0*39|#[xX]0*27|#0*34|#[xX]0*22);/g;
    const decode = (text) => text.replace(simpleEntities, entity => {
        if (entity === '&lt;')
            return '<';
        if (entity === '&gt;')
            return '>';
        if (entity === '&apos;' || /^&#(?:0*39|[xX]0*27);$/.test(entity))
            return "'";
        return '"';
    });
    return splitMathSegments(value).map(segment => {
        if (segment.kind === 'math')
            return decode(segment.raw).replace(/&amp;(?!#(?:[xX][0-9a-fA-F]+|[0-9]+);|[A-Za-z]+;)/g, '&');
        const decoded = decode(segment.value);
        return /<[A-Za-z/!?]/.test(protectPlainQuestionComparisons(decoded)) ? segment.value : decoded;
    }).join('');
}
/** Explicit per-expression direction. A platform marker is accepted only as
 * one complete, balanced outer group, never as an arbitrary nested macro.
 * Chemistry/unit-only expressions use their conventional Latin notation. */
function resolveFormulaNotation(value, defaultDirection) {
    const source = value.trim();
    const marker = /^\\almeaa(LTR|RTL)\{/.exec(source);
    if (!marker) {
        if (/\\almeaa(?:LTR|RTL)\b/.test(source))
            return null;
        const science = /^\\(?:ce|pu)\{/.test(source);
        return { latex: source, direction: science ? 'ltr' : defaultDirection, explicit: false };
    }
    let depth = 1;
    const start = marker[0].length;
    for (let i = start; i < source.length; i++) {
        if (source[i] === '\\') {
            i++;
            continue;
        }
        if (source[i] === '{')
            depth++;
        else if (source[i] === '}' && --depth === 0) {
            if (i !== source.length - 1)
                return null;
            const latex = source.slice(start, i).trim();
            if (!latex || /\\almeaa(?:LTR|RTL)\b/.test(latex))
                return null;
            return { latex, direction: marker[1] === 'RTL' ? 'rtl' : 'ltr', explicit: true };
        }
    }
    return null;
}

return exports;})();
modules["lib/rtlMath/rtlMatrix.ts"]=(function(){var exports={};var aliases={};var require=(n)=>n==="katex"?katexFacade:n==="katex/contrib/mhchem"?{}:modules[aliases[n]];
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isMatrixEnvironment = isMatrixEnvironment;
exports.renderRtlMatrix = renderRtlMatrix;
// A deliberately bounded rectangular matrix, in logical source order.
// RTL layout places the first column at the right; rows remain top-to-bottom.
const ENVIRONMENTS = ['matrix', 'pmatrix', 'bmatrix', 'vmatrix', 'Vmatrix'];
function isMatrixEnvironment(value) {
    return ENVIRONMENTS.some(env => env === value);
}
/** Only already-rendered internal AST cells, not author HTML, enter here. */
function renderRtlMatrix(environment, rows) {
    const delimiter = environment === 'matrix' ? '' : '<span class="almeaa-rtl-matrix-delimiter" aria-hidden="true"></span>';
    const table = rows.map(row => '<span role="row" class="almeaa-rtl-matrix-row">' + row.map(cell => '<span role="cell" class="almeaa-rtl-matrix-cell">' + cell + '</span>').join('') + '</span>').join('');
    return '<span dir="rtl" class="almeaa-rtl-matrix almeaa-rtl-matrix--' + environment + '">' +
        delimiter + '<span role="table" aria-label="مصفوفة رياضية" class="almeaa-rtl-matrix-table">' + table + '</span>' + delimiter + '</span>';
}

return exports;})();
modules["lib/rtlMath/arabicRtlMath.ts"]=(function(){var exports={};var aliases={"./rtlMatrix.ts":"lib/rtlMath/rtlMatrix.ts"};var require=(n)=>n==="katex"?katexFacade:n==="katex/contrib/mhchem"?{}:modules[aliases[n]];
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.escapeHtml = escapeHtml;
exports.formatDigitsForRtl = formatDigitsForRtl;
exports.localizeStandaloneNumerals = localizeStandaloneNumerals;
exports.localizeContextNumerals = localizeContextNumerals;
exports.isRtlLatexSupported = isRtlLatexSupported;
exports.renderRtlLatexExpression = renderRtlLatexExpression;
exports.renderRtlMathText = renderRtlMathText;
const rtlMatrix_ts_1 = require("./rtlMatrix.ts");
const COMMAND_OPS = {
    times: '×', div: '÷', pm: '±', mp: '∓', cdot: '·',
    lt: '<', gt: '>', le: '≤', leq: '≤', ge: '≥', geq: '≥', neq: '≠', ne: '≠', approx: '≈', infty: '∞', degree: '°', circ: '∘',
    equiv: '≡', sim: '∼', simeq: '≃', congruent: '≅', cong: '≅', perp: '⊥', parallel: '∥',
    angle: '∠', triangle: '△', square: '□', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅',
    in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
    forall: '∀', exists: '∃', neg: '¬', land: '∧', lor: '∨',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', theta: 'θ', pi: 'π', lambda: 'λ', mu: 'μ', sigma: 'σ', omega: 'ω',
    Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω',
    epsilon: 'ε', varepsilon: 'ϵ', zeta: 'ζ', eta: 'η', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', nu: 'ν', xi: 'ξ', rho: 'ρ', varrho: 'ϱ', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ',
    Gamma: 'Γ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ',
    propto: '∝', ll: '≪', gg: '≫', partial: '∂', nabla: '∇', hbar: 'ℏ', ell: 'ℓ', prime: '′', ast: '∗', bullet: '•', oplus: '⊕', otimes: '⊗',
    to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔',
    notni: '∌', nsubseteq: '⊈', nsupseteq: '⊉', setminus: '∖', therefore: '∴', because: '∵',
};
const SIMPLE_OPS = new Set(['+', '-', '=', '<', '>', ',', ':', '؛', '،', '!', '/', '*', '%', '°']);
const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const DIGIT_RUN_RE = /^[0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.\u066B][0-9\u0660-\u0669\u06F0-\u06F9]+)?/;
const IDENT_RUN_RE = /^[A-Za-z]+|^[\u0621-\u065F\u0671-\u06D3]+/;
function escapeHtml(value) {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function formatDigitsForRtl(value, mode = 'preserve') {
    if (mode === 'preserve')
        return value;
    if (mode === 'arabic-indic') {
        return value
            .replace(/[0-9]/g, (d) => String.fromCodePoint(0x0660 + Number(d)))
            .replace(/[\u06F0-\u06F9]/g, (d) => String.fromCodePoint(0x0660 + d.codePointAt(0) - 0x06f0))
            .replace(/(?<=[\u0660-\u0669])\.(?=[\u0660-\u0669])/g, '٫');
    }
    return value
        .replace(/[\u0660-\u0669]/g, (d) => String((d.codePointAt(0) ?? 0x0660) - 0x0660))
        .replace(/[\u06F0-\u06F9]/g, (d) => String((d.codePointAt(0) ?? 0x06f0) - 0x06f0))
        .replace(/\u066B/g, '.').replace(/٪/g, '%');
}
/** Display numeric runs in prose, not mixed Latin identifiers, URLs or
 * scientific text such as H2O. The actual authored string is never changed. */
function localizeStandaloneNumerals(value, mode = 'preserve') {
    if (mode === 'preserve')
        return value;
    // A slash left in prose was not certified as a fraction. Preserve its source,
    // particularly mixed digit families and radical scope; normalization must not hide ambiguity.
    return value.split(/(\s+)/u).map(token => /\p{Script=Latin}/u.test(token) || (token.includes('/') && /[0-9٠-٩۰-۹]/u.test(token))
        ? token
        : formatDigitsForRtl(token, mode).replace(/(?<=[٠-٩])%/gu, mode === 'arabic-indic' ? '٪' : '%')).join('');
}
/** Context follows the nearest preceding written script within prose.
 * Digits and punctuation alone inherit the paragraph's declared mode. Latin
 * identifiers like H2O are preserved by the underlying numeral formatter. */
function localizeContextNumerals(value, fallback) {
    let mode = fallback;
    return value.split(/(\s+)/u).map(token => {
        const letters = Array.from(token).filter(c => /\p{Letter}/u.test(c));
        for (const letter of letters) {
            if (/\p{Script=Latin}/u.test(letter))
                mode = 'western';
            else if (/\p{Script=Arabic}/u.test(letter))
                mode = 'arabic-indic';
        }
        return localizeStandaloneNumerals(token, mode);
    }).join('');
}
function readBalancedBraces(src, openIdx) {
    let depth = 0;
    let i = openIdx;
    while (i < src.length) {
        if (src[i] === '\\' && i + 1 < src.length) {
            i += 2;
            continue;
        }
        if (src[i] === '{')
            depth += 1;
        else if (src[i] === '}') {
            depth -= 1;
            if (depth === 0)
                return { text: src.slice(openIdx + 1, i), nextIdx: i + 1 };
        }
        i += 1;
    }
    throw new Error('Unclosed text group');
}
function tokenizeLatex(input) {
    const tokens = [];
    let i = 0;
    while (i < input.length) {
        if (/\s/.test(input[i])) {
            i += 1;
            continue;
        }
        const ch = input[i];
        if (ch === '\\') {
            const rest = input.slice(i + 1);
            if (rest.startsWith('{') || rest.startsWith('}') || rest.startsWith('|')) {
                tokens.push({ type: rest[0] === '|' ? 'pipe' : 'op', value: rest[0] });
                i += 2;
                continue;
            }
            if (rest.startsWith('\\')) {
                tokens.push({ type: 'matrix-row', value: '\\' });
                i += 2;
                continue;
            }
            const matrix = /^(begin|end)\{([A-Za-z]+)\}/.exec(rest);
            if (matrix) {
                if (!(0, rtlMatrix_ts_1.isMatrixEnvironment)(matrix[2]))
                    throw new Error('Unsupported matrix environment');
                tokens.push({ type: matrix[1] === 'begin' ? 'matrix-start' : 'matrix-end', value: matrix[2] });
                i += 1 + matrix[0].length;
                continue;
            }
            const cmdMatch = /^[A-Za-z]+/.exec(rest);
            if (cmdMatch) {
                const cmd = cmdMatch[0];
                i += 1 + cmd.length;
                if (cmd === 'text' || cmd === 'mathrm' || cmd === 'textbf' || cmd === 'operatorname') {
                    while (i < input.length && /\s/.test(input[i]))
                        i += 1;
                    if (input[i] === '{') {
                        const grp = readBalancedBraces(input, i);
                        if (/[\\{}]/.test(grp.text))
                            throw new Error('Nested text command requires explicit support');
                        tokens.push({ type: 'textlit', value: grp.text });
                        i = grp.nextIdx;
                        continue;
                    }
                }
                if (cmd === 'left' || cmd === 'right') {
                    while (i < input.length && /\s/.test(input[i]))
                        i += 1;
                    const next = input[i];
                    if (next === '(' || next === ')' || next === '[' || next === ']' || next === '|') {
                        tokens.push({ type: next === '|' ? 'pipe' : next === '(' ? 'lparen' : next === ')' ? 'rparen' : next === '[' ? 'lbrack' : 'rbrack', value: next });
                        i += 1;
                    }
                    else if (next === '\\' && (input[i + 1] === '{' || input[i + 1] === '}' || input[i + 1] === '|')) {
                        tokens.push({ type: input[i + 1] === '|' ? 'pipe' : 'op', value: input[i + 1] });
                        i += 2;
                    }
                    else {
                        throw new Error('Unsupported scalable delimiter');
                    }
                    continue;
                }
                tokens.push({ type: 'cmd', value: cmd });
                continue;
            }
            if (input[i + 1] === '%') {
                tokens.push({ type: 'op', value: '%' });
                i += 2;
            }
            else if (i + 1 < input.length && /[,;:! ]/.test(input[i + 1])) {
                i += 2;
            }
            else {
                throw new Error('Unsupported escaped symbol');
            }
            continue;
        }
        const numMatch = DIGIT_RUN_RE.exec(input.slice(i));
        if (numMatch) {
            tokens.push({ type: 'num', value: numMatch[0] });
            i += numMatch[0].length;
            continue;
        }
        const identMatch = IDENT_RUN_RE.exec(input.slice(i));
        if (identMatch) {
            tokens.push({ type: 'ident', value: identMatch[0] });
            i += identMatch[0].length;
            continue;
        }
        const charMap = {
            '{': 'lbrace', '}': 'rbrace', '[': 'lbrack', ']': 'rbrack', '(': 'lparen', ')': 'rparen', '|': 'pipe', '^': 'caret', '_': 'under', '&': 'matrix-cell',
        };
        tokens.push({ type: charMap[ch] ?? 'op', value: ch });
        i += 1;
    }
    return tokens;
}
class LatexParser {
    pos = 0;
    insideMatrix = false;
    tokens;
    constructor(tokens) { this.tokens = tokens; }
    peek() { return this.tokens[this.pos]; }
    consume() { const tok = this.tokens[this.pos]; this.pos += 1; return tok; }
    parseSequence(stopTypes) {
        const items = [];
        while (this.pos < this.tokens.length) {
            const tok = this.peek();
            if (tok && stopTypes.has(tok.type))
                break;
            const atom = this.parseScriptedAtom();
            if (atom)
                items.push(atom);
        }
        return items.length === 1 ? items[0] : { kind: 'row', items };
    }
    parseScriptedAtom() {
        const base = this.parseAtom();
        if (!base)
            return null;
        let sup = null;
        let sub = null;
        while (this.pos < this.tokens.length) {
            const next = this.peek();
            if (next?.type === 'caret' && !sup) {
                this.consume();
                sup = this.parseArg();
            }
            else if (next?.type === 'under' && !sub) {
                this.consume();
                sub = this.parseArg();
            }
            else {
                break;
            }
        }
        return sup || sub ? { kind: 'script', base, sup, sub } : base;
    }
    parseArg() {
        const tok = this.peek();
        if (!tok || ['rbrace', 'rparen', 'rbrack', 'caret', 'under'].includes(tok.type))
            throw new Error('Missing argument');
        if (tok.type === 'lbrace') {
            this.consume();
            const inner = this.parseSequence(new Set(['rbrace']));
            if (this.peek()?.type !== 'rbrace')
                throw new Error('Unclosed group');
            this.consume();
            return inner;
        }
        // In TeX a non-braced argument is a single token. Numeric/identifier
        // runs and parenthesized expressions could otherwise be reinterpreted.
        const sign = (tok.type === 'op' && /^[+−\-±∓]$/u.test(tok.value)) || (tok.type === 'cmd' && ['pm', 'mp'].includes(tok.value));
        const magnitude = this.tokens[this.pos + 1]?.type;
        if ((sign && (magnitude === 'num' || magnitude === 'ident'))
            || (['num', 'ident'].includes(tok.type) && Array.from(tok.value).length > 1)
            || ['lparen', 'lbrack'].includes(tok.type))
            throw new Error('Use braces for a multi-token argument');
        return this.parseAtom() ?? { kind: 'text', value: '' };
    }
    hasMatchingAhead(targetType) {
        let depth = 0;
        for (let idx = this.pos; idx < this.tokens.length; idx += 1) {
            const t = this.tokens[idx];
            if (t.type === 'lbrace' || t.type === 'lparen' || t.type === 'lbrack')
                depth += 1;
            else if (t.type === 'rbrace' || t.type === 'rparen' || t.type === 'rbrack') {
                if (depth === 0 && t.type === targetType)
                    return true;
                if (depth === 0)
                    return false;
                depth -= 1;
            }
            else if (depth === 0 && t.type === targetType) {
                return true;
            }
        }
        return false;
    }
    parseMatrix(environment) {
        if (this.insideMatrix)
            throw new Error('Nested matrix requires explicit support');
        this.insideMatrix = true;
        try {
            const rows = [[]];
            for (;;) {
                const cell = this.parseSequence(new Set(['matrix-cell', 'matrix-row', 'matrix-end']));
                if (cell.kind === 'row' && !cell.items.length)
                    throw new Error('Empty matrix cell');
                const row = rows[rows.length - 1];
                row.push(cell);
                if (row.length > 8 || rows.length > 8)
                    throw new Error('Matrix exceeds 8 by 8');
                const separator = this.consume();
                if (separator?.type === 'matrix-end') {
                    if (separator.value !== environment)
                        throw new Error('Mismatched matrix environment');
                    break;
                }
                if (separator?.type === 'matrix-row')
                    rows.push([]);
                else if (separator?.type !== 'matrix-cell')
                    throw new Error('Unclosed matrix');
            }
            if (rows.some(row => row.length !== rows[0].length))
                throw new Error('Ragged matrix');
            return { kind: 'matrix', environment, rows };
        }
        finally {
            this.insideMatrix = false;
        }
    }
    parseAtom() {
        const tok = this.consume();
        if (!tok)
            return null;
        if (tok.type === 'matrix-start' && (0, rtlMatrix_ts_1.isMatrixEnvironment)(tok.value))
            return this.parseMatrix(tok.value);
        if (['matrix-end', 'matrix-cell', 'matrix-row'].includes(tok.type))
            throw new Error('Unexpected matrix separator');
        if (tok.type === 'lbrace') {
            const inner = this.parseSequence(new Set(['rbrace']));
            if (this.peek()?.type !== 'rbrace')
                throw new Error('Unclosed group');
            this.consume();
            return inner;
        }
        if (tok.type === 'lparen') {
            const inner = this.parseSequence(new Set(['rparen', 'rbrace']));
            if (this.peek()?.type !== 'rparen')
                throw new Error('Unclosed parenthesis');
            this.consume();
            return { kind: 'paren', open: '(', close: ')', body: inner };
        }
        if (tok.type === 'lbrack') {
            const inner = this.parseSequence(new Set(['rbrack', 'rbrace']));
            if (this.peek()?.type !== 'rbrack')
                throw new Error('Unclosed bracket');
            this.consume();
            return { kind: 'paren', open: '[', close: ']', body: inner };
        }
        if (tok.type === 'pipe') {
            if (this.hasMatchingAhead('pipe')) {
                const inner = this.parseSequence(new Set(['pipe', 'rbrace']));
                if (this.peek()?.type === 'pipe')
                    this.consume();
                return { kind: 'abs', body: inner };
            }
            return { kind: 'op', symbol: '|', raw: '|' };
        }
        if (['rbrace', 'rparen', 'rbrack', 'caret', 'under'].includes(tok.type))
            throw new Error('Unexpected delimiter or repeated script');
        if (tok.type === 'textlit')
            return { kind: 'text', value: tok.value };
        if (tok.type === 'num')
            return { kind: 'num', value: tok.value };
        if (tok.type === 'ident')
            return { kind: 'ident', value: tok.value, latin: /^[A-Za-z]+$/.test(tok.value) };
        if (tok.type === 'cmd')
            return this.parseCommand(tok.value);
        if (SIMPLE_OPS.has(tok.value))
            return { kind: 'op', symbol: tok.value, raw: tok.value };
        return { kind: 'op', symbol: tok.value, raw: tok.value };
    }
    parseCommand(cmd) {
        if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
            const num = this.parseArg();
            const den = this.parseArg();
            return { kind: 'frac', num, den };
        }
        if (cmd === 'sqrt') {
            let index = null;
            if (this.peek()?.type === 'lbrack') {
                this.consume();
                index = this.parseSequence(new Set(['rbrack', 'rbrace']));
                if (this.peek()?.type !== 'rbrack')
                    throw new Error('Unclosed bracket');
                this.consume();
            }
            return { kind: 'sqrt', index, body: this.parseArg() };
        }
        // Compact accents keep the exact operand and explicit arrow direction.
        const accents = {
            overline: 'overline', bar: 'overline', overleftarrow: 'overleftarrow', overrightarrow: 'overrightarrow',
            overleftrightarrow: 'overleftrightarrow', vec: 'overrightarrow', underline: 'underline',
            dot: 'dot', ddot: 'ddot', hat: 'hat', tilde: 'tilde',
        };
        if (Object.hasOwn(accents, cmd))
            return { kind: 'decoration', decoration: accents[cmd], body: this.parseArg() };
        if (Object.hasOwn(COMMAND_OPS, cmd))
            return { kind: 'op', symbol: COMMAND_OPS[cmd], raw: `\\${cmd}` };
        throw new Error('Unsupported RTL TeX command');
    }
}
function renderSqrtSvg() {
    return ('<svg class="almeaa-rtl-sqrt-svg" aria-hidden="true" viewBox="0 0 16 100" preserveAspectRatio="none">' +
        '<path d="M -0.4 0.8 L 6.2 95 L 11.4 55 L 15 62" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
        '</svg>');
}
function renderNode(node, digits) {
    switch (node.kind) {
        case 'row':
            return `<span class="almeaa-rtl-row">${node.items.map((item) => renderNode(item, digits)).join('')}</span>`;
        case 'num':
            return `<span class="almeaa-rtl-num" dir="ltr">${escapeHtml(formatDigitsForRtl(node.value, digits))}</span>`;
        case 'ident':
            return node.latin
                ? `<span class="almeaa-rtl-latin" dir="ltr">${escapeHtml(node.value)}</span>`
                : `<span class="almeaa-rtl-ident">${escapeHtml(node.value)}</span>`;
        case 'text': {
            const formatted = escapeHtml(localizeStandaloneNumerals(node.value, digits));
            const cls = ARABIC_CHAR_RE.test(node.value) ? 'almeaa-rtl-text-run' : 'almeaa-rtl-text-ltr';
            const dir = ARABIC_CHAR_RE.test(node.value) ? 'rtl' : 'ltr';
            return `<span class="${cls}" dir="${dir}">${formatted}</span>`;
        }
        case 'op':
            return `<span class="almeaa-rtl-op">${escapeHtml(digits === 'arabic-indic' && node.symbol === '%' ? '٪' : node.symbol)}</span>`;
        case 'paren':
            return (`<span class="almeaa-rtl-paren">` +
                `<span class="almeaa-rtl-delims">${escapeHtml(node.open)}</span>` +
                `${renderNode(node.body, digits)}` +
                `<span class="almeaa-rtl-delims">${escapeHtml(node.close)}</span>` +
                `</span>`);
        case 'abs':
            return `<span class="almeaa-rtl-abs">${renderNode(node.body, digits)}</span>`;
        case 'decoration':
            return `<span class="almeaa-rtl-decoration almeaa-rtl-decoration--${node.decoration}"><span class="almeaa-rtl-decoration-mark" aria-hidden="true"></span><span>${renderNode(node.body, digits)}</span></span>`;
        case 'frac':
            return (`<span class="almeaa-rtl-frac">` +
                `<span class="almeaa-rtl-frac-num">${renderNode(node.num, digits)}</span>` +
                `<span class="almeaa-rtl-frac-den">${renderNode(node.den, digits)}</span>` +
                `</span>`);
        case 'sqrt': {
            const idxHtml = node.index ? `<span class="almeaa-rtl-sqrt-index">${renderNode(node.index, digits)}</span>` : '';
            const signCls = node.index ? 'almeaa-rtl-sqrt-sign almeaa-rtl-sqrt-sign--indexed' : 'almeaa-rtl-sqrt-sign';
            return (`<span class="almeaa-rtl-sqrt">` +
                `<span class="${signCls}">${idxHtml}${renderSqrtSvg()}</span>` +
                `<span class="almeaa-rtl-sqrt-body">${renderNode(node.body, digits)}</span>` +
                `</span>`);
        }
        case 'matrix': return (0, rtlMatrix_ts_1.renderRtlMatrix)(node.environment, node.rows.map(row => row.map(cell => renderNode(cell, digits))));
        case 'script': {
            const baseHtml = renderNode(node.base, digits);
            if (node.sup && node.sub) {
                return (`<span class="almeaa-rtl-scripts">` +
                    `<span class="almeaa-rtl-scripts-base">${baseHtml}</span>` +
                    `<span class="almeaa-rtl-scripts-stack">` +
                    `<sup class="almeaa-rtl-sup">${renderNode(node.sup, digits)}</sup>` +
                    `<sub class="almeaa-rtl-sub">${renderNode(node.sub, digits)}</sub>` +
                    `</span></span>`);
            }
            const scriptHtml = node.sup
                ? `<sup class="almeaa-rtl-sup">${renderNode(node.sup, digits)}</sup>`
                : `<sub class="almeaa-rtl-sub">${renderNode(node.sub, digits)}</sub>`;
            return `<span class="almeaa-rtl-scripts"><span class="almeaa-rtl-scripts-base">${baseHtml}</span>${scriptHtml}</span>`;
        }
    }
}
function parseBoundedRtl(latex) {
    if (latex.length > 4096)
        throw new Error('RTL expression too long');
    const tokens = tokenizeLatex(latex.trim());
    if (tokens.length > 512)
        throw new Error('RTL expression too complex');
    let depth = 0;
    for (const token of tokens) {
        if (['lbrace', 'lparen', 'lbrack'].includes(token.type))
            depth += 1;
        if (['rbrace', 'rparen', 'rbrack'].includes(token.type))
            depth -= 1;
        if (depth > 48 || depth < 0)
            throw new Error('Unbalanced or excessive nesting');
    }
    if (depth !== 0 || !tokens.length)
        throw new Error('Unbalanced or empty expression');
    return new LatexParser(tokens).parseSequence(new Set());
}
/** Shared parser capability check for renderer and authoring preflight. */
function isRtlLatexSupported(latex) {
    try {
        parseBoundedRtl(latex);
        return true;
    }
    catch {
        return false;
    }
}
/**
 * Renders a pure LaTeX Qudurat math expression into deterministic, XSS-safe RTL HTML+SVG.
 */
function renderRtlLatexExpression(latex, options = {}) {
    const digits = options.digits ?? 'preserve';
    let ast;
    try {
        ast = parseBoundedRtl(latex);
    }
    catch {
        // Never silently change unsupported mathematical syntax into a different expression.
        return `<span class="almeaa-rtl-math-unsupported" dir="rtl">صيغة رياضية تحتاج مراجعة الاتجاه: <bdi dir="ltr">${escapeHtml(latex)}</bdi></span>`;
    }
    // A standalone sign is a literal option, not a binary relation.
    const inner = ast.kind === 'op' && /^[<>≤≥]$/.test(ast.symbol)
        ? `<bdi class="question-ltr-notation" dir="ltr">${escapeHtml(ast.symbol)}</bdi>`
        : renderNode(ast, digits);
    return options.displayMode
        ? `<div class="almeaa-rtl-math-block" dir="rtl">${inner}</div>`
        : `<span class="almeaa-rtl-math" dir="rtl">${inner}</span>`;
}
const isEsc = (s, i) => { let n = 0; while (i - 1 - n >= 0 && s[i - 1 - n] === '\\')
    n++; return n % 2 === 1; };
const findEnd = (s, d, from, nl) => {
    for (let i = from; i <= s.length - d.length; i++) {
        if (!nl && s[i] === '\n')
            return -1;
        if (s.startsWith(d, i) && !isEsc(s, i))
            return i;
    }
    return -1;
};
/** Escapes prose safely and renders LaTeX delimiters in RTL, respecting `\$`, `\\$$`, and H2O. */
function renderRtlMathText(rawText, options = {}) {
    if (!rawText)
        return '';
    const digits = options.digits ?? 'preserve';
    const parts = [];
    let textStart = 0, i = 0;
    const flush = (end) => { if (end > textStart)
        parts.push(escapeHtml(localizeStandaloneNumerals(rawText.slice(textStart, end), digits))); };
    while (i < rawText.length) {
        let open = '', close = '', display = false;
        if (!isEsc(rawText, i)) {
            if (rawText[i] === '$') {
                if (rawText[i + 1] === '$' && rawText[i + 2] !== '$') {
                    open = '$$';
                    close = '$$';
                    display = true;
                }
                else if (rawText[i + 1] !== '$') {
                    open = '$';
                    close = '$';
                }
            }
            else if (rawText[i] === '\\' && (rawText[i + 1] === '[' || rawText[i + 1] === '(')) {
                display = rawText[i + 1] === '[';
                open = display ? '\\[' : '\\(';
                close = display ? '\\]' : '\\)';
            }
        }
        if (open) {
            const end = findEnd(rawText, close, i + open.length, open !== '$');
            if (end > i + open.length) {
                flush(i);
                parts.push(renderRtlLatexExpression(rawText.slice(i + open.length, end), { digits, displayMode: display }));
                i = textStart = end + close.length;
                continue;
            }
        }
        i++;
    }
    flush(rawText.length);
    return `<span class="almeaa-rtl-text" dir="rtl">${parts.join('')}</span>`;
}

return exports;})();
modules["lib/questionMathAuthoring.ts"]=(function(){var exports={};var aliases={"katex/contrib/mhchem":"lib/katex/contrib/mhchem","./questionMath.ts":"lib/questionMath.ts","./rtlMath/arabicRtlMath.ts":"lib/rtlMath/arabicRtlMath.ts"};var require=(n)=>n==="katex"?katexFacade:n==="katex/contrib/mhchem"?{}:modules[aliases[n]];
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.lintQuestionMathText = lintQuestionMathText;
exports.lintQuestionMathFields = lintQuestionMathFields;
const katex_1 = __importDefault(require("katex"));
require("katex/contrib/mhchem");
const questionMath_ts_1 = require("./questionMath.ts");
const arabicRtlMath_ts_1 = require("./rtlMath/arabicRtlMath.ts");
const MAX_FIELD_LENGTH = 20000;
const MAX_EXPRESSIONS = 30;
const MAX_EXPRESSION_LENGTH = 2000;
// These are the escaped characters emitted by the existing question rich-text
// pipeline. Decode only once, only inside an explicit formula, not whole HTML.
function mathEntities(value) {
    return value.replace(/&(?:amp|lt|gt|apos|quot|QUOT|#0*39|#[xX]0*27|#0*34|#[xX]0*22);/g, (entity) => {
        if (entity === '&amp;')
            return '&';
        if (entity === '&lt;')
            return '<';
        if (entity === '&gt;')
            return '>';
        if (entity === '&quot;' || entity === '&QUOT;' || /^&#(?:0*34|[xX]0*22);$/.test(entity))
            return '"';
        return "'";
    });
}
function hasUnclosedDelimiter(text) {
    // Currency and standalone dollar signs are not necessarily math. Flag an
    // unmatched single dollar only when it clearly introduces TeX/math syntax.
    return /(?<!\\)\$\$|(?<!\\)\\[()[\]]|(?<!\\)\$(?=\s*(?:\\[A-Za-z]|[\p{L}\p{N}]+[\^_={}+*\/=<>-]))/u.test(text);
}
// One question, one memo. Never retain user-authored source across requests.
function inspectFormula(latex, direction, display) {
    if (direction === 'rtl' && (0, arabicRtlMath_ts_1.isRtlLatexSupported)(latex))
        return null;
    try {
        let deniedTrust = false;
        katex_1.default.renderToString(latex, {
            displayMode: display,
            throwOnError: true,
            // Denied trust commands can produce error-coloured markup without throwing.
            trust: () => { deniedTrust = true; return false; },
            strict: false,
            maxExpand: 100,
            maxSize: 10,
            output: 'mathml',
        });
        if (deniedTrust)
            return 'invalid_tex';
        const ambiguity = (0, questionMath_ts_1.inspectUnbracedArguments)(latex);
        if (ambiguity.signedScript)
            return 'ambiguous_tex_argument';
        if (direction === 'rtl')
            return 'unsupported_rtl';
        return ambiguity.numericArgument ? 'ambiguous_tex_argument' : null;
    }
    catch {
        return 'invalid_tex';
    }
}
function lintQuestionMathText(value, mathDirection = 'ltr', memo = new Map()) {
    if (value.length > MAX_FIELD_LENGTH)
        return ['limit'];
    const segments = (0, questionMath_ts_1.splitMathSegments)(value);
    const formulae = segments.filter(segment => segment.kind === 'math');
    if (formulae.length > MAX_EXPRESSIONS || formulae.some(segment => segment.value.length > MAX_EXPRESSION_LENGTH))
        return ['limit'];
    const warnings = new Set();
    for (const segment of segments) {
        if (segment.kind !== 'math') {
            if (hasUnclosedDelimiter(segment.value))
                warnings.add('unclosed_delimiter');
            continue;
        }
        const notation = (0, questionMath_ts_1.resolveFormulaNotation)(mathEntities(segment.value), mathDirection);
        if (!notation) {
            warnings.add('invalid_tex');
            continue;
        }
        const { latex, direction } = notation;
        const key = JSON.stringify([direction, segment.display, latex]);
        let result = memo.get(key);
        if (result === undefined) {
            result = inspectFormula(latex, direction, segment.display);
            memo.set(key, result);
        }
        if (result)
            warnings.add(result);
    }
    return [...warnings];
}
/** A second whole-action budget: a 100-question import must never render tens
 * of thousands of formulae during one click. Surface incomplete checks. */
function lintQuestionMathFields(fields) {
    const found = [];
    let expressions = 0;
    let bytes = 0;
    const memo = new Map();
    for (const field of fields) {
        if (!field.value.includes('$') && !/\\[()[\]]/.test(field.value))
            continue;
        if (field.value.length > MAX_FIELD_LENGTH) {
            found.push({ label: field.label, warning: 'limit' });
        }
        else {
            bytes += field.value.length;
            expressions += (0, questionMath_ts_1.splitMathSegments)(field.value).filter(segment => segment.kind === 'math').length;
            if (expressions > 120 || bytes > 48000 || found.length >= 30) {
                found.push({ label: 'باقي المحتوى', warning: 'limit' });
                break;
            }
            for (const warning of lintQuestionMathText(field.value, field.mathDirection, memo))
                found.push({ label: field.label, warning });
        }
        if (found.length >= 30) {
            found.push({ label: 'باقي المحتوى', warning: 'limit' });
            break;
        }
    }
    return found;
}

return exports;})();
modules["shared/questionPresentation.ts"]=(function(){var exports={};var aliases={"../lib/questionMath.ts":"lib/questionMath.ts"};var require=(n)=>n==="katex"?katexFacade:n==="katex/contrib/mhchem"?{}:modules[aliases[n]];
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.optionLabel = optionLabel;
exports.showOptionText = showOptionText;
exports.showOptionLabels = showOptionLabels;
exports.recognizePathFamily = recognizePathFamily;
exports.pathPresentation = pathPresentation;
exports.resolveNumericStyles = resolveNumericStyles;
exports.resolveMathDirection = resolveMathDirection;
exports.resolveContentDirection = resolveContentDirection;
exports.resolveDeclaredDirection = resolveDeclaredDirection;
exports.resolveQuestionDirection = resolveQuestionDirection;
exports.resolveChoiceDirection = resolveChoiceDirection;
exports.resolveOptionLabelIndex = resolveOptionLabelIndex;
exports.assessmentOptionLabel = assessmentOptionLabel;
exports.stripDuplicateOptionLabel = stripDuplicateOptionLabel;
const questionMath_ts_1 = require("../lib/questionMath.ts");
function optionLabel(index, presentation, legacyText, legacyLatin = false) {
    const custom = presentation?.optionLabels?.[index]?.trim();
    if (custom)
        return custom;
    if (!presentation && legacyText && /^[a-d]$/i.test(legacyText.trim()))
        return legacyText.trim().toUpperCase();
    const latin = presentation?.optionLabelStyle === 'latin' || (!presentation && legacyLatin);
    return (latin ? ['A', 'B', 'C', 'D', 'E', 'F'] : ['أ', 'ب', 'ج', 'د', 'هـ', 'و'])[index] || String(index + 1);
}
function showOptionText(presentation, embedded) {
    return presentation?.showOptionText ?? !embedded;
}
function showOptionLabels(presentation, embedded) {
    return embedded || presentation?.showOptionLabels !== false;
}
function pathFamily(value) {
    const path = (value ?? '').trim().toLowerCase().replace(/[\u064B-\u065F]/g, '');
    if (/(^|[\s_-])(tahsili|tah)([\s_-]|$)/.test(path) || /تحصيلي/.test(path))
        return 'tahsili';
    if (/(^|[\s_-])(qudrat|qudurat|qdr)([\s_-]|$)/.test(path) || /قدرات/.test(path))
        return 'qudurat';
    if (/(^|[\s_-])(nafes|nafis)([\s_-]|$)/.test(path) || /نافس/.test(path))
        return 'nafes';
    return undefined;
}
/** A recognized taxonomy code is authoritative; a display name is only a fallback. */
function recognizePathFamily(code, name) {
    return pathFamily(code) ?? pathFamily(name);
}
/**
 * Owner rule: Tahsili always A B C D (LTR), Qudurat always Arabic labels
 * (RTL). A stored presentation from an older wrong default must not win
 * over the path convention; other presentation fields are preserved.
 */
function pathPresentation(presentation, pathText) {
    const family = recognizePathFamily(pathText);
    if (family !== 'tahsili' && family !== 'qudurat')
        return family === 'nafes' && presentation?.mathDirection === 'rtl'
            ? { ...presentation, numericStyle: presentation.numericStyle ?? 'context' }
            : presentation ?? undefined;
    const { optionLabels, ...rest } = presentation ?? {};
    // Label-only questions depend on the stored symbolic identifiers.
    const labels = presentation?.showOptionText === false && optionLabels?.some(Boolean) ? { optionLabels } : {};
    return family === 'tahsili'
        ? { ...rest, ...labels, optionLabelStyle: 'latin', mathDirection: 'ltr', numericStyle: rest.numericStyle ?? 'context' }
        : { ...rest, ...labels, optionLabelStyle: 'arabic', mathDirection: 'rtl', numericStyle: rest.numericStyle ?? 'context' };
}
/** Word-like display only: prose script and mathematical direction are
 * separate. Explicit settings override context without rewriting the source. */
function resolveNumericStyles(presentation, proseDirection, mathDirection) {
    const mode = presentation?.numericStyle ?? 'preserve';
    if (mode !== 'context')
        return { text: mode, math: mode };
    const modeFor = (direction) => direction === 'rtl' ? 'arabic-indic' : 'western';
    return { text: modeFor(proseDirection ?? mathDirection), math: modeFor(mathDirection) };
}
function resolveMathDirection(presentation) {
    return presentation?.mathDirection === 'rtl' ? 'rtl' : 'ltr';
}
const ARABIC_LETTER = /[\u0620-\u064A\u066E-\u06D3\u06D5\u06E5-\u06E6\u06EE-\u06EF\u06FA-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u;
const LATIN_LETTER = /\p{Script=Latin}/u;
const HTML_TAG = /<[^>]*>/g;
const HTML_ENTITY = /&(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#[xX][0-9a-fA-F]+);/g;
/**
 * Direction of the authored text itself, taken from its own script instead of
 * the Arabic interface around it. English stems, choices, passages and
 * explanations are laid out left-to-right so their punctuation, numbers and
 * words keep the stored order; Arabic text keeps the page direction, and
 * content with no letters at all (a bare number, symbol or formula) inherits
 * it. Math segments are ignored so LaTeX commands never decide direction.
 */
function resolveContentDirection(value, preferEnglishLead = false) {
    if (!value)
        return undefined;
    const prose = (0, questionMath_ts_1.splitMathSegments)(value)
        .filter(segment => segment.kind !== 'math')
        .map(segment => segment.value)
        .join(' ')
        .replace(HTML_TAG, ' ')
        .replace(HTML_ENTITY, ' ');
    // A trailing Arabic note must not reverse coordinates in an English prompt.
    if (preferEnglishLead && prose.search(LATIN_LETTER) >= 0 &&
        prose.search(LATIN_LETTER) < prose.search(ARABIC_LETTER))
        return 'ltr';
    if (ARABIC_LETTER.test(prose))
        return 'rtl';
    return LATIN_LETTER.test(prose) ? 'ltr' : undefined;
}
/**
 * The question's own language, as its author or path states it. Latin option
 * labels mark an English question, Arabic labels an Arabic one; a stored math
 * direction stands in when no label style is set. This is only a fallback for
 * text that has no letters of its own, never an override of them.
 */
function resolveDeclaredDirection(presentation) {
    if (presentation?.optionLabelStyle === 'latin')
        return 'ltr';
    if (presentation?.optionLabelStyle === 'arabic')
        return 'rtl';
    if (presentation?.mathDirection === 'ltr' || presentation?.mathDirection === 'rtl') {
        return presentation.mathDirection;
    }
    return undefined;
}
/**
 * Direction of one authored value: its own script decides, and a value with no
 * letters at all (a bare number, symbol or formula) takes the question's own
 * language instead of the Arabic page around it. Undefined means the page
 * decides, as before.
 */
function resolveQuestionDirection(value, presentation) {
    return resolveContentDirection(value, presentation?.mathDirection === 'ltr') ?? resolveDeclaredDirection(presentation);
}
/**
 * Choice labels and prose are separate axes. A declared Latin/Arabic label
 * convention controls the tile reading order, not the stem language or the
 * direction used to typeset formulas. Unlabelled legacy rows keep their
 * prose-first fallback.
 */
function resolveChoiceDirection(stem, presentation) {
    if (presentation?.optionLabelStyle === 'latin')
        return 'ltr';
    if (presentation?.optionLabelStyle === 'arabic')
        return 'rtl';
    return resolveQuestionDirection(stem, presentation) ?? 'rtl';
}
/**
 * Default labels follow the shuffled display order (A, B, C...). Authored
 * custom labels are stored against the persisted option index instead, so they
 * must keep following their original option identity after shuffling.
 */
function resolveOptionLabelIndex(presentation, optionIndex, displayIndex, forceOriginalIndex = false) {
    const hasCustomLabels = Boolean(presentation?.optionLabels?.some((label) => label.trim()));
    return forceOriginalIndex || hasCustomLabels ? optionIndex : displayIndex;
}
/** Both attempt and review use the same pinned scope, never aggregate subject results. */
function assessmentOptionLabel(title, question, option, displayIndex) {
    const path = question.pathCode?.trim().toLowerCase();
    const tahsili = recognizePathFamily(path || title) === 'tahsili';
    const embedded = question.optionsEmbeddedInImage;
    const presentation = pathPresentation(question.learnerPresentation, path ?? (tahsili ? 'tahsili' : undefined));
    // Numbering or math direction alone does not pin a label convention.
    const labelPresentation = presentation?.optionLabelStyle || presentation?.optionLabels?.some(label => label.trim()) ? presentation : undefined;
    const legacyLatin = tahsili || (embedded && question.options.some(item => /^[a-d]$/i.test(item.text.trim())));
    return optionLabel(resolveOptionLabelIndex(presentation, option.index, displayIndex, embedded || tahsili), labelPresentation, embedded ? option.text : undefined, legacyLatin);
}
/**
 * Only an explicitly punctuated pure label matching an actually rendered chip
 * is redundant. Bare letters may be variables, and prefixes or mismatched
 * labels could be authored answer content; keep them exactly intact.
 */
function stripDuplicateOptionLabel(text, label, hasArtwork, chipVisible = false) {
    const value = (text ?? '').trim();
    const chip = label.trim();
    if (!hasArtwork || !chipVisible || !chip || !value)
        return value;
    const marked = [`(${chip})`, `[${chip}]`, `${chip})`, `${chip}.`, `${chip}:`, `${chip}：`];
    return marked.includes(value) ? '' : value;
}

return exports;})();
modules["features/questionbank/utils/questionAuthoringMathWarnings.ts"]=(function(){var exports={};var aliases={"../../../shared/questionPresentation.ts":"shared/questionPresentation.ts","../../../lib/questionMathAuthoring.ts":"lib/questionMathAuthoring.ts"};var require=(n)=>n==="katex"?katexFacade:n==="katex/contrib/mhchem"?{}:modules[aliases[n]];
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inspectAuthoringMath = inspectAuthoringMath;
exports.assertQuestionMathApprovalReady = assertQuestionMathApprovalReady;
exports.inspectImportAuthoringMath = inspectImportAuthoringMath;
exports.authoringMathWarningLabel = authoringMathWarningLabel;
exports.confirmAuthoringMathWarnings = confirmAuthoringMathWarnings;
const questionPresentation_ts_1 = require("../../../shared/questionPresentation.ts");
const questionMathAuthoring_ts_1 = require("../../../lib/questionMathAuthoring.ts");
function object(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
}
/** Accept canonical authoring version(s), not learner answers or other records. */
function inspectAuthoringMath(versions, effectivePresentation) {
    const fields = [];
    versions.slice(0, 100).forEach((value, index) => {
        const version = object(value);
        const mathDirection = (effectivePresentation?.mathDirection ?? object(object(version.sourceMeta).learnerPresentation).mathDirection) === 'rtl' ? 'rtl' : 'ltr';
        const prefix = versions.length > 1 ? `سؤال ${index + 1} — ` : '';
        const add = (label, content) => {
            if (typeof content === 'string' && content.trim())
                fields.push({ label: prefix + label, value: content, mathDirection });
        };
        add('نص السؤال', version.text);
        add('القطعة', object(version.sourceMeta).passage);
        add('الشرح', version.explanation);
        add('التلميح', version.hint);
        add('استراتيجية الحل', version.solvingStrategy);
        if (Array.isArray(version.options))
            version.options.slice(0, 12).forEach((option, i) => add(`الخيار ${i + 1}`, object(option).text));
    });
    return (0, questionMathAuthoring_ts_1.lintQuestionMathFields)(fields);
}
/** Client-side approval preflight: one exact staff revision, no approval if the
 * renderer cannot certify its formula syntax. The Go workflow separately
 * checks the matching revision under lock. This is not a trusted server-side
 * TeX evaluator and does not alter already published versions. */
function assertQuestionMathApprovalReady(question, expectedId, expectedVersion) {
    if (question.id !== expectedId || question.currentVersion !== expectedVersion || question.version?.version !== expectedVersion) {
        throw Error('تغيّر الإصدار الحالي للسؤال. افتح أحدث إصدار وأعد المراجعة قبل الاعتماد.');
    }
    if (!question.pathCode?.trim())
        throw Error('تعذر تحديد المسار المعتمد للسؤال؛ أعد تحميل التفاصيل قبل الاعتماد.');
    if (!Array.isArray(question.options) || question.options.length > 12 || typeof question.version.text !== 'string') {
        throw Error('لم يكتمل فحص محتوى الإصدار؛ أعد فتح السؤال قبل الاعتماد.');
    }
    const effective = (0, questionPresentation_ts_1.pathPresentation)(question.learnerPresentation, question.pathCode);
    const warnings = inspectAuthoringMath([{ ...question.version, options: question.options }], effective);
    if (warnings.length) {
        throw Error('لا يمكن الاعتماد من الواجهة قبل مراجعة الصيغ الرياضية:\n' + warnings.slice(0, 5).map(authoringMathWarningLabel).join('\n'));
    }
}
/**
 * Each question gets its own bounded lint budget. Yield between questions so
 * a large import doesn't freeze the browser; stop if the draft changes.
 */
async function inspectImportAuthoringMath(versions, isCurrent = () => true) {
    const warnings = [];
    for (let i = 0; i < Math.min(versions.length, 100); i++) {
        if (!isCurrent())
            return null;
        const prefix = `سؤال ${i + 1} — `;
        const questionWarnings = inspectAuthoringMath([versions[i]]);
        warnings.push(...questionWarnings.map(w => ({ ...w, label: prefix + w.label })));
        // Yield to input/render tasks, not just the microtask queue.
        if (i + 1 < versions.length)
            await new Promise(resolve => setTimeout(resolve, 0));
    }
    return isCurrent() ? warnings : null;
}
function authoringMathWarningLabel(warning) {
    const message = warning.warning === 'invalid_tex' ? 'صياغة LaTeX غير قابلة للتحليل؛ راجع المعاينة'
        : warning.warning === 'unsupported_rtl' ? 'تحتاج الصيغة مراجعة العرض العربي؛ الصيغة محفوظة دون تغيير، استخدم صيغة مدعومة أو LTR عند ملاءمته'
            : warning.warning === 'ambiguous_tex_argument' ? 'رقم في أس أو دليل سفلي أو جذر بلا تجميع واضح؛ ضع الأقواس المعقوفة لتحديد المقصود، مثل x^{-2} أو x^{12} أو x^{1}2'
                : warning.warning === 'unclosed_delimiter' ? 'علامة بداية أو نهاية المعادلة غير مكتملة'
                    : 'لم يكتمل الفحص المحلي بسبب حد المعالجة؛ ليست نتيجة خطأ، راجع السؤال يدويًا';
    return `${warning.label}: ${message}`;
}
/** Never alter or silently reject legacy content; author must explicitly confirm
 * continuing with a draft when the syntax checker cannot certify it. */
async function confirmAuthoringMathWarnings(warnings, askConfirm) {
    const syntaxWarnings = warnings.filter(warning => warning.warning !== 'limit');
    if (!syntaxWarnings.length)
        return true;
    const summary = syntaxWarnings.slice(0, 5).map(authoringMathWarningLabel).join('\n');
    const remainder = syntaxWarnings.length > 5 ? `\nو${syntaxWarnings.length - 5} تنبيهات أخرى.` : '';
    return askConfirm(`تنبيه قبل الحفظ: الصياغة الرياضية تحتاج مراجعة.\n${summary}${remainder}\n\nهل تريد متابعة حفظ المسودة دون اعتمادها؟`);
}

return exports;})();
var inspectQuestion=function(q){var presentation=modules["shared/questionPresentation.ts"].pathPresentation(q.learnerPresentation,q.pathCode);return modules["features/questionbank/utils/questionAuthoringMathWarnings.ts"].inspectAuthoringMath([{text:q.text,sourceMeta:{passage:q.passage},explanation:q.explanation,hint:q.hint,solvingStrategy:q.solvingStrategy,options:q.options.map(text=>({text}))}],presentation);};
