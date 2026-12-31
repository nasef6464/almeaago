import {
  pathPresentation,
  type LearnerQuestionPresentation,
} from './questionPresentation.ts';

export type QuestionOptionView = {
  index: number;
  text: string;
  assetId?: string;
  imageUrl?: string;
};

export type QuestionFeedbackView = {
  correctOptionIndex?: number | null;
  explanation?: string;
  hint?: string;
  solvingStrategy?: string;
  videoUrl?: string;
};

/**
 * Canonical view model shared across learner, preview, classroom, AI tutor,
 * and review surfaces. Presentation policy is normalized once here instead of
 * being re-derived inside individual cards.
 */
export type QuestionViewModel = {
  id: string;
  version?: number;
  text: string;
  passage?: string;
  imageAssetId?: string;
  imageUrl?: string;
  imageAlt?: string;
  options: QuestionOptionView[];
  /** True only when the question declares embedded options AND a stem figure actually exists. */
  optionsEmbeddedInImage: boolean;
  pathCode?: string;
  presentation?: LearnerQuestionPresentation | null;
  feedback?: QuestionFeedbackView;
};

/**
 * Single rule preventing blank questions: legacy `optionsEmbeddedInImage` may
 * suppress text/options only when a real stem image is available to display.
 */
export function resolveEffectiveEmbeddedOptions(
  declaredEmbedded: boolean | undefined,
  hasStemMedia: boolean,
): boolean {
  return Boolean(declaredEmbedded && hasStemMedia);
}

export function normalizeQuestionPresentation(
  presentation: LearnerQuestionPresentation | null | undefined,
  pathText?: string | null,
): LearnerQuestionPresentation | undefined {
  return pathPresentation(presentation, pathText ?? undefined);
}
