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
 * Owner rule (2026-12-27): drawn choices and text-table choices are always
 * 2x2 for four options — phone, tablet and desktop alike — so each figure
 * or table stays readable instead of shrinking into one row or one column.
 * Plain text choices keep the automatic widest-choice fit.
 */
export function choiceGridColumns({ count, hasImages, hasTables, available, preferred, gap, desktop }: ChoiceGridLayoutInput): number {
  if ((hasImages || hasTables) && count >= 2) return 2;
  const upper = Math.min(count, desktop ? 4 : 2);
  const candidates = [4, 3, 2];
  // Four and six choices use complete rows when possible. Five choices can
  // use three or two; both leave only one unused grid slot.
  const fitting = candidates.find(n => n <= upper &&
    (n === 2 || count <= 5 || count % n === 0) &&
    !(count === 4 && n === 3) && n * preferred + (n - 1) * gap <= available);
  return fitting ?? 1;
}
