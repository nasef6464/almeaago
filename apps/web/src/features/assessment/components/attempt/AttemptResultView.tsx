import { lazy, Suspense } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Attempt, Result } from '../../api/attempt-client';
// The full results/review page is only needed after submission; keeping it
// out of the attempt chunk saves ~23KB gzip on the exam critical path.
const AssessmentResultsPage = lazy(() =>
  import('../../pages/AssessmentResultsPage').then((m) => ({ default: m.AssessmentResultsPage })),
);

interface AttemptResultViewProps {
  attempt: Attempt | null;
  result: Result;
  returnTo: string;
  returnLabel: string;
}

export function AttemptResultView({
  attempt,
  result,
  returnTo,
  returnLabel,
}: AttemptResultViewProps) {
  return (
    <main dir="rtl" className="mx-auto max-w-5xl p-5">
      <section className="mx-auto max-w-xl rounded-3xl border bg-white p-8 text-center shadow-sm print:hidden">
        <CheckCircle2 className="mx-auto text-emerald-600" size={48} />
        <h1 className="mt-3 text-2xl font-black">تم تسليم الاختبار</h1>
        {attempt?.showResultsReport !== false ? (
          <>
            <div className="mt-5 text-5xl font-black">{result.score.toFixed(1)}%</div>
            <p className="mt-3 font-bold">
              {result.correctAnswers} صحيحة · {result.wrongAnswers} خاطئة · {result.unanswered} بدون إجابة
            </p>
          </>
        ) : (
          <p className="mt-5 font-bold text-gray-600">تم تسجيل إكمال الاختبار.</p>
        )}
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          {returnTo ? (
            <Link to={returnTo} className="rounded-xl border px-4 py-2.5 font-black text-slate-700">
              {returnLabel}
            </Link>
          ) : null}
          <Link
            to={`/assessment-results/${encodeURIComponent(result.attemptId)}${returnTo ? `?${new URLSearchParams({ returnTo })}` : ''}`}
            className="rounded-xl bg-slate-950 px-4 py-2.5 font-black text-white"
          >
            عرض النتيجة والمراجعة
          </Link>
          <Link to="/assessment-results" className="rounded-xl border px-4 py-2.5 font-black text-slate-700">
            سجل النتائج
          </Link>
        </div>
      </section>
      {attempt?.showResultsReport !== false ? (
        <Suspense fallback={<p role="status" className="mt-6 text-center text-sm font-bold text-slate-500">جاري تحميل تقرير النتيجة...</p>}>
          <AssessmentResultsPage embedded resultAttemptId={result.attemptId} hideReturnLink />
        </Suspense>
      ) : null}
    </main>
  );
}
