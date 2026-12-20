import { sanitizeSvgSource, validateFigureNumbers } from '../svgToWebp';
import { createBuildValidatedFigureSvg, renderFigureTemplateSvg } from './renderTemplates';

export type * from './types';
export { renderFigureTemplateSvg, createBuildValidatedFigureSvg };

/**
 * Generates SVG from a deterministic template spec, sanitizes it strictly,
 * and rejects approval if any rendered number is missing from spec.facts or questionText.
 */
export const buildValidatedFigureSvg = createBuildValidatedFigureSvg({
  sanitizeSvgSource,
  validateFigureNumbers,
});
