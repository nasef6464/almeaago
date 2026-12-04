import {useEffect, useState} from 'react';
import {reportingClient} from './api/reporting-client';
import type {SchoolMeasurementOverview} from './api/reporting-types';

const number = new Intl.NumberFormat('ar-SA');
const snapshotTime = new Intl.DateTimeFormat('ar-SA', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Riyadh',
});

export function SchoolMeasurementPanel({actorId, reload}: {actorId: string; reload: number}) {
  const key = `${actorId}:${reload}`;
  const [loaded, setLoaded] = useState<{key: string; result: SchoolMeasurementOverview | null}>();

  useEffect(() => {
    const controller = new AbortController();
    reportingClient.schoolMeasurement(controller.signal)
      .then(result => {
        if (!controller.signal.aborted) setLoaded({key, result});
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({key, result: null});
      });
    return () => controller.abort();
  }, [key]);

  if (loaded?.key !== key || loaded.result?.status === 'disabled') return null;
  const result = loaded.result;
  return (
    <section aria-labelledby="school-measurement-heading" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <header>
        <h2 id="school-measurement-heading" className="text-lg font-black text-slate-900">تغطية القياس المدرسي</h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">طلاب فريدون في تكليفات الاختبارات المدرسية المفتوحة على مستوى المنصة. يُحسب الطالب مقاسًا عند وجود نتيجة مدرسية مؤهلة واحدة على الأقل.</p>
      </header>
      {result?.status === 'available' ? (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            {([
              ['الطلاب المستهدفون', result.counts.targeted],
              ['لديهم قياس مؤهل', result.counts.measured],
              ['يحتاجون إلى قياس', result.counts.notMeasured],
            ] as const).map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-50 px-4 py-3">
                <dt className="text-sm font-semibold text-slate-700">{label}</dt>
                <dd className="mt-1 text-2xl font-black text-indigo-900">{number.format(value)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-slate-600">
            وقت الاحتساب <time dateTime={result.asOf}>{snapshotTime.format(new Date(result.asOf))}</time> بتوقيت الرياض.
          </p>
        </>
      ) : (
        <p role="status" className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
          {result?.status === 'withheld' ? 'حُجبت الأعداد لحماية خصوصية المجموعات الصغيرة.' : 'تعذر تحميل تغطية القياس المدرسي.'}
        </p>
      )}
    </section>
  );
}
