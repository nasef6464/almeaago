// Client preview budget, not an API limit: only validated rows are posted.
const extensions = ['.csv', '.tsv', '.txt'];
export const rosterAccept = extensions.join(',');
export const rosterMaxMiB = 5;

// Noor/Excel exports from Arabic Windows installs are often Windows-1256,
// not UTF-8. Decoding is strict-first and never silently replaces bytes in
// names or identifiers:
//   1. UTF-16LE/BE only when its BOM says so (Excel "Unicode text").
//   2. Strict UTF-8 (a UTF-8 BOM is stripped by the decoder).
//   3. Windows-1256 only when the result is plausibly an Arabic roster:
//      enough Arabic-block characters, dominating any other non-ASCII
//      letters, with no NUL/control/replacement characters. Truncated
//      UTF-8 and other single-byte encodings fail that bar and are
//      rejected instead of being mojibake-imported.
function decodeRosterBytes(bytes: ArrayBuffer): string | null {
  const view = new Uint8Array(bytes);
  const bom16 = view.length >= 2 && ((view[0] === 0xff && view[1] === 0xfe) || (view[0] === 0xfe && view[1] === 0xff));
  if (bom16) {
    try {
      const text = new TextDecoder(view[0] === 0xff ? 'utf-16le' : 'utf-16be', { fatal: true }).decode(bytes);
      return isCleanRosterText(text) ? text : null;
    } catch {
      return null;
    }
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return isCleanRosterText(text) ? text : null;
  } catch {
    // Not UTF-8: fall through to the guarded Windows-1256 attempt.
  }
  let text: string;
  try {
    text = new TextDecoder('windows-1256', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  return isPlausibleArabicRoster(text) ? text : null;
}

function isCleanRosterText(text: string): boolean {
  // NUL and C0/C1 controls (tab/CR/LF excepted) mean binary data, not a roster.
  return !/[\0-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFFFD]/.test(text);
}

function isPlausibleArabicRoster(text: string): boolean {
  if (!isCleanRosterText(text)) return false;
  let arabic = 0;
  let otherNonAsciiLetters = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x0600 && code <= 0x06ff) arabic++;
    else if (code > 0x7f && /\p{L}/u.test(ch)) otherNonAsciiLetters++;
  }
  // One Arabic name ("طالب") clears this; a truncated UTF-8 fragment or a
  // couple of stray high bytes does not.
  return arabic >= 4 && arabic >= otherNonAsciiLetters * 4;
}

export async function readNoorRoster(file: File): Promise<string> {
  if (/\.xlsx?$/i.test(file.name)) throw new Error('احفظ كشف Excel بصيغة CSV ثم ارفعه من جديد.');
  if (!extensions.some(ext => file.name.toLowerCase().endsWith(ext))) {
    throw new Error('صيغة غير مدعومة. اختر ملف CSV أو TSV أو TXT.');
  }
  if (file.size > rosterMaxMiB * 1024 * 1024) {
    throw new Error(`الملف أكبر من حد المعاينة (${rosterMaxMiB} ميجابايت). قسّم الكشف مع تكرار العناوين في كل ملف.`);
  }
  const bytes = await file.arrayBuffer().catch(() => {
    throw new Error('تعذر فتح الملف. اختر الكشف من جهازك مرة أخرى.');
  });
  const text = decodeRosterBytes(bytes);
  if (text !== null) return text;
  throw new Error('تعذر قراءة ترميز الكشف. احفظه كملف نصي بترميز UTF-8 أو Windows-1256 العربي ثم ارفعه من جديد.');
}
