import { useEffect, useRef, useState } from 'react';
import { reportingClient } from '../../../reporting/api/reporting-client';
import type { ReportingResultPage } from '../../../reporting/api/reporting-types';

export type SchoolResultTarget = { id: string; title: string };

export function SchoolAssessmentResultsDialog({ schoolId, assessment, onClose }: {
  schoolId: string; assessment: SchoolResultTarget; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<ReportingResultPage>();
  const [error, setError] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    setError(false);
    reportingClient.results({ schoolId, assessmentId: assessment.id }, page, 20, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [schoolId, assessment.id, page, retry]);

  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); onClose(); }}
    aria-labelledby="school-result-title" dir="rtl"
    className="m-auto max-h-[85vh] w-[94%] max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 text-right shadow-xl backdrop:bg-black/50">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h3 id="school-result-title" className="text-lg font-black">نتائج: {assessment.title}</h3>
      <button type="button" onClick={onClose} className="rounded-xl border px-4 py-2 font-bold">إغلاق</button>
    </header>
    <p className="my-3 text-sm text-slate-600">النتائج المسجلة ضمن نطاق مدرستك والفصول المخولة فقط. الدرجة نسبة خام وليست درجة قياس معيارية.</p>
    {error ? <p role="alert" className="text-rose-700">تعذر تحميل النتائج أو لا توجد صلاحية. <button onClick={() => setRetry(v => v + 1)} className="font-bold underline">إعادة المحاولة</button></p>
      : !result ? <p role="status">جاري تحميل النتائج…</p>
      : result.items.length === 0 ? <p>لا توجد نتائج مسجلة في هذه الصفحة.</p>
      : <>
        <p className="mb-2 text-sm font-bold">عدد المحاولات المسجلة: {result.total}</p>
        <ul className="divide-y divide-slate-100">
          {result.items.map(item => <li key={item.attemptId} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div><p className="font-bold">{item.studentName}</p><p className="text-xs text-slate-600">{new Date(item.finalizedAt).toLocaleDateString('ar-SA')}</p></div>
            <div className="text-sm"><span className="font-black">{item.score}%</span> · صحيحة {item.correctAnswers} · خاطئة {item.wrongAnswers} · متروكة {item.unanswered}</div>
          </li>)}
        </ul>
      </>}
    {result && (page > 1 || result.hasMore) && <nav aria-label="صفحات النتائج" className="mt-4 flex gap-3">
      <button disabled={page === 1} onClick={() => setPage(v => v - 1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">السابق</button>
      <span className="self-center">{page}</span>
      <button disabled={!result.hasMore} onClick={() => setPage(v => v + 1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">التالي</button>
    </nav>}
  </dialog>;
}
