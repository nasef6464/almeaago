import type { LearnerQuestionPresentation } from './api/attempt-client';
import DOMPurify from 'dompurify';
import { normalizeQuestionHtml } from '../../lib/questionHtml';

export function optionLabel(index: number, presentation?: LearnerQuestionPresentation, legacyText?: string, legacyLatin = false): string {
  const custom = presentation?.optionLabels?.[index]?.trim();
  if (custom) return custom;
  if (!presentation && legacyText && /^[a-d]$/i.test(legacyText.trim())) return legacyText.trim().toUpperCase();
  const latin = presentation?.optionLabelStyle === 'latin' || (!presentation && legacyLatin);
  return (latin ? ['A', 'B', 'C', 'D', 'E', 'F'] : ['أ', 'ب', 'ج', 'د', 'هـ', 'و'])[index] || String(index + 1);
}

export function showOptionText(presentation: LearnerQuestionPresentation | undefined, embedded: boolean): boolean {
  return presentation?.showOptionText ?? !embedded;
}

// Single shared display path: sanitizes markup and renders LaTeX math
// ($...$ fractions, roots, exponents) with KaTeX, same as admin preview.
export const formatQuestionHtmlForDisplay = (value?: string | null): string =>
  normalizeQuestionHtml(value);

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

export const getQuizOptionGridClass = (
  options: Array<{ text: string }> = [],
  optionLayout = 'auto',
): string => {
  const longestLength = options.reduce((max, opt) => Math.max(max, DOMPurify.sanitize(opt?.text || '', { ALLOWED_TAGS: [] }).length), 0);
  if (optionLayout === 'horizontal') {
    return longestLength > 72 ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4' : 'grid-cols-2 sm:grid-cols-4';
  }
  return longestLength > 72 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-4';
};

export const formatTimerCountdown = (totalSeconds: number): string => {
  const m = Math.floor(Math.max(0, totalSeconds) / 60);
  const s = Math.max(0, totalSeconds) % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

