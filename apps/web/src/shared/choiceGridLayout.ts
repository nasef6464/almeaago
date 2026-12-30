export interface ChoiceGridLayoutInput {
  count: number;
  hasImages?: boolean;
  hasTables?: boolean;
  available: number;
  preferred: number;
  gap: number;
  desktop: boolean;
}

/**
 * A choice grid is "wide" by its own container width, never by the viewport:
 * the review phone preview is a ~342px grid on a desktop screen and must lay
 * text choices out like a phone, while a wide preview/desktop card may use
 * one row.
 */
export function isWideChoiceContainer(available: number): boolean {
  return available >= 768;
}

/**
 * Owner display system (2026-12-27): the platform arranges choices
 * automatically from the widest choice and the container width — short
 * choices four in one row, medium choices 2x2, long choices one per row —
 * adapting to phone, tablet and laptop with no per-question setting. This
 * applies to text, equation, figure and table choices alike; each choice
 * is its own field, never merged into one image. `preferred` is the
 * readable width of the widest choice, so a figure or table that only
 * fits twice across lands in 2x2 and one that fits four across uses a row.
 */
export function choiceGridColumns({ count, available, preferred, gap }: ChoiceGridLayoutInput): number {
  const upper = Math.min(count, 4);
  const candidates = [4, 3, 2];
  // Four and six choices use complete rows when possible. Five choices can
  // use three or two; both leave only one unused grid slot.
  const fitting = candidates.find(n => n <= upper &&
    (n === 2 || count <= 5 || count % n === 0) &&
    !(count === 4 && n === 3) && n * preferred + (n - 1) * gap <= available);
  return fitting ?? 1;
}

/**
 * Reading order of the choice tiles follows the question's own text: an
 * English question prints A at the left and D at the right, as the book does,
 * while an Arabic question keeps the Arabic order. A choice's own text never
 * decides this; the stem does, so a numeric or formula-only choice stays in
 * the same order as its siblings.
 *
 * A stem with no letters at all (a bare number, symbol or formula) says
 * nothing by itself, so the question's declared language decides: an English
 * row whose stem is only math still prints A at the left. Only a question with
 * neither a text direction nor a declared one keeps the Arabic page order.
 */
export function choiceGridDirection(
  stemDirection?: string | null,
  questionDirection?: string | null,
): 'ltr' | 'rtl' {
  if (stemDirection === 'ltr' || stemDirection === 'rtl') return stemDirection;
  return questionDirection === 'ltr' ? 'ltr' : 'rtl';
}
