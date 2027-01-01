import { formatDigitsForRtl, type RtlMathDigitsMode } from '../../../lib/rtlMath/arabicRtlMath.ts';

// Digit formatting is one-to-one. Preserve the original characters outside
// the edit, even when the field displays a different numeral system.
export function editFormulaSlot(source: string, input: string, mode: RtlMathDigitsMode,
  caret: number, inserted: string | null): string {
  const shown = formatDigitsForRtl(source, mode);
  if (shown === source) return input;
  let end = 0;
  while (end < input.length - caret && end < shown.length &&
    input[input.length - 1 - end] === shown[shown.length - 1 - end]) end++;
  const limit = Math.min(shown.length - end, caret - (inserted?.length ?? 0));
  let start = 0;
  while (start < limit && input[start] === shown[start]) start++;
  return source.slice(0, start) + input.slice(start, input.length - end) + source.slice(source.length - end);
}

// Limit conversion to the new keystroke. Leave pasted markup, TeX and identifiers intact.
export function localizeTypedDigit(event: Event, mode: RtlMathDigitsMode) {
  const el = event.target;
  if (mode === 'preserve' || !(event instanceof InputEvent) || event.isComposing ||
      event.inputType !== 'insertText' || !event.data || !/^[0-9٠-٩۰-۹]$/.test(event.data) ||
      !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
  const end = el.selectionStart;
  if (!end || el.value[end - 1] !== event.data) return;
  const before = el.value.slice(0, end - 1);
  if (before.split(/\$\$?/).length % 2 === 0 || /<\/?[a-zA-Z][^<>]*$/.test(before) ||
      /[a-zA-Z\\]/.test(before.split(/\s/).pop() || '') || /[a-zA-Z]/.test(el.value[end] || '')) return;
  const digit = formatDigitsForRtl(event.data, mode);
  if (digit !== event.data) el.setRangeText(digit, end - 1, end, 'end');
}
