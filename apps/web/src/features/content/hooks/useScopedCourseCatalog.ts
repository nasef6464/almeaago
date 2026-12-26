import { useEffect, useState } from 'react';

type LoadPage<T> = (pathId: string, subjectId: string, search: string, page: number, signal: AbortSignal) => Promise<{ items: T[]; hasMore: boolean }>;

// Bounded scoped picker shared by the course assessment and lesson sources.
export function useScopedCourseCatalog<T>(pathId: string, subjectId: string, load: LoadPage<T>, failureMessage: string) {
  const scope = JSON.stringify([pathId, subjectId]);
  const [selection, setSelection] = useState({ scope, search: '', page: 1, retry: 0 });
  const current = selection.scope === scope ? selection : { scope, search: '', page: 1, retry: 0 };
  const { search, page, retry } = current;
  const key = JSON.stringify([scope, search, page, retry]);
  const [response, setResponse] = useState<{ key: string; items: T[]; hasMore: boolean; error: string } | null>(null);
  const matching = response?.key === key ? response : null;

  useEffect(() => {
    setSelection(previous => previous.scope === scope ? previous : { scope, search: '', page: 1, retry: 0 });
  }, [scope]);

  useEffect(() => {
    if (!pathId || !subjectId) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      load(pathId, subjectId, search.trim(), page, controller.signal)
        .then(result => {
          if (!controller.signal.aborted) setResponse({
            key,
            items: result.items,
            hasMore: result.hasMore,
            error: '',
          });
        })
        .catch(() => {
          if (!controller.signal.aborted) setResponse({ key, items: [], hasMore: false, error: failureMessage });
        });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [pathId, subjectId, search, page, key, load, failureMessage]);

  return {
    search, page,
    loading: Boolean(pathId && subjectId && !matching),
    items: matching?.items ?? [],
    error: matching?.error || '',
    hasMore: matching?.hasMore ?? false,
    setSearch: (next: string) => setSelection({ scope, search: next, page: 1, retry: 0 }),
    setPage: (next: number) => setSelection({ scope, search, page: Math.max(1, next), retry: 0 }),
    reload: () => setSelection({ scope, search, page, retry: retry + 1 }),
  };
}
