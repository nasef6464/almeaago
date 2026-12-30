import { useEffect, useRef, useState } from 'react';
import { parentsClient } from '../../api/parents-client';
import type { ParentResultPage } from '../../api/parents-types';
import { formatParentDate, formatParentScore, scoreTone } from '../../pages/parent-dashboard/parentDashboardHelpers';
import { ParentLoadingState } from './ParentLoadingState';

const PAGE_SIZE = 20;
type PageState = { key: string; data: ParentResultPage | null; error: string };
type PendingPage = { key: string; controller: AbortController; promise: Promise<ParentResultPage>; subscriber: symbol };

/** Mounted for one current parent/child pair only. Pagination never reuses another child's page. */
export function ParentResultsList({ studentId }: { studentId: string }) {
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<PageState | null>(null);
  const pending = useRef<PendingPage | null>(null);
  const key = JSON.stringify([studentId, page, retry]);
  const current = state?.key === key ? state : null;

  useEffect(() => {
    const subscriber = Symbol('parent-results');
    if (pending.current?.key !== key) {
      pending.current?.controller.abort();
      const controller = new AbortController();
      const promise = parentsClient.results(studentId, page, PAGE_SIZE, controller.signal);
      pending.current = { key, controller, promise, subscriber };
    }
    const request = pending.current;
    request.subscriber = subscriber;
    let active = true;
    request.promise
      .then(data => {
        if (!active || request.controller.signal.aborted) return;
        if (!data || data.page !== page || data.limit !== PAGE_SIZE || !Array.isArray(data.items) ||
          data.items.length > PAGE_SIZE || typeof data.hasMore !== 'boolean' || (data.hasMore && !data.items.length)) {
          throw new Error('تعذر التحقق من صفحة سجل النتائج.');
        }
        setState({ key, data, error: '' });
      })
      .catch(error => {
        if (active && !request.controller.signal.aborted) setState({ key, data: null, error: error instanceof Error ? error.message : 'تعذر تحميل النتائج.' });
      })
      .finally(() => {
        if (pending.current === request && request.subscriber === subscriber) pending.current = null;
      });
    return () => {
      active = false;
      // React StrictMode immediately re-subscribes to the same page. Share
      // that in-flight GET, but cancel on actual unmount or changed page.
      queueMicrotask(() => {
        if (pending.current === request && request.subscriber === subscriber) {
          request.controller.abort();
          pending.current = null;
        }
      });
    };
  }, [studentId, page, retry, key]);

  return (
    <>
      {!current ? <ParentLoadingState /> : current.error ? (
        <div role="alert" className="m-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-100 bg-rose-50 p-4 text-sm font-bold text-rose-800">
          <span>{current.error}</span>
          <button type="button" onClick={() => setRetry(value => value + 1)} className="rounded-lg border border-rose-300 px-3 py-2">إعادة المحاولة</button>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {current.data?.items.length ? current.data.items.map(row => (
            <article key={row.attemptId} className="grid gap-3 p-5 sm:grid-cols-[1fr_auto] sm:items-center hover:bg-slate-50/50 transition-colors">
              <div className="min-w-0">
                <div className="font-black text-slate-900 text-sm break-words">{row.title}</div>
                <div className="mt-1 text-xs font-bold text-slate-500">المحاولة #{row.attemptNumber} · تاريخ الإتمام: {formatParentDate(row.finalizedAt)} · استغرق: {Math.round(row.timeSpentSeconds / 60)} دقيقة</div>
                <div className="mt-2 text-xs font-bold text-slate-500 flex flex-wrap items-center gap-3">
                  <span className="text-emerald-700">صحيح: {row.correctAnswers} ✓</span>
                  <span className="text-rose-700">خطأ: {row.wrongAnswers} ✗</span>
                  <span className="text-slate-600">دون إجابة: {row.unanswered}</span>
                </div>
              </div>
              <div className={`rounded-2xl border px-4 py-3 text-2xl font-black text-center ${scoreTone(row.score)}`}>{formatParentScore(row.score)}</div>
            </article>
          )) : (
            <p className="p-10 text-center text-sm font-bold text-slate-600">{page === 1 ? 'لا توجد نتائج اختبارات معتمدة مسجلة لهذا الطالب.' : 'لا توجد نتائج في هذه الصفحة.'}</p>
          )}
        </div>
      )}
      {(current?.data || page > 1) && (
        <nav aria-label="صفحات سجل النتائج" className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-100 p-4 text-sm font-bold">
          <button type="button" disabled={page === 1 || !current} onClick={() => setPage(value => Math.max(1, value - 1))} className="rounded-xl border px-4 py-2 disabled:opacity-50">السابق</button>
          <span aria-live="polite">صفحة {page}</span>
          <button type="button" disabled={!current?.data?.hasMore} onClick={() => setPage(value => value + 1)} className="rounded-xl border px-4 py-2 disabled:opacity-50">التالي</button>
        </nav>
      )}
    </>
  );
}
