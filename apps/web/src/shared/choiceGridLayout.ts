export interface ChoiceGridLayoutInput {
  count: number;
  hasImages?: boolean;
  hasTables?: boolean;
  /** Width of the choice grid's own container, never the viewport: the
   * review phone preview is a ~342px grid on a desktop screen and must lay
   * out like a phone, while a wide preview/desktop card may use one row. */
  available: number;
  /** Widest choice measured unwrapped, including its label/padding chrome. */
  preferred: number;
  gap: number;
}

/**
 * A medium choice may wrap inside a two-column tile instead of forcing one
 * choice per row: up to this unwrapped width (chrome included) it still
 * reads as a short phrase, not a long sentence.
 */
const MEDIUM_MAX_PREFERRED = 460;
/** Narrowest tile a wrapped medium choice stays readable in. */
const MEDIUM_MIN_TILE = 200;
/** A medium choice may wrap a little inside its tile; beyond this the
 * label/radio chrome leaves too little text width and it reads as long
 * for that container, so it stacks one per row (e.g. on a phone). */
const MEDIUM_MAX_WRAP_RATIO = 1.3;

/**
 * Owner rule (2026-12-27): the platform arranges choices automatically by
 * answer length and available space, with no per-question manual layout —
 * short choices four in a row, medium choices and drawn/table choices
 * 2x2, long choices one per row — adapting to phone, tablet and laptop
 * through the container width alone.
 *
 * - Drawn choices and text-table choices are 2x2 at every width so each
 *   figure or table stays readable instead of shrinking into one row or
 *   stretching into one column.
 * - Short text choices use as many columns (up to four) as fit unwrapped
 *   in the container: four in a row on tablet/laptop, fewer on a phone
 *   where four tiles would crowd the label and text.
 * - Medium text choices that no longer fit unwrapped still share two
 *   columns and wrap, as long as each tile stays readable.
 * - Long text choices get one row each, unless the container is so wide
 *   that two fit unwrapped with room to spare.
 */
export function choiceGridColumns({ count, hasImages, hasTables, available, preferred, gap }: ChoiceGridLayoutInput): number {
  if (count <= 1) return 1;
  if (hasImages || hasTables) return Math.min(2, count);

  const candidates = [4, 3, 2];
  // Four and six choices use complete rows when possible. Five choices can
  // use three or two; both leave only one unused grid slot.
  const fitting = candidates.find(n => n <= count &&
    (n === 2 || count <= 5 || count % n === 0) &&
    !(count === 4 && n === 3) && n * preferred + (n - 1) * gap <= available);
  if (fitting) return fitting;

  const tile = (available - gap) / 2;
  if (preferred <= MEDIUM_MAX_PREFERRED && tile >= MEDIUM_MIN_TILE &&
    preferred <= tile * MEDIUM_MAX_WRAP_RATIO) return 2;
  return 1;
}
