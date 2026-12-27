export type QuestionMathDirection = 'ltr' | 'rtl';

export interface LearnerQuestionPresentation {
  questionNumber?: string;
  showQuestionNumber?: boolean;
  showOptionLabels?: boolean;
  showOptionText?: boolean;
  optionLabelStyle?: 'arabic' | 'latin';
  optionLabels?: string[];
  mathDirection?: QuestionMathDirection;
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

/**
 * Owner rule: Tahsili always A B C D (LTR), Qudurat always Arabic labels
 * (RTL). A stored presentation from an older wrong default must not win
 * over the path convention; other presentation fields are preserved.
 */
export function pathPresentation(
  presentation: LearnerQuestionPresentation | null | undefined,
  pathText?: string | null,
): LearnerQuestionPresentation | undefined {
  const path = (pathText ?? '').trim().toLowerCase().replace(/[\u064B-\u065F]/g, '');
  const tahsili = /(^|[\s_-])(tahsili|tah)([\s_-]|$)/.test(path) || /تحصيلي/.test(path);
  const qudurat = /(^|[\s_-])(qudrat|qudurat|qdr)([\s_-]|$)/.test(path) || /قدرات/.test(path);
  if (!tahsili && !qudurat) return presentation ?? undefined;
  const { optionLabels: _labels, ...rest } = presentation ?? {};
  return tahsili
    ? { ...rest, optionLabelStyle: 'latin', mathDirection: 'ltr' }
    : { ...rest, optionLabelStyle: 'arabic', mathDirection: 'rtl' };
}

export function resolveMathDirection(presentation?: LearnerQuestionPresentation | null): QuestionMathDirection {
  return presentation?.mathDirection === 'rtl' ? 'rtl' : 'ltr';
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
  const tahsili = path
    ? /(^|[\s_-])(tahsili|tah)([\s_-]|$)/.test(path)
    : /تحصيلي|\btahsili\b/i.test(title?.replace(/[\u064B-\u065F]/g, '') ?? '');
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

const OPTION_LABEL_LETTERS = /^[A-Fa-fأبجدهو]$/;

/**
 * When a choice figure is the answer, a stored label letter in the option
 * text ("A", "ب", "C)") duplicates the label chip the UI already renders,
 * so it is hidden at display time. A leading "A)" prefix before real text
 * is stripped; math or value text beside a figure is left untouched.
 */
export function stripDuplicateOptionLabel(text: string | null | undefined, label: string, hasArtwork: boolean): string {
  const value = (text ?? '').trim();
  if (!hasArtwork || !value) return value;
  const bare = value.replace(/^[(\[]?\s*/, '').replace(/\s*[)\].:：-]\s*$/, '').trim();
  if (OPTION_LABEL_LETTERS.test(bare) || bare === label.trim()) return '';
  const prefix = value.match(/^[(\[]?\s*([A-Fa-fأبجدهو])\s*[)\].:：-]\s+(.+)$/s);
  if (prefix && (prefix[1].toUpperCase() === label.trim().toUpperCase() || OPTION_LABEL_LETTERS.test(prefix[1]))) {
    return prefix[2].trim();
  }
  return value;
}
