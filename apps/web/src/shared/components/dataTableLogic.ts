export type SortDirection = 'asc' | 'desc';
export interface SortState { columnId: string; direction: SortDirection }
export type SortValue = string | number | boolean | null | undefined;

const collator = new Intl.Collator('ar', { numeric: true, sensitivity: 'base' });

function compareValues(a: SortValue, b: SortValue): number {
  // Missing values always sort last, in both directions (handled by caller sign).
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return collator.compare(String(a), String(b));
}

/** Stable client-side sort; returns a new array, never mutates `rows`. */
export function sortRows<T>(rows: readonly T[], value: (row: T) => SortValue, direction: SortDirection): T[] {
  const sign = direction === 'desc' ? -1 : 1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const va = value(a.row);
      const vb = value(b.row);
      const compared = va == null || vb == null ? compareValues(va, vb) : sign * compareValues(va, vb);
      return compared !== 0 ? compared : a.index - b.index;
    })
    .map(({ row }) => row);
}

export function nextSort(current: SortState | null, columnId: string): SortState {
  if (current?.columnId === columnId && current.direction === 'asc') return { columnId, direction: 'desc' };
  return { columnId, direction: 'asc' };
}

export function pageCount(total: number, pageSize: number): number {
  if (!Number.isFinite(total) || total <= 0 || pageSize <= 0) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

export function clampPage(page: number, totalPages: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.trunc(page)), Math.max(1, totalPages));
}

/** Keys that activate a clickable table row from the keyboard. */
export function isRowActivationKey(key: string): boolean {
  return key === 'Enter' || key === ' ';
}

/** Default accessible name for a table's horizontal scroll region. */
export function defaultScrollLabel(caption: string): string {
  return `${caption}، مرّر أفقيًا لعرض كل الأعمدة`;
}
