import { useEffect, useRef, useState } from 'react';
import { contentClient } from '../../content/api/content-client';
import type { LearnerCourseSummary, LearnerLibrarySummary } from '../../content/api/content-types';

type Item = LearnerCourseSummary | LearnerLibrarySummary;
type Extra<T> = { scope: string; page: number; items: T[]; hasMore: boolean; loading: boolean; error: string };

export function useLearnerResourcePages<T extends Item>(
  scope: string,
  path: string,
  subject: string,
  kind: 'courses' | 'library',
  initial?: { items: T[]; hasMore: boolean },
  collectionId = '',
) {
  const [retryNonce, setRetryNonce] = useState(0);
  const effectiveScope = `${scope}:${collectionId}`;
  const [state, setState] = useState<Extra<T> | null>(null);
  const request = useRef<AbortController | null>(null);
  const current = useRef(effectiveScope);
  current.current = effectiveScope;
  useEffect(() => {
    setState(null);
    request.current?.abort();
    request.current = null;
    if (kind !== 'library' || !collectionId || !path || !subject) return () => { request.current?.abort(); request.current = null; };
    const controller = new AbortController();
    request.current = controller;
    setState({ scope: effectiveScope, page: 1, items: [], hasMore: false, loading: true, error: '' });
    contentClient.learnerResourcePage<T>(path, subject, 'library', 1, controller.signal, collectionId).then(
      (result) => {
        if (controller.signal.aborted || current.current !== effectiveScope) return;
        setState({ scope: effectiveScope, page: 1, items: result.items, hasMore: result.hasMore, loading: false, error: '' });
      },
      (err) => {
        if (!controller.signal.aborted && current.current === effectiveScope) {
          setState({ scope: effectiveScope, page: 1, items: [], hasMore: false, loading: false, error: err instanceof Error ? err.message : 'تعذر تحميل ملفات القسم.' });
        }
      },
    ).finally(() => { if (request.current === controller) request.current = null; });
    return () => { controller.abort(); };
  }, [effectiveScope, path, subject, kind, collectionId, initial, retryNonce]);
  const extra = state?.scope === effectiveScope ? state : null;
  const usingCollection = kind === 'library' && Boolean(collectionId);
  const hasMore = usingCollection ? Boolean(extra?.hasMore) : initial ? (extra?.hasMore ?? initial.hasMore) : false;
  const items = usingCollection ? (extra?.items || []) : initial ? [...initial.items, ...(extra?.items || [])] : [];
  async function loadMore() {
    if ((!usingCollection && !initial) || !hasMore || request.current) return;
    const controller = new AbortController(); request.current = controller;
    const page = (extra?.page || 1) + 1;
    setState({ scope: effectiveScope, page: extra?.page || 1, items: extra?.items || [], hasMore: true, loading: true, error: '' });
    try {
      const result = await contentClient.learnerResourcePage<T>(path, subject, kind, page, controller.signal, collectionId || undefined);
      if (controller.signal.aborted || current.current !== effectiveScope) return;
      if (result.pathId !== path || result.subjectId !== subject || result.page !== page || !Array.isArray(result.items) || typeof result.hasMore !== 'boolean') throw new Error('تعذر التحقق من المحتوى المحمل.');
      const previous = extra?.items || [];
      const baseItems = usingCollection ? [] : (initial?.items || []);
      const known = new Set([...baseItems, ...previous].map(item => item.id));
      const added = result.items.filter(item => { if (known.has(item.id)) return false; known.add(item.id); return true; });
      setState({ scope: effectiveScope, page, items: [...previous, ...added], hasMore: result.hasMore, loading: false, error: '' });
    } catch (error) {
      if (!controller.signal.aborted && current.current === effectiveScope) setState({ scope: effectiveScope, page: extra?.page || 1, items: extra?.items || [], hasMore: true, loading: false, error: error instanceof Error ? error.message : 'تعذر تحميل المزيد.' });
    } finally { if (request.current === controller) request.current = null; }
  }
  function retry() {
    if (usingCollection && !extra?.items.length) setRetryNonce(n => n + 1);
    else void loadMore();
  }
  return { items, hasMore, loading: extra?.loading || false, error: extra?.error || '', loadMore, retry };
}
