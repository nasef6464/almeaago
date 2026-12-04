import {useEffect, useState} from 'react';
import {reportingClient} from './api/reporting-client';
import type {IndependentGoalMeasurement} from './api/reporting-types';

const numbers = new Intl.NumberFormat('ar-SA');
const utcDate = new Intl.DateTimeFormat('ar-SA-u-ca-gregory', {dateStyle:'medium', timeZone:'UTC'});

export function IndependentGoalMeasurementPanel({actorId, reload}: {actorId: string; reload: number}) {
  const key = JSON.stringify([actorId,reload]);
  const [loaded,setLoaded] = useState<{key: string; result: IndependentGoalMeasurement | null}>();
  useEffect(() => {
    const controller = new AbortController();
    reportingClient.independentGoalMeasurement(controller.signal)
      .then(result => { if (!controller.signal.aborted) setLoaded({key,result}); })
      .catch(() => { if (!controller.signal.aborted) setLoaded({key,result:null}); });
    return () => controller.abort();
  }, [key]);

  if (loaded?.key !== key || loaded.result?.status === 'disabled') return null;
  const result = loaded.result;
  return (
    <section aria-labelledby="independent-goal-measurement-heading" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <header>
        <h2 id="independent-goal-measurement-heading" className="text-lg font-black text-slate-900">تغطية قياس المشاركين في هدف التعلم المستقل</h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">معاينة تجريبية للمشاركين حاليًا في إصدار هدف محدد. يُحسب الطالب مقاسًا عند وجود إجابة مؤهلة في اختبار مستقل بدأ بعد انضمامه.</p>
      </header>
      {result?.status === 'available' ? (
        <>
          <p className="text-sm text-slate-700">
            {result.window.pathName} · الإصدار <bdi>{result.window.version}</bdi> · من{' '}
            <time dateTime={result.window.from}>{utcDate.format(new Date(result.window.from))}</time>{' '}
            حتى بداية <time dateTime={result.window.until}>{utcDate.format(new Date(result.window.until))}</time> بالتوقيت العالمي.
          </p>
          <dl className="grid gap-3 sm:grid-cols-3">
            {([
              ['المشاركون',result.counts.participants],
              ['لديهم قياس مؤهل',result.counts.measured],
              ['دون قياس مؤهل',result.counts.notMeasured],
            ] as const).map(([label,value]) => (
              <div key={label} className="rounded-xl bg-slate-50 px-4 py-3">
                <dt className="text-sm font-semibold text-slate-700">{label}</dt>
                <dd className="mt-1 text-2xl font-black text-indigo-900">{numbers.format(value)}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p role="status" className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
          {result?.status === 'withheld' ? 'الأعداد محجوبة للخصوصية أو لعدم توفر نطاق القياس.' : 'تعذر تحميل تغطية قياس المشاركين.'}
        </p>
      )}
    </section>
  );
}
