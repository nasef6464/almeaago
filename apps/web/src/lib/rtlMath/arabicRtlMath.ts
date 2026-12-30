export type RtlMathDigitsMode = 'preserve' | 'arabic-indic' | 'western';

export interface RtlMathRenderOptions {
  digits?: RtlMathDigitsMode;
  displayMode?: boolean;
}

type AstNode =
  | { kind: 'row'; items: AstNode[] }
  | { kind: 'num'; value: string }
  | { kind: 'ident'; value: string; latin: boolean }
  | { kind: 'op'; symbol: string; raw: string }
  | { kind: 'text'; value: string }
  | { kind: 'paren'; open: string; close: string; body: AstNode }
  | { kind: 'abs'; body: AstNode }
  | { kind: 'decoration'; decoration: 'overline' | 'overleftarrow' | 'overrightarrow' | 'overleftrightarrow'; body: AstNode }
  | { kind: 'frac'; num: AstNode; den: AstNode }
  | { kind: 'sqrt'; index: AstNode | null; body: AstNode }
  | { kind: 'script'; base: AstNode; sup: AstNode | null; sub: AstNode | null };

export interface LexToken {
  type: 'cmd' | 'num' | 'ident' | 'op' | 'lbrace' | 'rbrace' | 'lbrack' | 'rbrack' | 'lparen' | 'rparen' | 'pipe' | 'caret' | 'under' | 'textlit';
  value: string;
}
const COMMAND_OPS: Readonly<Record<string, string>> = {
  times: '×', div: '÷', pm: '±', mp: '∓', cdot: '·',
  lt: '<', gt: '>', le: '≤', leq: '≤', ge: '≥', geq: '≥', neq: '≠', ne: '≠', approx: '≈', infty: '∞', degree: '°', circ: '∘',
  equiv: '≡', sim: '∼', simeq: '≃', congruent: '≅', cong: '≅', perp: '⊥', parallel: '∥',
  angle: '∠', triangle: '△', square: '□', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
  forall: '∀', exists: '∃', neg: '¬', land: '∧', lor: '∨',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', theta: 'θ', pi: 'π', lambda: 'λ', mu: 'μ', sigma: 'σ', omega: 'ω',
  Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω',
};
const SIMPLE_OPS = new Set(['+', '-', '=', '<', '>', ',', ':', '؛', '،', '!', '/', '*', '%', '°']);
const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const DIGIT_RUN_RE = /^[0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.\u066B][0-9\u0660-\u0669\u06F0-\u06F9]+)?/;
const IDENT_RUN_RE = /^[A-Za-z]+|^[\u0621-\u065F\u0671-\u06D3]+/;

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function formatDigitsForRtl(value: string, mode: RtlMathDigitsMode = 'preserve'): string {
  if (mode === 'preserve') return value;
  if (mode === 'arabic-indic') {
    return value
      .replace(/[0-9]/g, (d) => String.fromCodePoint(0x0660 + Number(d)))
      .replace(/(\d|[\u0660-\u0669])\.([\d\u0660-\u0669])/g, '$1٫$2');
  }
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String((d.codePointAt(0) ?? 0x0660) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String((d.codePointAt(0) ?? 0x06f0) - 0x06f0))
    .replace(/\u066B/g, '.');
}

function readBalancedBraces(src: string, openIdx: number): { text: string; nextIdx: number } {
  let depth = 0;
  let i = openIdx;
  while (i < src.length) {
    if (src[i] === '\\' && i + 1 < src.length) {
      i += 2;
      continue;
    }
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return { text: src.slice(openIdx + 1, i), nextIdx: i + 1 };
    }
    i += 1;
  }
  throw new Error('Unclosed text group');
}

function tokenizeLatex(input: string): LexToken[] {
  const tokens: LexToken[] = [];
  let i = 0;
  while (i < input.length) {
    if (/\s/.test(input[i])) { i += 1; continue; }
    const ch = input[i];
    if (ch === '\\') {
      const rest = input.slice(i + 1);
      if (rest.startsWith('{') || rest.startsWith('}') || rest.startsWith('|')) {
        tokens.push({ type: rest[0] === '|' ? 'pipe' : 'op', value: rest[0] });
        i += 2;
        continue;
      }
      const cmdMatch = /^[A-Za-z]+/.exec(rest);
      if (cmdMatch) {
        const cmd = cmdMatch[0];
        i += 1 + cmd.length;
        if (cmd === 'text' || cmd === 'mathrm' || cmd === 'textbf') {
          while (i < input.length && /\s/.test(input[i])) i += 1;
          if (input[i] === '{') {
            const grp = readBalancedBraces(input, i);
            if (/[\\{}]/.test(grp.text)) throw new Error('Nested text command requires explicit support');
            tokens.push({ type: 'textlit', value: grp.text });
            i = grp.nextIdx;
            continue;
          }
        }
        if (cmd === 'left' || cmd === 'right') {
          while (i < input.length && /\s/.test(input[i])) i += 1;
          const next = input[i];
          if (next === '(' || next === ')' || next === '[' || next === ']' || next === '|') {
            tokens.push({ type: next === '|' ? 'pipe' : next === '(' ? 'lparen' : next === ')' ? 'rparen' : next === '[' ? 'lbrack' : 'rbrack', value: next });
            i += 1;
          } else if (next === '\\' && (input[i + 1] === '{' || input[i + 1] === '}' || input[i + 1] === '|')) {
            tokens.push({ type: input[i + 1] === '|' ? 'pipe' : 'op', value: input[i + 1] });
            i += 2;
          }
          else { throw new Error('Unsupported scalable delimiter'); }
          continue;
        }
        tokens.push({ type: 'cmd', value: cmd });
        continue;
      }
      if (i + 1 < input.length && /[,;:! ]/.test(input[i + 1])) { i += 2; }
      else { throw new Error('Unsupported escaped symbol'); }
      continue;
    }
    const numMatch = DIGIT_RUN_RE.exec(input.slice(i));
    if (numMatch) { tokens.push({ type: 'num', value: numMatch[0] }); i += numMatch[0].length; continue; }
    const identMatch = IDENT_RUN_RE.exec(input.slice(i));
    if (identMatch) { tokens.push({ type: 'ident', value: identMatch[0] }); i += identMatch[0].length; continue; }
    const charMap: Record<string, LexToken['type']> = {
      '{': 'lbrace', '}': 'rbrace', '[': 'lbrack', ']': 'rbrack', '(': 'lparen', ')': 'rparen', '|': 'pipe', '^': 'caret', '_': 'under',
    };
    tokens.push({ type: charMap[ch] ?? 'op', value: ch });
    i += 1;
  }
  return tokens;
}

class LatexParser {
  private pos = 0;
  private readonly tokens: LexToken[];
  constructor(tokens: LexToken[]) { this.tokens = tokens; }
  private peek() { return this.tokens[this.pos]; }
  private consume() { const tok = this.tokens[this.pos]; this.pos += 1; return tok; }

  parseSequence(stopTypes: ReadonlySet<string>): AstNode {
    const items: AstNode[] = [];
    while (this.pos < this.tokens.length) {
      const tok = this.peek();
      if (tok && stopTypes.has(tok.type)) break;
      const atom = this.parseScriptedAtom();
      if (atom) items.push(atom);
    }
    return items.length === 1 ? items[0] : { kind: 'row', items };
  }

  private parseScriptedAtom(): AstNode | null {
    const base = this.parseAtom();
    if (!base) return null;
    let sup: AstNode | null = null;
    let sub: AstNode | null = null;
    while (this.pos < this.tokens.length) {
      const next = this.peek();
      if (next?.type === 'caret' && !sup) {
        this.consume();
        sup = this.parseArg();
      } else if (next?.type === 'under' && !sub) {
        this.consume();
        sub = this.parseArg();
      } else {
        break;
      }
    }
    return sup || sub ? { kind: 'script', base, sup, sub } : base;
  }

  private parseArg(): AstNode {
    const tok = this.peek();
    if (!tok || ['rbrace', 'rparen', 'rbrack', 'caret', 'under'].includes(tok.type)) throw new Error('Missing argument');
    if (tok.type === 'lbrace') {
      this.consume();
      const inner = this.parseSequence(new Set(['rbrace']));
      if (this.peek()?.type !== 'rbrace') throw new Error('Unclosed group');
      this.consume();
      return inner;
    }
    // In TeX a non-braced argument is a single token. Numeric/identifier
    // runs and parenthesized expressions could otherwise be reinterpreted.
    if ((['num','ident'].includes(tok.type) && Array.from(tok.value).length > 1)
      || ['lparen','lbrack'].includes(tok.type)) throw new Error('Use braces for a multi-token argument');
    return this.parseAtom() ?? { kind: 'text', value: '' };
  }

  private hasMatchingAhead(targetType: string): boolean {
    let depth = 0;
    for (let idx = this.pos; idx < this.tokens.length; idx += 1) {
      const t = this.tokens[idx];
      if (t.type === 'lbrace' || t.type === 'lparen' || t.type === 'lbrack') depth += 1;
      else if (t.type === 'rbrace' || t.type === 'rparen' || t.type === 'rbrack') {
        if (depth === 0 && t.type === targetType) return true;
        if (depth === 0) return false;
        depth -= 1;
      } else if (depth === 0 && t.type === targetType) {
        return true;
      }
    }
    return false;
  }

  private parseAtom(): AstNode | null {
    const tok = this.consume();
    if (!tok) return null;

    if (tok.type === 'lbrace') {
      const inner = this.parseSequence(new Set(['rbrace']));
      if (this.peek()?.type !== 'rbrace') throw new Error('Unclosed group');
      this.consume();
      return inner;
    }
    if (tok.type === 'lparen') {
      const inner = this.parseSequence(new Set(['rparen', 'rbrace']));
      if (this.peek()?.type !== 'rparen') throw new Error('Unclosed parenthesis');
      this.consume();
      return { kind: 'paren', open: '(', close: ')', body: inner };
    }
    if (tok.type === 'lbrack') {
      const inner = this.parseSequence(new Set(['rbrack', 'rbrace']));
      if (this.peek()?.type !== 'rbrack') throw new Error('Unclosed bracket');
      this.consume();
      return { kind: 'paren', open: '[', close: ']', body: inner };
    }
    if (tok.type === 'pipe') {
      if (this.hasMatchingAhead('pipe')) {
        const inner = this.parseSequence(new Set(['pipe', 'rbrace']));
        if (this.peek()?.type === 'pipe') this.consume();
        return { kind: 'abs', body: inner };
      }
      return { kind: 'op', symbol: '|', raw: '|' };
    }
    if (['rbrace', 'rparen', 'rbrack', 'caret', 'under'].includes(tok.type)) throw new Error('Unexpected delimiter or repeated script');
    if (tok.type === 'textlit') return { kind: 'text', value: tok.value };
    if (tok.type === 'num') return { kind: 'num', value: tok.value };
    if (tok.type === 'ident') return { kind: 'ident', value: tok.value, latin: /^[A-Za-z]+$/.test(tok.value) };
    if (tok.type === 'cmd') return this.parseCommand(tok.value);
    if (SIMPLE_OPS.has(tok.value)) return { kind: 'op', symbol: tok.value, raw: tok.value };
    return { kind: 'op', symbol: tok.value, raw: tok.value };
  }

  private parseCommand(cmd: string): AstNode {
    if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
      const num = this.parseArg();
      const den = this.parseArg();
      return { kind: 'frac', num, den };
    }
    if (cmd === 'sqrt') {
      let index: AstNode | null = null;
      if (this.peek()?.type === 'lbrack') {
        this.consume();
        index = this.parseSequence(new Set(['rbrack', 'rbrace']));
        if (this.peek()?.type !== 'rbrack') throw new Error('Unclosed bracket');
      this.consume();
      }
      return { kind: 'sqrt', index, body: this.parseArg() };
    }
    if (cmd === 'overline' || cmd === 'overleftarrow' || cmd === 'overrightarrow' || cmd === 'overleftrightarrow') {
      return { kind: 'decoration', decoration: cmd, body: this.parseArg() };
    }
    if (Object.hasOwn(COMMAND_OPS, cmd)) return { kind: 'op', symbol: COMMAND_OPS[cmd], raw: `\\${cmd}` };
    throw new Error('Unsupported RTL TeX command');
  }
}

function renderSqrtSvg(): string {
  return (
    '<svg class="almeaa-rtl-sqrt-svg" aria-hidden="true" viewBox="0 0 16 100" preserveAspectRatio="none">' +
    '<path d="M -0.4 0.8 L 6.2 95 L 11.4 55 L 15 62" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
    '</svg>'
  );
}

function renderNode(node: AstNode, digits: RtlMathDigitsMode): string {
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
      const formatted = escapeHtml(formatDigitsForRtl(node.value, digits));
      const cls = ARABIC_CHAR_RE.test(node.value) ? 'almeaa-rtl-text-run' : 'almeaa-rtl-text-ltr';
      const dir = ARABIC_CHAR_RE.test(node.value) ? 'rtl' : 'ltr';
      return `<span class="${cls}" dir="${dir}">${formatted}</span>`;
    }
    case 'op':
      return `<span class="almeaa-rtl-op">${escapeHtml(node.symbol)}</span>`;
    case 'paren':
      return (
        `<span class="almeaa-rtl-paren">` +
        `<span class="almeaa-rtl-delims">${escapeHtml(node.open)}</span>` +
        `${renderNode(node.body, digits)}` +
        `<span class="almeaa-rtl-delims">${escapeHtml(node.close)}</span>` +
        `</span>`
      );
    case 'abs':
      return `<span class="almeaa-rtl-abs">${renderNode(node.body, digits)}</span>`;
    case 'decoration':
      return `<span class="almeaa-rtl-decoration almeaa-rtl-decoration--${node.decoration}"><span class="almeaa-rtl-decoration-mark" aria-hidden="true"></span><span>${renderNode(node.body, digits)}</span></span>`;
    case 'frac':
      return (
        `<span class="almeaa-rtl-frac">` +
        `<span class="almeaa-rtl-frac-num">${renderNode(node.num, digits)}</span>` +
        `<span class="almeaa-rtl-frac-den">${renderNode(node.den, digits)}</span>` +
        `</span>`
      );
    case 'sqrt': {
      const idxHtml = node.index ? `<span class="almeaa-rtl-sqrt-index">${renderNode(node.index, digits)}</span>` : '';
      const signCls = node.index ? 'almeaa-rtl-sqrt-sign almeaa-rtl-sqrt-sign--indexed' : 'almeaa-rtl-sqrt-sign';
      return (
        `<span class="almeaa-rtl-sqrt">` +
        `<span class="${signCls}">${idxHtml}${renderSqrtSvg()}</span>` +
        `<span class="almeaa-rtl-sqrt-body">${renderNode(node.body, digits)}</span>` +
        `</span>`
      );
    }
    case 'script': {
      const baseHtml = renderNode(node.base, digits);
      if (node.sup && node.sub) {
        return (
          `<span class="almeaa-rtl-scripts">` +
          `<span class="almeaa-rtl-scripts-base">${baseHtml}</span>` +
          `<span class="almeaa-rtl-scripts-stack">` +
          `<sup class="almeaa-rtl-sup">${renderNode(node.sup, digits)}</sup>` +
          `<sub class="almeaa-rtl-sub">${renderNode(node.sub, digits)}</sub>` +
          `</span></span>`
        );
      }
      const scriptHtml = node.sup
        ? `<sup class="almeaa-rtl-sup">${renderNode(node.sup, digits)}</sup>`
        : `<sub class="almeaa-rtl-sub">${renderNode(node.sub as AstNode, digits)}</sub>`;
      return `<span class="almeaa-rtl-scripts"><span class="almeaa-rtl-scripts-base">${baseHtml}</span>${scriptHtml}</span>`;
    }
  }
}

function parseBoundedRtl(latex: string): AstNode {
    if (latex.length > 4096) throw new Error('RTL expression too long');
    const tokens = tokenizeLatex(latex.trim());
    if (tokens.length > 512) throw new Error('RTL expression too complex');
    let depth = 0;
    for (const token of tokens) {
      if (['lbrace', 'lparen', 'lbrack'].includes(token.type)) depth += 1;
      if (['rbrace', 'rparen', 'rbrack'].includes(token.type)) depth -= 1;
      if (depth > 48 || depth < 0) throw new Error('Unbalanced or excessive nesting');
    }
    if (depth !== 0 || !tokens.length) throw new Error('Unbalanced or empty expression');
    return new LatexParser(tokens).parseSequence(new Set());
}

/** Shared parser capability check for renderer and authoring preflight. */
export function isRtlLatexSupported(latex: string): boolean {
  try { parseBoundedRtl(latex); return true; } catch { return false; }
}

/**
 * Display contract for one stored expression: the RTL renderer when it supports
 * the syntax, otherwise the LTR KaTeX fallback. The fallback is a rendering
 * path, never a message to the student; the review warning in
 * renderRtlLatexExpression stays for authoring tools only.
 */
export function resolveRtlMathRenderMode(latex: string): 'rtl' | 'ltr' {
  return isRtlLatexSupported(latex) ? 'rtl' : 'ltr';
}

/**
 * Renders a pure LaTeX Qudurat math expression into deterministic, XSS-safe RTL HTML+SVG.
 * The unsupported-expression notice is a review aid: the question display path
 * checks resolveRtlMathRenderMode first and renders unsupported syntax through
 * the LTR KaTeX fallback instead.
 */
export function renderRtlLatexExpression(latex: string, options: RtlMathRenderOptions = {}): string {
  const digits = options.digits ?? 'preserve';
  let ast: AstNode;
  try {
    ast = parseBoundedRtl(latex);
  } catch {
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

/**
 * Escapes all prose safely (preserving inequalities such as < and > without HTML tag truncation)
 * and renders inline/display LaTeX segments ($...$, $$...$$, \(...\), \[...\]) in RTL.
 */
export function renderRtlMathText(rawText: string, options: RtlMathRenderOptions = {}): string {
  if (!rawText) return '';
  const digits = options.digits ?? 'preserve';
  const mathSegmentRe = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g;
  const parts: string[] = [];
  let cursor = 0;

  for (const match of rawText.matchAll(mathSegmentRe)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      parts.push(escapeHtml(formatDigitsForRtl(rawText.slice(cursor, start), digits)));
    }
    const isDisplay = match[1] !== undefined || match[2] !== undefined;
    const expr = match[1] ?? match[2] ?? match[3] ?? match[4] ?? '';
    parts.push(renderRtlLatexExpression(expr, { digits, displayMode: isDisplay }));
    cursor = start + match[0].length;
  }

  if (cursor < rawText.length) {
    parts.push(escapeHtml(formatDigitsForRtl(rawText.slice(cursor), digits)));
  }

  return `<span class="almeaa-rtl-text" dir="rtl">${parts.join('')}</span>`;
}
