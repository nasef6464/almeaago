import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/** Reclassify a reviewed old clip as separate artwork without losing provenance
 * or relying on legacy option-visibility flags. Never infer the image contents. */
export function separateFigureSourceMeta(sourceMeta: unknown): Record<string, unknown> | null {
  const meta = sourceMeta == null ? {} : record(sourceMeta);
  if (!meta) return null;
  const raw = meta.learnerPresentation;
  const presentation = raw == null ? {} : record(raw);
  if (!presentation) return null;
  return { ...meta, learnerPresentation: { ...presentation, showOptionText: true, showOptionLabels: true } };
}

export function separateFigurePreview(presentation: LearnerQuestionPresentation | undefined): LearnerQuestionPresentation {
  return { ...presentation, showOptionText: true, showOptionLabels: true };
}
