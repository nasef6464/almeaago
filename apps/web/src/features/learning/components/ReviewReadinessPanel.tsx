import type { MasteryReadiness } from '../api/learning-client';

const readinessStatusLabel: Record<MasteryReadiness['status'], string> = {
  needs_measurement: 'نحتاج قياسًا إضافيًا',
  building: 'نبني الجاهزية',
  ready_for_recheck: 'جاهز لإعادة القياس',
  ready_to_advance: 'جاهز للانتقال',
};

// A missing or corrupt evaluatedAt must never render "Invalid Date" or be
// replaced with today's date; say the evaluation time is unavailable.
function evaluatedAtLabel(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return 'وقت التقييم غير متاح';
  const evaluatedAt = new Date(value);
  if (Number.isNaN(evaluatedAt.getTime())) return 'وقت التقييم غير متاح';
  return `قُيّم في ${evaluatedAt.toLocaleString('ar-EG')}`;
}

// Coverage denominator is every active skill in scope, measured or not.
export function ReviewReadinessPanel({ readiness }: { readiness: MasteryReadiness }) {
  return (
    <section
      className="order-9 rounded-3xl border border-sky-100 bg-sky-50 p-4 sm:p-5"
      data-testid="mastery-readiness"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-black text-sky-700">جاهزية التعلم</p>
            <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-black text-sky-800 shadow-sm">
              {readinessStatusLabel[readiness.status]}
            </span>
          </div>
          <h2 className="mt-2 text-lg font-black leading-7 text-sky-950">
            {readiness.explanation}
          </h2>
          <p className="mt-2 text-xs font-bold text-sky-700">
            مهارات مقاسة بأدلة حديثة كافية {readiness.reliableSkills} من {readiness.totalSkills} مهارة في النطاق · إجمالي الأدلة {readiness.totalEvidence}
          </p>
        </div>
        <div className="min-w-24 rounded-2xl bg-white px-4 py-3 text-center shadow-sm">
          <div className="text-3xl font-black text-sky-900">{readiness.score.toFixed(0)}</div>
          <div className="text-[10px] font-black text-sky-500">مؤشر الجاهزية</div>
        </div>
      </div>

      <div className="mt-4 h-2 overflow-hidden rounded-full bg-sky-100">
        <div
          className="h-full rounded-full bg-sky-600"
          style={{ width: `${Math.max(0, Math.min(100, readiness.score))}%` }}
        />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-white p-3 text-center shadow-sm">
          <div className="text-lg font-black text-sky-950">{Math.round(readiness.coverage * 100)}%</div>
          <div className="text-[10px] font-black text-sky-600">تغطية كل مهارات النطاق</div>
        </div>
        <div className="rounded-2xl bg-white p-3 text-center shadow-sm">
          <div className="text-lg font-black text-sky-950">{Math.round(readiness.evidenceConfidence * 100)}%</div>
          <div className="text-[10px] font-black text-sky-600">ثقة الأدلة</div>
        </div>
        <div className="rounded-2xl bg-white p-3 text-center shadow-sm">
          <div className="text-lg font-black text-sky-950">{Math.round(readiness.recency * 100)}%</div>
          <div className="text-[10px] font-black text-sky-600">حداثة الأدلة</div>
        </div>
      </div>

      <p className="mt-3 text-[11px] font-bold leading-6 text-sky-700">
        التغطية محسوبة على كل مهارات النطاق بما فيها غير المقاسة بعد، وهو ليس توقعًا لدرجة اختبار خارجي. سياسة القياس {readiness.policyVersion?.trim() ? readiness.policyVersion : 'غير متاحة'} · {evaluatedAtLabel(readiness.evaluatedAt)}.
      </p>
    </section>
  );
}
