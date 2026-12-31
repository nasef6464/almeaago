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
