import DOMPurify from 'dompurify';
import { normalizeQuestionHtml } from '../../lib/questionHtml';
import { splitMathSegments } from '../../lib/questionMath';

export { optionLabel, resolveOptionLabelIndex, showOptionLabels, showOptionText, resolveMathDirection } from '../../shared/questionPresentation';

// Single shared display path for student/review/public screens and admin previews.
export const formatQuestionHtmlForDisplay = (value?: string | null): string => normalizeQuestionHtml(value);

export type QuizQuestionMapState = 'current' | 'answered' | 'review' | 'unanswered' | 'correct' | 'wrong';

export const getQuizQuestionMapButtonClass = (
  state: QuizQuestionMapState,
  isNightMode = false,
): string => {
  if (state === 'current') {
    return isNightMode
      ? 'border-amber-300 bg-amber-500 text-white shadow-sm ring-2 ring-amber-900/60'
      : 'border-amber-600 bg-amber-500 text-white shadow-sm ring-2 ring-amber-200';
  }
  if (state === 'answered' || state === 'correct') {
    return isNightMode
      ? 'border-emerald-300 bg-emerald-500 text-white shadow-sm'
      : 'border-emerald-600 bg-emerald-500 text-white shadow-sm';
  }
  if (state === 'review') {
    return isNightMode
      ? 'border-purple-300 bg-purple-600 text-white shadow-sm shadow-purple-950/30'
      : 'border-purple-600 bg-purple-500 text-white shadow-sm';
  }
  if (state === 'wrong') {
    return isNightMode
      ? 'border-rose-300 bg-rose-500 text-white shadow-sm'
      : 'border-rose-600 bg-rose-500 text-white shadow-sm';
  }
  return isNightMode
    ? 'border-slate-600 bg-slate-950 text-slate-300 hover:border-amber-400 hover:bg-slate-800'
    : 'border-slate-300 bg-white text-slate-700 hover:border-amber-400 hover:bg-amber-50';
};

export const isLongMathChoice = (text: string): boolean =>
  splitMathSegments(text).some(segment => segment.kind === 'math' && (segment.value.length > 48 || segment.display));

export const getQuizOptionSize = (
  options: Array<{ text: string; assetId?: string }>,
  showsText: boolean,
): 'compact' | 'medium' | 'long' => {
  if (options.some(option => option.assetId)) return 'long';
  if (!showsText) return 'compact';
  let longest = 0;
  for (const { text } of options) {
    if (isLongMathChoice(text)) return 'long';
    const content = DOMPurify.sanitize(text, { RETURN_DOM_FRAGMENT: true });
    longest = Math.max(longest, (content?.textContent ?? '').trim().length);
  }
  if (longest > 72) return 'long';
  return longest > 24 ? 'medium' : 'compact';
};

export const formatTimerCountdown = (totalSeconds: number): string => {
  const m = Math.floor(Math.max(0, totalSeconds) / 60);
  const s = Math.max(0, totalSeconds) % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};
