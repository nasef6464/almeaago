const DEFAULT_MAX_SVG_BYTES = 1_048_576;
const DEFAULT_SCALE = 3;
const DEFAULT_QUALITY = 0.92;
const DEFAULT_MAX_DIMENSION = 4096;
const DEFAULT_LOGICAL_WIDTH = 600;
const DEFAULT_LOGICAL_HEIGHT = 400;
const DEFAULT_FONT_FAMILY = 'Tajawal';
const SVG_NS = 'http://www.w3.org/2000/svg';

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  quot: '"', apos: "'", lt: '<', gt: '>', amp: '&', colon: ':', tab: '\t', newline: '\n', nbsp: ' ',
};
const BLOCKED_ELEMENTS = new Set([
  'script', 'foreignobject', 'iframe', 'object', 'embed', 'applet', 'frame', 'frameset',
  'portal', 'meta', 'link', 'base', 'form', 'input', 'button', 'textarea', 'select',
  'audio', 'video', 'canvas', 'handler', 'listener', 'animate', 'animatemotion', 'animatetransform', 'set',
]);
const FORBIDDEN_URL_ATTRS = new Set(['src', 'action', 'formaction', 'poster', 'data', 'base']);
const URL_INSPECTED_ATTRS = new Set([
  'style', 'fill', 'stroke', 'clip-path', 'mask', 'filter', 'marker-start', 'marker-mid', 'marker-end', 'cursor',
]);
const INTERNAL_FRAGMENT_RE = /^#[A-Za-z_][A-Za-z0-9_.:-]*$/;
const SAFE_DATA_FONT_URL_RE =
  /^data:(?:font\/(?:woff2?|ttf|otf)|application\/(?:font-woff2?|x-font-ttf|vnd\.ms-fontobject));base64,[A-Za-z0-9+/=]+$/i;
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const INVISIBLE_OR_SPACE_RE = /[\s\u0000-\u001f\u007f]+/g;
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_.:-]*/;

export interface SvgSanitizeOptions { maxBytes?: number }
export interface SvgSanitizeSuccess { ok: true; sanitizedSvg: string; width: number | null; height: number | null }
export interface SvgSanitizeFailure { ok: false; sanitizedSvg: ''; reasons: string[] }
export type SvgSanitizeResult = SvgSanitizeSuccess | SvgSanitizeFailure;

export interface FigureNumberValidationOptions {
  figureFacts?: readonly (string | number)[];
  questionText?: string;
  allowedNumbers?: readonly (string | number)[];
}
export interface FigureNumberValidationResult {
  valid: boolean; svgNumbers: string[]; allowedNumbers: string[]; unexpectedNumbers: string[];
}
export interface FontFaceSetLike {
  readonly ready: Promise<unknown>;
  load?: (font: string, text?: string) => Promise<unknown>;
  check?: (font: string, text?: string) => boolean;
}
export interface CanvasRenderingContextLike {
  imageSmoothingEnabled?: boolean;
  imageSmoothingQuality?: 'low' | 'medium' | 'high';
  clearRect?: (x: number, y: number, width: number, height: number) => void;
  drawImage: (image: CanvasImageSource, dx: number, dy: number, dw: number, dh: number) => void;
}
export interface CanvasLike {
  width: number; height: number;
  getContext: (contextId: '2d') => CanvasRenderingContextLike | null;
  toBlob: (callback: (blob: Blob | null) => void, type?: string, quality?: number) => void;
}
export interface LoadedSvgImage { source: CanvasImageSource; width: number; height: number }
export interface RenderSvgToWebpOptions {
  scale?: number; quality?: number; maxDimension?: number; fontFamily?: string; fontFaceCss?: string;
  documentFonts?: FontFaceSetLike;
  createCanvas?: (width: number, height: number) => CanvasLike;
  loadImage?: (blob: Blob) => Promise<LoadedSvgImage>;
}
export interface RenderSvgToWebpResult {
  blob: Blob; mimeType: 'image/webp'; width: number; height: number;
  logicalWidth: number; logicalHeight: number; scale: number; sizeBytes: number; tajawalReady: boolean;
}

interface ParsedAttr { name: string; localName: string; value: string }
type SvgToken =
  | { kind: 'text'; raw: string; start: number; end: number }
  | { kind: 'trivia'; start: number; end: number }
  | { kind: 'startTag'; name: string; localName: string; attrs: ParsedAttr[]; selfClosing: boolean; start: number; end: number }
  | { kind: 'endTag'; name: string; localName: string; start: number; end: number };

const localNameOf = (name: string): string => {
  const idx = name.indexOf(':');
  return (idx >= 0 ? name.slice(idx + 1) : name).toLowerCase();
};
const skipWs = (src: string, idx: number): number => {
  while (idx < src.length && /\s/.test(src[idx])) idx += 1;
  return idx;
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x([0-9a-f]+)|#([0-9]+)|([a-z]+));?/gi, (full, _b, hex, dec, named) => {
    if (hex || dec) {
      const code = Number.parseInt(hex || dec, hex ? 16 : 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return named ? NAMED_ENTITIES[named.toLowerCase()] ?? full : full;
  });
}

function decodeCss(value: string): string {
  return value
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\\([0-9a-f]{1,6})\s?|\\([^\r\n\f])/gi, (_m, hex, esc) => {
      if (!hex) return esc ?? '';
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function scanTag(source: string, start: number): { token?: SvgToken; nextIndex: number; error?: string } {
  if (source.startsWith('<!--', start)) {
    const close = source.indexOf('-->', start + 4);
    return close < 0 ? { nextIndex: start, error: 'Unclosed XML comment in SVG source' } : { token: { kind: 'trivia', start, end: close + 3 }, nextIndex: close + 3 };
  }
  if (source.startsWith('<![CDATA[', start)) return { nextIndex: start, error: 'CDATA sections are forbidden in SVG source' };
  if (source.startsWith('<!', start)) return { nextIndex: start, error: 'DOCTYPE and XML entity declarations are forbidden in SVG source' };
  if (source.startsWith('<?', start)) {
    const close = source.indexOf('?>', start + 2);
    if (close < 0) return { nextIndex: start, error: 'Unclosed XML processing instruction' };
    if (!/^<\?xml\s/i.test(source.slice(start, close + 2))) return { nextIndex: start, error: 'Processing instructions other than <?xml?> are forbidden' };
    return { token: { kind: 'trivia', start, end: close + 2 }, nextIndex: close + 2 };
  }
  let cursor = start + 1;
  if (source[cursor] === '/') {
    const match = NAME_RE.exec(source.slice(cursor + 1));
    if (!match) return { nextIndex: start, error: 'Malformed closing SVG tag' };
    cursor = skipWs(source, cursor + 1 + match[0].length);
    if (source[cursor] !== '>') return { nextIndex: start, error: `Unclosed closing tag </${match[0]}>` };
    return { token: { kind: 'endTag', name: match[0], localName: localNameOf(match[0]), start, end: cursor + 1 }, nextIndex: cursor + 1 };
  }
  const tagMatch = NAME_RE.exec(source.slice(cursor));
  if (!tagMatch) return { nextIndex: start, error: 'Malformed SVG opening tag' };
  const name = tagMatch[0];
  cursor += name.length;
  const attrs: ParsedAttr[] = [];
  while (cursor < source.length) {
    cursor = skipWs(source, cursor);
    if (cursor >= source.length) return { nextIndex: start, error: `Unclosed tag <${name}>` };
    if (source.startsWith('/>', cursor) || source[cursor] === '>') {
      const selfClosing = source[cursor] === '/';
      const end = cursor + (selfClosing ? 2 : 1);
      return { token: { kind: 'startTag', name, localName: localNameOf(name), attrs, selfClosing, start, end }, nextIndex: end };
    }
    const attrMatch = NAME_RE.exec(source.slice(cursor));
    if (!attrMatch) return { nextIndex: start, error: `Malformed attribute inside <${name}>` };
    const attrName = attrMatch[0];
    cursor = skipWs(source, cursor + attrName.length);
    let value = '';
    if (source[cursor] === '=') {
      cursor = skipWs(source, cursor + 1);
      const quote = source[cursor];
      if (quote === '"' || quote === "'") {
        const endQuote = source.indexOf(quote, cursor + 1);
        if (endQuote < 0) return { nextIndex: start, error: `Unterminated attribute "${attrName}" on <${name}>` };
        value = source.slice(cursor + 1, endQuote);
        cursor = endQuote + 1;
      } else {
        const valStart = cursor;
        while (cursor < source.length && !/[\s>]/.test(source[cursor]) && !source.startsWith('/>', cursor)) cursor += 1;
        value = source.slice(valStart, cursor);
      }
    }
    attrs.push({ name: attrName, localName: localNameOf(attrName), value });
  }
  return { nextIndex: start, error: `Unclosed tag <${name}>` };
}

function tokenizeSvg(source: string): { tokens: SvgToken[]; error?: string } {
  const tokens: SvgToken[] = [];
  let cursor = 0;
  while (cursor < source.length) {
    const lt = source.indexOf('<', cursor);
    if (lt < 0) {
      tokens.push({ kind: 'text', raw: source.slice(cursor), start: cursor, end: source.length });
      break;
    }
    if (lt > cursor) tokens.push({ kind: 'text', raw: source.slice(cursor, lt), start: cursor, end: lt });
    const scanned = scanTag(source, lt);
    if (scanned.error || !scanned.token) return { tokens, error: scanned.error ?? 'Invalid SVG syntax' };
    tokens.push(scanned.token);
    cursor = scanned.nextIndex;
  }
  return { tokens };
}

function inspectCssSafety(rawCss: string, allowDataFontUrls: boolean, context: string, reasons: string[]): void {
  const decoded = decodeCss(decodeEntities(rawCss));
  const compacted = decoded.replace(INVISIBLE_OR_SPACE_RE, '').toLowerCase();
  if (compacted.includes('@import')) reasons.push(`Forbidden CSS @import in ${context}`);
  if (compacted.includes('expression(')) reasons.push(`Forbidden CSS expression() in ${context}`);
  if (compacted.includes('-moz-binding') || compacted.includes('behavior:')) reasons.push(`Forbidden script-binding CSS in ${context}`);
  if (compacted.includes('javascript:') || compacted.includes('vbscript:')) reasons.push(`Forbidden script protocol in ${context}`);
  for (const match of decoded.matchAll(/url\s*\(([^)]*)\)/gi)) {
    const target = match[1].trim().replace(/^['"]|['"]$/g, '').trim();
    if (INTERNAL_FRAGMENT_RE.test(target) || (allowDataFontUrls && SAFE_DATA_FONT_URL_RE.test(target))) continue;
    reasons.push(`Forbidden external or non-fragment CSS url(${target}) in ${context}`);
  }
}

function inspectAttribute(tagName: string, attr: ParsedAttr, reasons: string[]): void {
  const decoded = decodeEntities(attr.value);
  const compacted = decoded.replace(INVISIBLE_OR_SPACE_RE, '').toLowerCase();
  if (/^on[a-z]/i.test(attr.localName)) return void reasons.push(`Forbidden event handler attribute "${attr.name}" on <${tagName}>`);
  if (FORBIDDEN_URL_ATTRS.has(attr.localName)) return void reasons.push(`Forbidden resource attribute "${attr.name}" on <${tagName}>`);
  if (attr.localName === 'href') {
    const trimmed = decoded.trim();
    if (compacted.startsWith('javascript:') || compacted.startsWith('vbscript:')) {
      reasons.push(`Forbidden javascript:/vbscript: protocol in ${attr.name} on <${tagName}>`);
    } else if (!INTERNAL_FRAGMENT_RE.test(trimmed)) {
      reasons.push(`Forbidden external or non-fragment ${attr.name}="${trimmed}" on <${tagName}>`);
    }
    return;
  }
  if (compacted.includes('javascript:') || compacted.includes('vbscript:')) reasons.push(`Forbidden script protocol in "${attr.name}" on <${tagName}>`);
  if (/^data:(?:text\/html|image\/svg\+xml)/i.test(compacted)) reasons.push(`Forbidden active data: URI in "${attr.name}" on <${tagName}>`);
  if (URL_INSPECTED_ATTRS.has(attr.localName)) inspectCssSafety(decoded, false, `${tagName}[${attr.name}]`, reasons);
}

function parseSvgLength(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.endsWith('%')) return null;
  const match = /^([0-9]+(?:\.[0-9]+)?)(?:px)?$/.exec(trimmed);
  const parsed = match ? Number.parseFloat(match[1]) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function extractDimensions(attrs: readonly ParsedAttr[]): { width: number | null; height: number | null } {
  let width: number | null = null;
  let height: number | null = null;
  let vbW: number | null = null;
  let vbH: number | null = null;
  for (const attr of attrs) {
    if (attr.localName === 'width') width = parseSvgLength(attr.value);
    else if (attr.localName === 'height') height = parseSvgLength(attr.value);
    else if (attr.localName === 'viewbox') {
      const nums = attr.value.trim().split(/[\s,]+/).map(Number.parseFloat);
      if (nums.length === 4 && Number.isFinite(nums[2]) && nums[2] > 0 && Number.isFinite(nums[3]) && nums[3] > 0) [vbW, vbH] = [nums[2], nums[3]];
    }
  }
  return { width: width ?? vbW, height: height ?? vbH };
}

/** Strictly validates raw SVG before preview or canvas rendering; rejects scripts, foreignObject, on*, javascript:, and external hrefs. */
export function sanitizeSvgSource(rawSvg: string, options?: SvgSanitizeOptions): SvgSanitizeResult {
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_SVG_BYTES;
  if (typeof rawSvg !== 'string') return { ok: false, sanitizedSvg: '', reasons: ['SVG source must be a string'] };
  const source = rawSvg.replace(/^\uFEFF/, '');
  if (!source.trim()) return { ok: false, sanitizedSvg: '', reasons: ['SVG source is empty'] };
  if (source.length > maxBytes) return { ok: false, sanitizedSvg: '', reasons: [`SVG exceeds maximum length (${maxBytes} chars)`] };
  if (CONTROL_CHAR_RE.test(source)) return { ok: false, sanitizedSvg: '', reasons: ['SVG contains forbidden ASCII control characters'] };

  const tokenized = tokenizeSvg(source);
  if (tokenized.error) return { ok: false, sanitizedSvg: '', reasons: [tokenized.error] };
  const reasons: string[] = [];
  const stack: string[] = [];
  let rootCount = 0;
  let rootAttrs: ParsedAttr[] = [];
  let inStyle = false;
  const outputSlices: string[] = [];

  for (const token of tokenized.tokens) {
    if (token.kind === 'trivia') continue;
    if (token.kind === 'text') {
      if (stack.length === 0) {
        if (token.raw.trim()) reasons.push('Unexpected non-whitespace text outside root <svg>');
      } else {
        if (inStyle) inspectCssSafety(token.raw, false, '<style>', reasons);
        outputSlices.push(token.raw);
      }
    } else if (token.kind === 'startTag') {
      let isRoot = false;
      if (stack.length === 0) {
        if (token.localName !== 'svg' || rootCount > 0) {
          reasons.push(rootCount > 0 ? 'Multiple root elements are forbidden' : `Root element must be <svg>, got <${token.name}>`);
          continue;
        }
        isRoot = true;
        rootCount += 1;
        rootAttrs = token.attrs;
      }
      if (BLOCKED_ELEMENTS.has(token.localName)) reasons.push(`Forbidden element <${token.name}>`);
      let rootHasXmlns = false;
      for (const attr of token.attrs) {
        inspectAttribute(token.name, attr, reasons);
        if (isRoot && attr.name.toLowerCase() === 'xmlns') {
          rootHasXmlns = true;
          if (attr.value.trim() !== SVG_NS) reasons.push(`Forbidden root xmlns "${attr.value.trim()}"`);
        }
      }
      if (!token.selfClosing) {
        stack.push(token.localName);
        if (token.localName === 'style') inStyle = true;
      }
      let rawTag = source.slice(token.start, token.end);
      if (isRoot && !rootHasXmlns) {
        const closeLen = token.selfClosing ? 2 : 1;
        rawTag = `${rawTag.slice(0, rawTag.length - closeLen)} xmlns="${SVG_NS}"${rawTag.slice(rawTag.length - closeLen)}`;
      }
      outputSlices.push(rawTag);
    } else if (token.kind === 'endTag') {
      if (stack.pop() !== token.localName) reasons.push(`Mismatched closing tag </${token.name}>`);
      if (token.localName === 'style') inStyle = false;
      outputSlices.push(source.slice(token.start, token.end));
    }
  }
  if (rootCount === 0) reasons.push('Missing root <svg> element');
  if (stack.length > 0) reasons.push(`Unclosed SVG element(s): ${stack.join(', ')}`);
  if (reasons.length > 0) return { ok: false, sanitizedSvg: '', reasons: [...new Set(reasons)] };

  const dims = extractDimensions(rootAttrs);
  return { ok: true, sanitizedSvg: outputSlices.join('').trim(), width: dims.width, height: dims.height };
}

export function toAsciiDigits(text: string): string {
  return text.replace(/[\u0660-\u0669\u06f0-\u06f9\u066b]/g, (ch) => {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
    return code >= 0x06f0 && code <= 0x06f9 ? String(code - 0x06f0) : '.';
  });
}

function extractCanonicalNumbers(text: string): string[] {
  const normalized = toAsciiDigits(text).replace(/(\d{1,3}(?:[,\u066c]\d{3})+)(?![,\u066c\d])/g, (whole) => whole.replace(/[,\u066c]/g, ''));
  const matches = normalized.match(/\d+(?:\.\d+)?|\.\d+/g);
  if (!matches) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const norm = raw.startsWith('.') ? `0${raw}` : raw;
    const dotIdx = norm.indexOf('.');
    const canonical = dotIdx < 0 ? norm.replace(/^0+(?=\d)/, '')
      : `${norm.slice(0, dotIdx).replace(/^0+(?=\d)/, '') || '0'}${norm.slice(dotIdx + 1).replace(/0+$/, '') ? `.${norm.slice(dotIdx + 1).replace(/0+$/, '')}` : ''}`;
    if (!seen.has(canonical)) {
      seen.add(canonical);
      out.push(canonical);
    }
  }
  return out;
}

function extractVisibleSvgTextBlocks(svgSource: string): string[] {
  const { tokens, error } = tokenizeSvg(svgSource);
  if (error) return [];
  const blocks: string[] = [];
  let defsDepth = 0;
  let hiddenDepth = 0;
  let textDepth = 0;
  let buffer = '';
  for (const token of tokens) {
    if (token.kind === 'startTag') {
      if (token.localName === 'defs' && !token.selfClosing) defsDepth += 1;
      if ((token.localName === 'script' || token.localName === 'style' || token.localName === 'foreignobject') && !token.selfClosing) hiddenDepth += 1;
      if (token.localName === 'text' && defsDepth === 0 && hiddenDepth === 0 && !token.selfClosing) textDepth += 1;
      else if (token.localName === 'tspan' && textDepth > 0 && defsDepth === 0 && hiddenDepth === 0 && !token.selfClosing &&
        buffer && !/\s$/.test(buffer) && token.attrs.some((a) => ['x', 'y', 'dx', 'dy'].includes(a.localName))) buffer += ' ';
    } else if (token.kind === 'endTag') {
      if (token.localName === 'text' && textDepth > 0 && defsDepth === 0 && hiddenDepth === 0) {
        textDepth -= 1;
        if (textDepth === 0 && buffer.trim()) {
          blocks.push(buffer);
          buffer = '';
        }
      }
      if (token.localName === 'defs' && defsDepth > 0) defsDepth -= 1;
      if ((token.localName === 'script' || token.localName === 'style' || token.localName === 'foreignobject') && hiddenDepth > 0) hiddenDepth -= 1;
    } else if (token.kind === 'text' && textDepth > 0 && defsDepth === 0 && hiddenDepth === 0) {
      buffer += decodeEntities(token.raw);
    }
  }
  if (buffer.trim()) blocks.push(buffer);
  return blocks;
}

/** Pure validator extracting visible SVG <text> numbers and reporting values missing from figureFacts or questionText. */
export function validateFigureNumbers(svgSource: string, options: FigureNumberValidationOptions = {}): FigureNumberValidationResult {
  const svgNumbers = extractCanonicalNumbers(extractVisibleSvgTextBlocks(svgSource).join(' '));
  const allowedChunks = [
    ...(options.questionText ? [options.questionText] : []),
    ...(options.figureFacts ?? []).map(String),
    ...(options.allowedNumbers ?? []).map(String),
  ];
  const allowedNumbers = extractCanonicalNumbers(allowedChunks.join(' '));
  const allowedSet = new Set(allowedNumbers);
  const unexpectedNumbers = svgNumbers.filter((num) => !allowedSet.has(num));
  return { valid: unexpectedNumbers.length === 0, svgNumbers, allowedNumbers, unexpectedNumbers };
}

function injectFontStyleIntoSvg(sanitizedSvg: string, fontFamily: string, extraFontFaceCss?: string): string {
  const reasons: string[] = [];
  if (extraFontFaceCss) {
    inspectCssSafety(extraFontFaceCss, true, 'fontFaceCss', reasons);
    if (reasons.length > 0) throw new Error(`Unsafe fontFaceCss: ${reasons.join('; ')}`);
  }
  const safeFamily = fontFamily.replace(/["'\\;{}<>]/g, '').trim() || DEFAULT_FONT_FAMILY;
  const cssRules = [
    extraFontFaceCss?.trim() ?? '',
    `svg, text, tspan { font-family: "${safeFamily}", ui-sans-serif, system-ui, sans-serif; }`,
  ].filter(Boolean).join('\n');
  const rootStart = tokenizeSvg(sanitizedSvg).tokens.find((tok) => tok.kind === 'startTag' && tok.localName === 'svg');
  if (!rootStart || rootStart.kind !== 'startTag' || rootStart.selfClosing) return sanitizedSvg;
  return `${sanitizedSvg.slice(0, rootStart.end)}<defs><style type="text/css">${cssRules}</style></defs>${sanitizedSvg.slice(rootStart.end)}`;
}

async function ensureFontLoaded(fontFamily: string, documentFonts?: FontFaceSetLike): Promise<boolean> {
  const fonts = documentFonts ?? (typeof document !== 'undefined' ? (document.fonts as FontFaceSetLike) : undefined);
  if (!fonts) return false;
  await fonts.ready;
  if (typeof fonts.load === 'function') await Promise.allSettled([fonts.load(`400 16px "${fontFamily}"`), fonts.load(`700 16px "${fontFamily}"`)]);
  return typeof fonts.check === 'function' ? Boolean(fonts.check(`16px "${fontFamily}"`)) : true;
}

async function defaultLoadSvgImage(svgBlob: Blob): Promise<LoadedSvgImage> {
  if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('Browser Image and URL.createObjectURL APIs are required to render SVG');
  }
  const objectUrl = URL.createObjectURL(svgBlob);
  try {
    return await new Promise<LoadedSvgImage>((resolve, reject) => {
      const img = new Image();
      img.decoding = 'sync';
      img.onload = () => resolve({ source: img, width: img.naturalWidth || img.width || 0, height: img.naturalHeight || img.height || 0 });
      img.onerror = () => reject(new Error('Failed to decode SVG image for WebP conversion'));
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function defaultCreateCanvas(width: number, height: number): CanvasLike {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') throw new Error('Browser canvas is required to render WebP');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Sanitizes raw SVG, awaits document.fonts.ready + Tajawal loading, rasterizes onto a 3x Canvas, and outputs WebP Blob + dimensions. */
export async function renderSvgToWebp3x(rawSvg: string, options: RenderSvgToWebpOptions = {}): Promise<RenderSvgToWebpResult> {
  const sanitized = sanitizeSvgSource(rawSvg);
  if (!sanitized.ok) throw new Error(`Unsafe SVG rejected before rendering: ${sanitized.reasons.join('; ')}`);

  const scale = options.scale ?? DEFAULT_SCALE;
  if (!Number.isFinite(scale) || scale <= 0) throw new Error('Render scale must be a positive finite number');
  const quality = Math.min(1, Math.max(0, options.quality ?? DEFAULT_QUALITY));
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const fontFamily = options.fontFamily ?? DEFAULT_FONT_FAMILY;

  const tajawalReady = await ensureFontLoaded(fontFamily, options.documentFonts);
  const svgBlob = new Blob([injectFontStyleIntoSvg(sanitized.sanitizedSvg, fontFamily, options.fontFaceCss)], { type: 'image/svg+xml;charset=utf-8' });
  const loadedImage = await (options.loadImage ?? defaultLoadSvgImage)(svgBlob);

  const logicalWidth = sanitized.width ?? (loadedImage.width > 0 ? loadedImage.width : DEFAULT_LOGICAL_WIDTH);
  const logicalHeight = sanitized.height ?? (loadedImage.height > 0 ? loadedImage.height : DEFAULT_LOGICAL_HEIGHT);
  const pixelWidth = Math.round(logicalWidth * scale);
  const pixelHeight = Math.round(logicalHeight * scale);
  if (pixelWidth <= 0 || pixelHeight <= 0 || pixelWidth > maxDimension || pixelHeight > maxDimension) {
    throw new Error(`Rendered dimensions ${pixelWidth}x${pixelHeight} exceed allowed bounds (1..${maxDimension})`);
  }

  const canvas = (options.createCanvas ?? defaultCreateCanvas)(pixelWidth, pixelHeight);
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to acquire 2D canvas context');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect?.(0, 0, pixelWidth, pixelHeight);
  ctx.drawImage(loadedImage.source, 0, 0, pixelWidth, pixelHeight);

  const webpBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (!result) return reject(new Error('Canvas failed to encode image/webp'));
      if (result.type && result.type !== 'image/webp') return reject(new Error(`Expected image/webp output, got ${result.type}`));
      resolve(result);
    }, 'image/webp', quality);
  });

  return {
    blob: webpBlob, mimeType: 'image/webp', width: pixelWidth, height: pixelHeight,
    logicalWidth, logicalHeight, scale, sizeBytes: webpBlob.size, tajawalReady,
  };
}

/** Load validated SVG with embedded local fonts for the drawing adapter. */
export async function loadGeneratedSvgImage(rawSvg: string, fontFaceCss: string) {
  const sanitized = sanitizeSvgSource(rawSvg);
  if (!sanitized.ok) throw new Error('Unsafe generated SVG');
  await ensureFontLoaded(DEFAULT_FONT_FAMILY);
  const blob = new Blob([injectFontStyleIntoSvg(sanitized.sanitizedSvg, DEFAULT_FONT_FAMILY, fontFaceCss)], { type: 'image/svg+xml;charset=utf-8' });
  return { ...await defaultLoadSvgImage(blob), logicalWidth: sanitized.width, logicalHeight: sanitized.height };
}
