import {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {reportingClient} from './api/reporting-client';
import type {PublishedGoalSupplyPage} from './api/reporting-types';

const number = new Intl.NumberFormat('ar-SA');

export function PublishedGoalSupplyPanel({reload}: {reload: number}) {
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const key = `${reload}:${page}:${retry}`;
  const [loaded, setLoaded] = useState<{key: string; result: PublishedGoalSupplyPage | null | 'error'}>();

  useEffect(() => {
    const controller = new AbortController();
    reportingClient.publishedGoalSupply(page, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) setLoaded({key, result});
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({key, result: 'error'});
      });
    return () => controller.abort();
  }, [key, page]);

  const result = loaded?.key === key ? loaded.result : undefined;
  if (result === null) return null;
  const hasMore = result !== 'error' && result?.hasMore === true;
  return (
    <section aria-labelledby="published-goal-supply-heading" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <header>
        <h2 id="published-goal-supply-heading" className="text-lg font-black text-slate-900">مخزون القياس للأهداف المنشورة</h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">عدد عائلات الأسئلة المراجَعة لكل مهارة حسب إصدار الهدف. قد تظهر العائلة في أكثر من مهارة، لذلك لا تُجمع الأعداد لتقدير مخزون الاختبار.</p>
        <p className="mt-1 text-sm leading-6 text-slate-600">يفحص المحتوى الظاهر في ساحة التعلم وموضوعات التأسيس. بعضه قد يحتاج اشتراكًا.</p>
      </header>
      {result === undefined ? (
        <p role="status" className="text-sm text-slate-600">جارٍ تحميل مخزون القياس…</p>
      ) : result === 'error' ? (
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
          <p>تعذر تحميل مخزون القياس.</p>
          <button type="button" className="rounded-lg border px-3 py-2 font-semibold" onClick={() => setRetry(value => value + 1)}>إعادة المحاولة</button>
        </div>
      ) : (
        <>
          {result.items.length ? (
            <ul className="divide-y divide-slate-200 rounded-xl bg-slate-50">
              {result.items.map(item => (
                <li key={JSON.stringify([item.goalId, item.version, item.skillId])} className="grid gap-2 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="min-w-0 break-words">
                    <p className="font-semibold text-slate-900">{item.skillName}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {item.pathName} / {item.subjectName} · الإصدار <bdi>{item.version}</bdi> · الهدف <bdi>{item.goalId.slice(-8)}</bdi>
                    </p>
                    {item.content?.status === 'hidden' ? (
                      <p className="mt-1 text-sm text-slate-600">المسار أو المادة مخفيان في ساحة التعلم.</p>
                    ) : item.content?.status === 'visible' && (
                      <ul aria-label="محتوى المهارة" className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                        <li>{item.content.hasFoundation ? 'تأسيس ظاهر' : (
                          <Link className="font-semibold text-amber-900 underline" to="/admin-dashboard/content?tab=foundation">ينقصها تأسيس ظاهر</Link>
                        )}</li>
                        <li>{item.content.hasTraining ? 'تدريب ظاهر يتضمن المهارة' : (
                          <Link className="font-semibold text-amber-900 underline" to="/admin-dashboard/assessments">ينقصها تدريب ظاهر يتضمن المهارة</Link>
                        )}</li>
                      </ul>
                    )}
                  </div>
                  <div className="text-sm text-slate-700 sm:text-end">
                    <p><strong className="text-indigo-900">{number.format(item.reviewedFamilies)}</strong> عائلات مراجَعة</p>
                    {item.minimumReviewedFamilies === null ? (
                      <p>لا تشترط سياسة الإصدار العائلات المراجَعة</p>
                    ) : (
                      <p className={item.reviewedFamilies < item.minimumReviewedFamilies ? 'font-semibold text-amber-800' : undefined}>
                        الحد الأدنى في السياسة {number.format(item.minimumReviewedFamilies)}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
              {page === 1 ? 'لا توجد أهداف منشورة بعد.' : 'لا توجد مهارات إضافية في هذه الصفحة.'}
            </p>
          )}
        </>
      )}
      {(page > 1 || hasMore) && (
        <nav aria-label="صفحات مخزون القياس" className="flex flex-wrap items-center gap-2 text-sm">
          <button type="button" className="rounded-lg border px-3 py-2 font-semibold disabled:opacity-50" disabled={page === 1} onClick={() => setPage(value => value - 1)}>السابق</button>
          <span>صفحة {number.format(page)}</span>
          <button type="button" className="rounded-lg border px-3 py-2 font-semibold disabled:opacity-50" disabled={!hasMore} onClick={() => setPage(value => value + 1)}>التالي</button>
        </nav>
      )}
    </section>
  );
}
