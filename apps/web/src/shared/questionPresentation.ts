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
    ? path === 'tahsili' || path === 'p_tahsili'
    : /تحصيلي|\btahsili\b/i.test(title?.replace(/[\u064B-\u065F]/g, '') ?? '');
  const embedded = question.optionsEmbeddedInImage;
  const presentation = question.learnerPresentation;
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
