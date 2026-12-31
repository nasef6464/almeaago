import { useEffect, useState } from 'react';

type Filters = { page: number; limit: number; search: string };
type Page<T> = { items: T[]; hasMore: boolean };
type Query = { page: number; search: string; debounce: boolean };
type Result<T> = { query: Query; data?: Page<T> };

function initialQuery(): Query {
  return { page: 1, search: '', debounce: false };
}

// Keep the current filter across tab switches, but never show a previous request's rows.
export function useTrainerDirectory<T>(
  active: boolean,
  load: (filters: Filters, signal: AbortSignal) => Promise<Page<T>>,
) {
  const [query, setQuery] = useState(initialQuery);
  const [result, setResult] = useState<Result<T>>();
  const search = query.search.trim();
  const tooLong = new TextEncoder().encode(search).length > 160;

  useEffect(() => {
    if (!active || tooLong) {
      setResult(undefined);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const data = await load({ page: query.page, limit: 20, search }, signal);
        if (signal.aborted) return;
        if (!data.items?.length && query.page > 1) {
          // Reset once instead of walking back through many pages after bulk removal.
          setQuery(current => current === query ? { ...query, page: 1, debounce: false } : current);
          return;
        }
        setResult({ query, data });
      } catch {
        if (!signal.aborted) setResult({ query });
      }
    }, query.debounce ? 300 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [active, load, query, search, tooLong]);

  const current = result?.query === query ? result : undefined;
  const loading = active && !tooLong && !current;
  const items = current?.data?.items ?? [];
  const failed = !!current && !current.data;
  const refresh = () => setQuery(previous => ({ ...previous, debounce: false }));
  const controls = {
    search: query.search,
    page: query.page,
    loading,
    failed,
    tooLong,
    count: items.length,
    hasMore: !!current?.data?.hasMore,
    setSearch: (value: string) => setQuery({ search: value, page: 1, debounce: !!value.trim() }),
    setPage: (page: number) => setQuery({ ...query, page, debounce: false }),
    refresh,
  };
  return { items, controls, reset: () => setQuery(initialQuery()) };
}

export type TrainerDirectoryControls = ReturnType<typeof useTrainerDirectory>['controls'];
