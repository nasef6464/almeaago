import { useEffect, useState } from 'react';
import { assessmentClient } from '../../assessment/api/assessment-client';
import type { AssessmentSummary } from '../../assessment/api/assessment-types';

// Search the canonical assessment catalog rather than silently limiting the
// course builder to the first 100 records. Never retain another scope's rows.
export function useCourseAssessmentOptions(pathId: string, subjectId: string) {
  const scope = JSON.stringify([pathId, subjectId]);
  const [selection, setSelection] = useState({ scope, search: '', page: 1, retry: 0 });
  const current = selection.scope === scope ? selection : { scope, search: '', page: 1, retry: 0 };
  const { search, page, retry } = current;
  const key = JSON.stringify([scope, search, page, retry]);
  const [response, setResponse] = useState<{ key: string; items: AssessmentSummary[]; hasMore: boolean; error: string } | null>(null);
  const matching = response?.key === key ? response : null;

  useEffect(() => {
    setSelection(previous => previous.scope === scope ? previous : { scope, search: '', page: 1, retry: 0 });
  }, [scope]);

  useEffect(() => {
    if (!pathId || !subjectId) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      assessmentClient.list({ pathId, subjectId, search: search.trim(), page, limit: 50, workflowStatus: 'approved' }, controller.signal)
        .then(result => {
          if (!controller.signal.aborted) setResponse({
            key,
            items: result.items.filter(item => item.pathId === pathId && item.subjectId === subjectId &&
              item.workflowStatus === 'approved' && item.isPublished && item.isVisible !== false),
            hasMore: result.hasMore,
            error: '',
          });
        })
        .catch(() => {
          if (!controller.signal.aborted) setResponse({ key, items: [], hasMore: false, error: 'تعذر تحميل الاختبارات المتاحة.' });
        });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [pathId, subjectId, search, page, key]);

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

export type CourseAssessmentOptions = ReturnType<typeof useCourseAssessmentOptions>;
