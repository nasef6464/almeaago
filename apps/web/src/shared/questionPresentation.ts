import { splitMathSegments } from '../lib/questionMath.ts';

export type QuestionMathDirection = 'ltr' | 'rtl';
export type NumericStyle = 'context' | 'preserve' | 'arabic-indic' | 'western';
export type ResolvedNumericStyle = Exclude<NumericStyle,'context'>;

export interface LearnerQuestionPresentation {
  questionNumber?: string;
  showQuestionNumber?: boolean;
  showOptionLabels?: boolean;
  showOptionText?: boolean;
  optionLabelStyle?: 'arabic' | 'latin';
  optionLabels?: string[];
  mathDirection?: QuestionMathDirection;
  /** Derived display convention; never require rewriting authored question source. */
  numericStyle?: NumericStyle;
}

export function optionLabel(
  index: number,
  presentation?: LearnerQuestionPresentation,
  legacyText?: string,
  legacyLatin = false,
): string {
  const custom = presentation?.optionLabels?.[index]?.trim();
  if (custom) return custom;
  if (!presentation && legacyText && /^[a-d]$/i.test(legacyText.trim())) return legacyText.trim().toUpperCase();
  const latin = presentation?.optionLabelStyle === 'latin' || (!presentation && legacyLatin);
  return (latin ? ['A', 'B', 'C', 'D', 'E', 'F'] : ['أ', 'ب', 'ج', 'د', 'هـ', 'و'])[index] || String(index + 1);
}

export function showOptionText(presentation: LearnerQuestionPresentation | undefined, embedded: boolean): boolean {
  return presentation?.showOptionText ?? !embedded;
}

export function showOptionLabels(presentation: LearnerQuestionPresentation | undefined, embedded: boolean): boolean {
  return embedded || presentation?.showOptionLabels !== false;
}

type PathFamily = 'tahsili' | 'qudurat' | 'nafes';

function pathFamily(value?: string | null): PathFamily | undefined {
  const path = (value ?? '').trim().toLowerCase().replace(/[\u064B-\u065F]/g, '');
  if (/(^|[\s_-])(tahsili|tah)([\s_-]|$)/.test(path) || /تحصيلي/.test(path)) return 'tahsili';
  if (/(^|[\s_-])(qudrat|qudurat|qdr)([\s_-]|$)/.test(path) || /قدرات/.test(path)) return 'qudurat';
  if (/(^|[\s_-])(nafes|nafis)([\s_-]|$)/.test(path) || /نافس/.test(path)) return 'nafes';
  return undefined;
}

/** A recognized taxonomy code is authoritative; a display name is only a fallback. */
export function recognizePathFamily(code?: string | null, name?: string | null): PathFamily | undefined {
  return pathFamily(code) ?? pathFamily(name);
}

/**
 * Owner rule: Tahsili always A B C D (LTR), Qudurat always Arabic labels
 * (RTL). A stored presentation from an older wrong default must not win
 * over the path convention; other presentation fields are preserved.
 */
export function pathPresentation(
  presentation: LearnerQuestionPresentation | null | undefined,
  pathText?: string | null,
): LearnerQuestionPresentation | undefined {
  const family = recognizePathFamily(pathText);
  if (family !== 'tahsili' && family !== 'qudurat') return family === 'nafes' && presentation?.mathDirection === 'rtl'
    ? { ...presentation, numericStyle: presentation.numericStyle ?? 'context' }
    : presentation ?? undefined;
  const { optionLabels, ...rest } = presentation ?? {};
  // Label-only questions depend on the stored symbolic identifiers.
  const labels = presentation?.showOptionText === false && optionLabels?.some(Boolean) ? {optionLabels} : {};
  return family === 'tahsili'
    ? { ...rest, ...labels, optionLabelStyle: 'latin', mathDirection: 'ltr', numericStyle: rest.numericStyle ?? 'context' }
    : { ...rest, ...labels, optionLabelStyle: 'arabic', mathDirection: 'rtl', numericStyle: rest.numericStyle ?? 'context' };
}

/** Word-like display only: prose script and mathematical direction are
 * separate. Explicit settings override context without rewriting the source. */
export function resolveNumericStyles(
  presentation: Pick<LearnerQuestionPresentation,'numericStyle'> | undefined | null,
  proseDirection: QuestionMathDirection | undefined,
  mathDirection: QuestionMathDirection,
): {text:ResolvedNumericStyle;math:ResolvedNumericStyle} {
  const mode=presentation?.numericStyle ?? 'preserve';
  if (mode !== 'context') return {text:mode,math:mode};
  const modeFor=(direction:QuestionMathDirection):ResolvedNumericStyle=>direction==='rtl'?'arabic-indic':'western';
  return {text:modeFor(proseDirection??mathDirection),math:modeFor(mathDirection)};
}

export function resolveMathDirection(presentation?: LearnerQuestionPresentation | null): QuestionMathDirection {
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
export function resolveContentDirection(value?: string | null, preferEnglishLead = false): QuestionMathDirection | undefined {
  if (!value) return undefined;
  const prose = splitMathSegments(value)
    .filter(segment => segment.kind !== 'math')
    .map(segment => segment.value)
    .join(' ')
    .replace(HTML_TAG, ' ')
    .replace(HTML_ENTITY, ' ');
  // A trailing Arabic note must not reverse coordinates in an English prompt.
  if (preferEnglishLead && prose.search(LATIN_LETTER) >= 0 &&
      prose.search(LATIN_LETTER) < prose.search(ARABIC_LETTER)) return 'ltr';
  if (ARABIC_LETTER.test(prose)) return 'rtl';
  return LATIN_LETTER.test(prose) ? 'ltr' : undefined;
}

/**
 * The question's own language, as its author or path states it. Latin option
 * labels mark an English question, Arabic labels an Arabic one; a stored math
 * direction stands in when no label style is set. This is only a fallback for
 * text that has no letters of its own, never an override of them.
 */
export function resolveDeclaredDirection(
  presentation?: LearnerQuestionPresentation | null,
): QuestionMathDirection | undefined {
  if (presentation?.optionLabelStyle === 'latin') return 'ltr';
  if (presentation?.optionLabelStyle === 'arabic') return 'rtl';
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
export function resolveQuestionDirection(
  value?: string | null,
  presentation?: LearnerQuestionPresentation | null,
): QuestionMathDirection | undefined {
  return resolveContentDirection(value, presentation?.mathDirection === 'ltr') ?? resolveDeclaredDirection(presentation);
}

/**
 * Choice labels and prose are separate axes. A declared Latin/Arabic label
 * convention controls the tile reading order, not the stem language or the
 * direction used to typeset formulas. Unlabelled legacy rows keep their
 * prose-first fallback.
 */
export function resolveChoiceDirection(
  stem?: string | null,
  presentation?: LearnerQuestionPresentation | null,
): QuestionMathDirection {
  if (presentation?.optionLabelStyle === 'latin') return 'ltr';
  if (presentation?.optionLabelStyle === 'arabic') return 'rtl';
  return resolveQuestionDirection(stem, presentation) ?? 'rtl';
}

/**
 * Default labels follow the shuffled display order (A, B, C...). Authored
 * custom labels are stored against the persisted option index instead, so they
 * must keep following their original option identity after shuffling.
 */
export function resolveOptionLabelIndex(
  presentation: LearnerQuestionPresentation | null | undefined,
  optionIndex: number,
  displayIndex: number,
  forceOriginalIndex = false,
): number {
  const hasCustomLabels = Boolean(presentation?.optionLabels?.some((label) => label.trim()));
  return forceOriginalIndex || hasCustomLabels ? optionIndex : displayIndex;
}

/** Both attempt and review use the same pinned scope, never aggregate subject results. */
export function assessmentOptionLabel(
  title: string | undefined,
  question: {
    pathCode?: string;
    learnerPresentation?: LearnerQuestionPresentation;
    optionsEmbeddedInImage: boolean;
    options: Array<{ index: number; text: string }>;
  },
  option: { index: number; text: string },
  displayIndex: number,
): string {
  const path = question.pathCode?.trim().toLowerCase();
  const tahsili = recognizePathFamily(path || title) === 'tahsili';
  const embedded = question.optionsEmbeddedInImage;
  const presentation = pathPresentation(question.learnerPresentation, path ?? (tahsili ? 'tahsili' : undefined));
  // Numbering or math direction alone does not pin a label convention.
  const labelPresentation = presentation?.optionLabelStyle || presentation?.optionLabels?.some(label => label.trim()) ? presentation : undefined;
  const legacyLatin = tahsili || (embedded && question.options.some(item => /^[a-d]$/i.test(item.text.trim())));
  return optionLabel(
    resolveOptionLabelIndex(presentation, option.index, displayIndex, embedded || tahsili),
    labelPresentation,
    embedded ? option.text : undefined,
    legacyLatin,
  );
}

/**
 * Only an explicitly punctuated pure label matching an actually rendered chip
 * is redundant. Bare letters may be variables, and prefixes or mismatched
 * labels could be authored answer content; keep them exactly intact.
 */
export function stripDuplicateOptionLabel(text: string | null | undefined, label: string, hasArtwork: boolean, chipVisible = false): string {
  const value = (text ?? '').trim();
  const chip = label.trim();
  if (!hasArtwork || !chipVisible || !chip || !value) return value;
  const marked = [`(${chip})`, `[${chip}]`, `${chip})`, `${chip}.`, `${chip}:`, `${chip}：`];
  return marked.includes(value) ? '' : value;
}
