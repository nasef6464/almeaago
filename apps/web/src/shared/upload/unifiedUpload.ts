// Unified upload intake for every non-factory surface (21 file inputs).
//
// One policy registry owns size + type rules, and one inspection step owns
// the SHA-256 fingerprint and magic-byte sniffing, so screens stop
// hand-rolling `<input type="file">` handlers that drift apart (some had no
// size cap at all, some accepted `image/*` including script-bearing SVG).
//
// Transport deliberately stays with each destination's existing contract:
// presigned media (course/lesson/library/question images), the AI endpoints
// (chat/exam/quiz bytes), local parsing (backup JSON, school roster — these
// must never be stored as media), and settings data-URLs (homepage, ads,
// fonts, avatar, icon) whose server kinds do not exist yet. The server
// remains authoritative; this layer fails fast with an Arabic message and
// hands the destination a verified fingerprint for dedup/audit.

export interface UploadPolicy {
  id: string;
  /** Accepted MIME types and/or extensions, also the input `accept` value. */
  accept: readonly string[];
  maxBytes: number;
  /** Arabic noun for messages, e.g. «صورة JPG أو PNG أو WebP». */
  labelAr: string;
  /** Specific guidance for a known-but-unsupported extension (e.g. an
   * Excel roster that must be saved as CSV first) instead of the generic
   * unsupported-type message. */
  rejectedHints?: readonly { extensions: readonly string[]; messageAr: string }[];
}

const KB = 1024;
const MB = 1024 * 1024;
/** Mirrors the server default MEDIA_MAX_UPLOAD_BYTES (15 MiB). */
export const MEDIA_UPLOAD_MAX_BYTES = 15 * MB;

const RASTER_IMAGE = ['image/jpeg', 'image/png', 'image/webp', '.jpg', '.jpeg', '.png', '.webp'] as const;
const RASTER_LABEL = 'صورة JPG أو PNG أو WebP';

function policy(
  id: string,
  accept: readonly string[],
  maxBytes: number,
  labelAr: string,
  rejectedHints?: UploadPolicy['rejectedHints'],
): UploadPolicy {
  return { id, accept, maxBytes, labelAr, rejectedHints };
}

export const UPLOAD_POLICIES = {
  // AI byte destinations (existing caps preserved where a screen had one).
  chatImage: policy('chatImage', [...RASTER_IMAGE, 'image/gif', '.gif'], 5 * MB, 'صورة JPG أو PNG أو WebP أو GIF'),
  aiExamSource: policy('aiExamSource', ['application/pdf', ...RASTER_IMAGE, '.pdf'], 10 * MB, 'ملف PDF أو صورة JPG أو PNG أو WebP'),
  quizReference: policy('quizReference', ['application/pdf', ...RASTER_IMAGE, '.pdf'], 10 * MB, 'ملف PDF أو صورة JPG أو PNG أو WebP'),
  // Settings / profile data-URL destinations (existing per-screen caps).
  profileImage: policy('profileImage', RASTER_IMAGE, 2 * MB, RASTER_LABEL),
  announcementImage: policy('announcementImage', RASTER_IMAGE, 900 * KB, RASTER_LABEL),
  brandLogo: policy('brandLogo', [...RASTER_IMAGE, 'image/svg+xml', '.svg'], 300 * KB, 'شعار JPG أو PNG أو WebP أو SVG'),
  heroImage: policy('heroImage', RASTER_IMAGE, 900 * KB, RASTER_LABEL),
  galleryImage: policy('galleryImage', RASTER_IMAGE, 900 * KB, RASTER_LABEL),
  testimonialImage: policy('testimonialImage', RASTER_IMAGE, 500 * KB, RASTER_LABEL),
  taxonomyIcon: policy('taxonomyIcon', [...RASTER_IMAGE, 'image/svg+xml', '.svg'], 500 * KB, 'أيقونة JPG أو PNG أو WebP أو SVG'),
  platformFont: policy(
    'platformFont',
    ['font/woff', 'font/woff2', 'font/ttf', 'font/otf', 'application/font-woff', 'application/font-woff2', 'application/x-font-ttf', 'application/x-font-otf', '.woff', '.woff2', '.ttf', '.otf'],
    500 * KB,
    'ملف خط WOFF أو WOFF2 أو TTF أو OTF',
  ),
  // Presigned-media destinations: the server re-validates kind/MIME/size/SHA.
  courseDocument: policy('courseDocument', ['application/pdf', '.pdf'], MEDIA_UPLOAD_MAX_BYTES, 'ملف PDF'),
  libraryDocument: policy('libraryDocument', ['application/pdf', '.pdf'], MEDIA_UPLOAD_MAX_BYTES, 'ملف PDF'),
  courseThumbnail: policy('courseThumbnail', RASTER_IMAGE, MEDIA_UPLOAD_MAX_BYTES, RASTER_LABEL),
  questionImage: policy('questionImage', RASTER_IMAGE, MEDIA_UPLOAD_MAX_BYTES, RASTER_LABEL),
  lessonVideo: policy('lessonVideo', ['video/mp4', 'video/webm', '.mp4', '.webm'], MEDIA_UPLOAD_MAX_BYTES, 'فيديو MP4 أو WebM'),
  // Local-parse destinations: validated + fingerprinted, never stored.
  backupJson: policy('backupJson', ['application/json', '.json'], 10 * MB, 'ملف JSON'),
  schoolImport: policy(
    'schoolImport',
    ['text/csv', 'text/tab-separated-values', 'text/plain', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', '.csv', '.tsv', '.txt', '.xlsx', '.xls'],
    10 * MB,
    'كشف Excel أو CSV أو TSV',
  ),
  // Noor roster is fail-closed text-only with a 5 MiB preview cap (archive batch).
  schoolImportText: policy(
    'schoolImportText',
    ['text/csv', 'text/tab-separated-values', 'text/plain', '.csv', '.tsv', '.txt'],
    5 * MB,
    'كشف CSV أو TSV',
    [{ extensions: ['.xls', '.xlsx'], messageAr: 'احفظ كشف Excel بصيغة CSV ثم ارفعه من جديد.' }],
  ),
} as const satisfies Record<string, UploadPolicy>;

export type UploadPolicyId = keyof typeof UPLOAD_POLICIES;

export function acceptAttribute(uploadPolicy: UploadPolicy): string {
  return uploadPolicy.accept.join(',');
}

export function formatBytesAr(bytes: number): string {
  if (bytes < KB) return `${bytes} بايت`;
  if (bytes < MB) return `${Math.round(bytes / KB)} كيلوبايت`;
  const mb = bytes / MB;
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} ميجابايت`;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : '';
}

function canonicalMime(type: string): string {
  return type.trim().toLowerCase().split(';')[0].trim();
}

/** Returns an Arabic error message, or null when the file may proceed. */
export function validateUploadFile(
  file: { name: string; type: string; size: number },
  uploadPolicy: UploadPolicy,
): string | null {
  if (file.size <= 0) return 'الملف فارغ. اختر ملفًا آخر.';
  if (file.size > uploadPolicy.maxBytes) {
    return `حجم الملف (${formatBytesAr(file.size)}) أكبر من الحد المسموح (${formatBytesAr(uploadPolicy.maxBytes)}). اختر ملفًا أصغر.`;
  }
  const mime = canonicalMime(file.type);
  const ext = extensionOf(file.name);
  const mimeRules = uploadPolicy.accept.filter((entry) => !entry.startsWith('.'));
  const extRules = uploadPolicy.accept.filter((entry) => entry.startsWith('.'));
  // A declared type the destination would reject must not slip through on a
  // renamed extension; the extension decides only when the browser reports
  // no usable type (common for CSV/PDF/fonts on some systems).
  const typeOk = mime && mime !== 'application/octet-stream'
    ? mimeRules.includes(mime)
    : ext !== '' && extRules.includes(ext);
  if (!typeOk) {
    const hint = uploadPolicy.rejectedHints?.find((entry) => entry.extensions.includes(ext));
    return hint ? hint.messageAr : `نوع الملف غير مدعوم. اختر ${uploadPolicy.labelAr}.`;
  }
  return null;
}

export interface InspectedUpload {
  /**
   * The inspected bytes as a File whose `type` is always the verified
   * `mimeType` below, so presign/Content-Type transport and FileReader
   * data-URL consumers that read `file.type` never see an empty or generic
   * browser-reported type for a file that passed inspection.
   */
  file: File;
  /** Lowercase hex SHA-256 of the exact bytes. */
  sha256: string;
  sizeBytes: number;
  /** Declared MIME, or the policy extension's canonical MIME when undeclared. */
  mimeType: string;
  policyId: string;
}

const EXT_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.pdf': 'application/pdf',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.json': 'application/json',
  '.csv': 'text/csv', '.tsv': 'text/tab-separated-values', '.txt': 'text/plain',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
};

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

/**
 * Magic-byte check for formats with a signature. Returns false only when the
 * bytes positively contradict the declared type; text formats (CSV/TSV/JSON/
 * SVG) must at least decode as text without NUL bytes in the head.
 */
function sniffMatches(mimeType: string, bytes: Uint8Array): boolean {
  switch (mimeType) {
    case 'image/png':
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/jpeg':
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case 'image/webp':
      return ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP';
    case 'image/gif':
      return ascii(bytes, 0, 4) === 'GIF8';
    case 'application/pdf':
      return ascii(bytes, 0, 5) === '%PDF-';
    case 'video/webm':
      return startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3]);
    case 'video/mp4':
      return ascii(bytes, 4, 4) === 'ftyp';
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]); // ZIP container
    case 'application/vnd.ms-excel':
      return startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0]); // OLE container
    case 'font/woff':
    case 'application/font-woff':
      return ascii(bytes, 0, 4) === 'wOFF';
    case 'font/woff2':
    case 'application/font-woff2':
      return ascii(bytes, 0, 4) === 'wOF2';
    case 'font/ttf':
    case 'application/x-font-ttf':
      return startsWith(bytes, [0x00, 0x01, 0x00, 0x00]) || ascii(bytes, 0, 4) === 'true';
    case 'font/otf':
    case 'application/x-font-otf':
      return ascii(bytes, 0, 4) === 'OTTO';
    case 'image/svg+xml':
    case 'application/json':
    case 'text/csv':
    case 'text/tab-separated-values':
    case 'text/plain': {
      const head = bytes.subarray(0, Math.min(bytes.length, 4096));
      if (head.includes(0)) return false;
      try {
        // stream:true tolerates a multi-byte character cut at the head
        // boundary while still rejecting binary bytes declared as text.
        new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true });
        return true;
      } catch {
        return false;
      }
    }
    default:
      return true;
  }
}

function decodeEntitiesForScan(source: string): string {
  let decoded = source;
  // A few passes collapse double-encoded entities (&#38;#x6a;avascript:).
  for (let pass = 0; pass < 3; pass += 1) {
    const next = decoded
      .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => { const cp = Number.parseInt(hex, 16); return cp <= 0x10ffff ? String.fromCodePoint(cp) : ''; })
      .replace(/&#(\d+);?/g, (_, dec: string) => { const cp = Number.parseInt(dec, 10); return cp <= 0x10ffff ? String.fromCodePoint(cp) : ''; })
      .replace(/&(tab|newline|colon);/gi, (_, name: string) =>
        name.toLowerCase() === 'colon' ? ':' : name.toLowerCase() === 'tab' ? '\t' : '\n');
    if (next === decoded) break;
    decoded = next;
  }
  return decoded;
}

/**
 * Static-SVG gate for the two policies that accept SVG (brand logo, taxonomy
 * icon). Those files become data-URLs that may be opened or inlined, so
 * script-bearing SVG must fail closed: script/foreignObject and other active
 * elements, on* handlers, javascript:/vbscript:/HTML-data URLs (including
 * entity-encoded spellings), active CSS, SMIL retargeting of href/handlers,
 * entity declarations, and non-SVG documents renamed to .svg. Plain static
 * shapes, gradients, fragment references and raster data-URLs stay allowed.
 * This is a rejection scan, not a sanitizer: anything suspicious is refused
 * rather than rewritten.
 */
export function isSafeStaticSvg(source: string): boolean {
  // Only strip comments without markup inside (e.g. generator banners); a
  // comment mentioning active markup stays in the scan and is refused.
  const withoutComments = source.replace(/<!--[^<]*-->/g, '');
  // Root element must really be <svg> (after BOM, XML declaration, DOCTYPE).
  const prolog = withoutComments
    .replace(/^\uFEFF/, '')
    .replace(/^\s*<\?xml[\s\S]*?\?>/, '')
    .replace(/^\s*<!DOCTYPE[^[>]*(?:\[[^\]]*\])?\s*>/i, '');
  if (!/^\s*<(?:[a-z_][\w.-]*:)?svg(?=[\s/>])/i.test(prolog)) return false;

  const scan = decodeEntitiesForScan(withoutComments).toLowerCase();
  if (/<!entity/.test(scan)) return false;
  if (/<!doctype[^>]*\[/.test(scan)) return false; // internal DTD subset
  // Processing instructions other than the XML declaration (e.g.
  // xml-stylesheet) can pull in active external content.
  if (/<\?(?!xml[\s?])/.test(scan)) return false;
  if (/<\s*(?:[a-z_][\w.-]*:)?(?:script|foreignobject|iframe|object|embed|link|meta|base|form|input|button|audio|video|handler|listener)(?=[\s/>])/.test(scan)) return false;
  if (/(?:\s|\/)on[a-z][\w-]*\s*=/.test(scan)) return false;
  // SMIL must not retarget href or event handlers.
  for (const tag of scan.matchAll(/<\s*(?:animate|set)(?=[\s/>])[^>]*>/g)) {
    if (/attributename\s*=\s*["']?\s*(?:xlink:)?(?:href|on[a-z]+)/.test(tag[0])) return false;
    if (/(?:javascript|vbscript)\s*:/.test(tag[0])) return false;
  }
  // URL-bearing attributes: no script/HTML schemes, however spelled.
  for (const attr of scan.matchAll(/(?<![\w-])(?:xlink:href|href|src|action|formaction|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    const value = (attr[1] ?? attr[2] ?? attr[3] ?? '').replace(/[\s\u0000-\u0020]+/g, '');
    if (/^(?:javascript|vbscript|livescript|mocha):/.test(value)) return false;
    if (/^data:(?:text\/html|image\/svg\+xml|application\/xhtml)/.test(value)) return false;
  }
  // External references from non-link elements (use/image/feImage/mpath and
  // friends) can pull in active content when the SVG is opened or inlined;
  // fragment references and raster data-URLs are static. Plain <a> links to
  // https pages stay allowed.
  for (const tag of scan.matchAll(/<\s*(?:[a-z_][\w.-]*:)?([a-z][\w-]*)\b([^>]*)>/g)) {
    if (tag[1] === 'a') continue;
    for (const attr of tag[2].matchAll(/(?<![\w-])(?:xlink:href|href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      const value = (attr[1] ?? attr[2] ?? attr[3] ?? '').trim();
      if (/^(?:https?:)?\/\//.test(value)) return false;
      if (['use', 'image', 'feimage', 'mpath'].includes(tag[1])
        && !value.startsWith('#')
        && !/^data:image\/(?:png|jpeg|gif|webp);base64,/.test(value)) return false;
    }
  }
  // Active CSS in <style> or style="": imports, script URLs and external
  // url() references. Fragment url(#id) and raster data-URLs are static.
  if (/@import|expression\s*\(|-moz-binding|(?:javascript|vbscript)\s*:/.test(scan)) return false;
  for (const url of scan.matchAll(/url\(\s*["']?\s*([^"')]+)/g)) {
    const target = url[1].trim();
    if (!target.startsWith('#') && !/^data:image\/(?:png|jpeg|gif|webp);base64,/.test(target)) return false;
  }
  return true;
}

/**
 * Validate + fingerprint one file. Throws an Arabic Error on any rule
 * violation; the destination handler only ever sees inspected files.
 */
export async function inspectUploadFile(
  file: File,
  uploadPolicy: UploadPolicy,
): Promise<InspectedUpload> {
  const validationError = validateUploadFile(file, uploadPolicy);
  if (validationError) throw new Error(validationError);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const declared = canonicalMime(file.type);
  const mimeType = declared && declared !== 'application/octet-stream'
    ? declared
    : EXT_MIME[extensionOf(file.name)] ?? declared;
  if (!sniffMatches(mimeType, bytes)) {
    const textLike = mimeType.startsWith('text/') || mimeType === 'application/json' || mimeType === 'image/svg+xml';
    throw new Error(textLike
      ? `محتوى الملف ليس نصًا سليمًا بترميز UTF-8. اختر ${uploadPolicy.labelAr} بترميز UTF-8.`
      : `محتوى الملف لا يطابق نوعه المعلن. اختر ${uploadPolicy.labelAr} سليمًا.`);
  }
  if (mimeType === 'image/svg+xml') {
    let svgSource: string;
    try {
      svgSource = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new Error(`محتوى الملف ليس نصًا سليمًا بترميز UTF-8. اختر ${uploadPolicy.labelAr} بترميز UTF-8.`);
    }
    if (!isSafeStaticSvg(svgSource)) {
      throw new Error('ملف SVG يحتوي محتوى نشطًا (سكربت أو أحداث أو روابط غير آمنة) أو ليس SVG سليمًا. اختر SVG ثابتًا بدون سكربت.');
    }
  }
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const sha256 = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  // Stamp the verified type onto the file itself: destinations pass this
  // File to presigned transport (presign + Content-Type) and to FileReader
  // data-URLs, both of which read file.type. An empty/generic declared type
  // must not leak past inspection.
  const verifiedFile = file.type === mimeType
    ? file
    : new File([file], file.name, { type: mimeType, lastModified: file.lastModified });
  return { file: verifiedFile, sha256, sizeBytes: file.size, mimeType, policyId: uploadPolicy.id };
}

/**
 * Sequence-token gate for one file input. Inspection is async (read + hash),
 * so picking a second file quickly must win even when the first, slower
 * inspection finishes last; otherwise a stale file (or its error) silently
 * replaces the user's latest choice.
 */
export interface UploadSelectionGate {
  /** Start a selection; returns its sequence token. */
  begin: () => number;
  isCurrent: (token: number) => boolean;
  /** Drop any in-flight selection (e.g. on unmount). */
  invalidate: () => void;
}

export function createUploadSelectionGate(): UploadSelectionGate {
  let sequence = 0;
  return {
    begin: () => {
      sequence += 1;
      return sequence;
    },
    isCurrent: (token) => token === sequence,
    invalidate: () => {
      sequence += 1;
    },
  };
}

export interface UploadSelectionHandlers {
  onFile: (inspected: InspectedUpload) => void;
  onError: (messageAr: string) => void;
}

/**
 * Inspect one selection and deliver it only if it is still the latest.
 * Returns true when delivered (success or error), false when superseded.
 */
export async function deliverLatestUploadSelection(
  file: File,
  uploadPolicy: UploadPolicy,
  gate: UploadSelectionGate,
  handlers: UploadSelectionHandlers,
  inspect: (file: File, uploadPolicy: UploadPolicy) => Promise<InspectedUpload> = inspectUploadFile,
): Promise<boolean> {
  const token = gate.begin();
  try {
    const inspected = await inspect(file, uploadPolicy);
    if (!gate.isCurrent(token)) return false;
    handlers.onFile(inspected);
    return true;
  } catch (cause) {
    if (!gate.isCurrent(token)) return false;
    handlers.onError(cause instanceof Error ? cause.message : 'تعذر قراءة الملف المختار.');
    return true;
  }
}
