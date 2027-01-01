export interface PagedResult<T> {
  items: T[];
  page?: number;
  limit?: number;
  hasMore: boolean;
  total?: number;
}

export interface FetchAllPagesResult<T> {
  items: T[];
  /** True when the page cap was reached while the server still had more rows. */
  truncated: boolean;
  /** True when the list kept changing during the walk (even after one
   * restart), so the returned rows are deduped best-effort, not proven
   * complete. Callers must surface this like truncation. */
  changed?: boolean;
  total?: number;
}

class ListChangedError extends Error {
  partial: { items: { id: string }[]; total?: number };
  constructor(partial: { items: { id: string }[]; total?: number }) {
    super('تغيّرت القائمة أثناء التحميل.');
    this.partial = partial;
  }
}

/**
 * Fetches every page of a hasMore-paginated list instead of silently keeping
 * only the first page. The walk is bounded by maxPages; hitting the bound is
 * reported as `truncated` so callers must surface it, never hide it.
 * Malformed pages (wrong page echo, oversized page) fail closed.
 *
 * Offset pagination shifts when rows are inserted/removed mid-walk, which
 * shows up as duplicate ids or a changing total. That used to fail the
 * whole load; now the walk restarts once, and if the list is still moving
 * the deduped rows are returned with `changed: true` (and truncated) so
 * the caller shows an explicit incomplete-list notice instead of an error
 * or a silently wrong list.
 */
export async function fetchAllPages<T extends { id: string }>(
  fetchPage: (page: number) => Promise<PagedResult<T>>,
  options: { limit: number; maxPages?: number },
): Promise<FetchAllPagesResult<T>> {
  try {
    return await walkPages(fetchPage, options);
  } catch (err) {
    if (!(err instanceof ListChangedError)) throw err;
  }
  try {
    return await walkPages(fetchPage, options);
  } catch (err) {
    if (!(err instanceof ListChangedError)) throw err;
    return {
      items: err.partial.items as T[],
      truncated: true,
      changed: true,
      total: err.partial.total,
    };
  }
}

async function walkPages<T extends { id: string }>(
  fetchPage: (page: number) => Promise<PagedResult<T>>,
  options: { limit: number; maxPages?: number },
): Promise<FetchAllPagesResult<T>> {
  const maxPages = options.maxPages ?? 20;
  const items: T[] = [];
  const seen = new Set<string>();
  let total: number | undefined;
  for (let page = 1; page <= maxPages; page++) {
    const result = await fetchPage(page);
    if (
      !result || !Array.isArray(result.items) || typeof result.hasMore !== 'boolean'
      || (result.page !== undefined && result.page !== page)
      || (result.limit !== undefined && result.limit !== options.limit)
      || result.items.length > options.limit
      || result.items.some((row) => !row || typeof row.id !== 'string' || !row.id)
    ) {
      throw new Error('تعذر التحقق من اكتمال القائمة.');
    }
    if (typeof result.total === 'number' && Number.isFinite(result.total)) {
      if (total !== undefined && total !== result.total) {
        throw new ListChangedError({ items, total: result.total });
      }
      total = result.total;
    }
    for (const row of result.items) {
      if (seen.has(row.id)) throw new ListChangedError({ items, total });
      seen.add(row.id);
      items.push(row);
    }
    if (!result.hasMore) {
      if (total !== undefined && items.length < total) {
        throw new ListChangedError({ items, total });
      }
      return { items, truncated: false, total };
    }
    if (result.items.length === 0) throw new Error('تعذر التحقق من اكتمال القائمة.');
    if (page === maxPages) return { items, truncated: true, total };
  }
  return { items, truncated: true, total };
}
