import { ArrowRight, ChevronLeft, ChevronRight, Eye, History, Target } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ResultListItem } from '../../api/attempt-client';
import { relativeArabicDate } from '../../relativeDate';

function ResultSummary({ item }: { item: ResultListItem }) {
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition-colors hover:border-indigo-200 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-black text-indigo-700">
            محاولة {item.attemptNumber}
          </span>
          <span className="text-[11px] font-bold text-gray-500">
            {relativeArabicDate(item.finalizedAt)}
          </span>
        </div>
        <h2 className="mt-1.5 text-base font-black leading-snug text-gray-900">{item.title}</h2>
        {item.showResultsReport ? (
          <p className="mt-1 text-[11px] font-bold text-gray-500">
            {item.correctAnswers} صحيحة من {item.totalQuestions} · {item.wrongAnswers} خاطئة · {item.unanswered} بدون إجابة
          </p>
        ) : (
          <p className="mt-1 text-[11px] font-bold text-gray-500">تم الإكمال</p>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 sm:shrink-0 sm:justify-end">
        {item.showResultsReport ? (
          <div className="text-center">
            <div className={`text-2xl font-black ${item.assessmentKind === 'mock' ? 'text-indigo-700' : item.passed ? 'text-emerald-600' : 'text-rose-600'}`}>
              {item.score.toFixed(1)}%
            </div>
            <div className="text-[10px] font-bold text-gray-500">
              {item.assessmentKind === 'mock' ? 'نقاط المحاكي' : item.passed ? 'ناجح' : 'يحتاج تدريب'}
            </div>
          </div>
        ) : null}
        <Link
          to={`/assessment-results/${item.attemptId}`}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-black text-white transition hover:bg-indigo-700"
        >
          <Eye size={15} />
          عرض النتيجة
        </Link>
      </div>
    </article>
  );
}

interface AssessmentHistoryViewProps {
  embedded?: boolean;
  history: ResultListItem[];
  page: number;
  hasMore: boolean;
  onPrevPage: () => void;
  onNextPage: () => void;
}

export function AssessmentHistoryView({
  embedded,
  history,
  page,
  hasMore,
  onPrevPage,
  onNextPage,
}: AssessmentHistoryViewProps) {
  const ContainerTag = embedded ? 'div' : 'main';
  const passedOnPage = history.filter((item) => item.showResultsReport && item.assessmentKind !== "mock" && item.passed).length;
  const visibleScores = history.filter((item) => item.showResultsReport).map((item) => item.score);
  const bestOnPage = visibleScores.length ? Math.max(...visibleScores) : null;

  return (
    <ContainerTag
      dir="rtl"
      className={`mx-auto max-w-4xl space-y-5 ${embedded ? 'p-0 w-full' : 'px-3 pb-20 pt-5 sm:px-6'}`}
    >
      <header className="rounded-3xl border border-indigo-100 dark:border-indigo-900/60 bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/40 dark:from-indigo-950/60 dark:via-slate-900 dark:to-slate-900 p-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            {!embedded ? (
              <Link
                to="/dashboard"
                className="flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 shadow-sm"
                aria-label="العودة للوحة الطالب"
              >
                <ArrowRight size={20} />
              </Link>
            ) : null}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-black text-gray-900 dark:text-white sm:text-2xl">اختباراتي</h1>
                <span className="rounded-full bg-indigo-100 dark:bg-indigo-950/60 px-2.5 py-0.5 text-xs font-black text-indigo-700 dark:text-indigo-300">
                  سجل الإنجاز
                </span>
              </div>
              <p className="mt-1 text-xs font-bold text-gray-500 dark:text-slate-400 sm:text-sm">
                محاولاتك ونتائجك المحفوظة من الخادم، مرتبة من الأحدث.
              </p>
            </div>
          </div>
          <Link
            to={embedded ? '/dashboard?tab=platform-assessments' : '/assessments'}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 text-sm font-black text-amber-800 dark:text-amber-300"
          >
            <Target size={16} />
            {embedded ? 'اختبارات متاحة للتدرب — اختياري' : 'مركز الاختبارات'}
          </Link>
        </div>
      </header>

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-gray-100 bg-white p-4 text-center shadow-sm">
          <div className="text-2xl font-black text-indigo-700">{history.length}</div>
          <div className="text-[11px] font-bold text-gray-500">محاولات الصفحة</div>
        </div>
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4 text-center shadow-sm">
          <div className="text-2xl font-black text-emerald-700">{passedOnPage}</div>
          <div className="text-[11px] font-bold text-emerald-700">ناجحة (غير المحاكية)</div>
        </div>
        <div className="rounded-2xl border border-purple-100 bg-purple-50/60 p-4 text-center shadow-sm">
          <div className="text-2xl font-black text-purple-700">
            {bestOnPage == null ? '—' : `${bestOnPage.toFixed(1)}%`}
          </div>
          <div className="text-[11px] font-bold text-purple-700">أفضل درجة بالصفحة</div>
        </div>
      </div>

      {history.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center">
          <History className="mx-auto text-indigo-400" size={28} />
          <h2 className="mt-3 font-black text-gray-900">لا توجد محاولات بعد</h2>
          <p className="mt-1 text-sm font-bold text-gray-500">
            ابدأ اختبارًا واحدًا، وبعد التسليم ستظهر النتيجة هنا.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((item) => (
            <ResultSummary key={item.attemptId} item={item} />
          ))}
        </div>
      )}

      <div className="flex items-center justify-between">
        <button
          type="button"
          disabled={page <= 1}
          onClick={onPrevPage}
          className="inline-flex items-center gap-1 rounded-xl border bg-white px-3 py-2 text-sm font-black disabled:opacity-40"
        >
          <ChevronRight size={16} />
          السابق
        </button>
        <span className="text-xs font-black text-gray-500">صفحة {page}</span>
        <button
          type="button"
          disabled={!hasMore}
          onClick={onNextPage}
          className="inline-flex items-center gap-1 rounded-xl border bg-white px-3 py-2 text-sm font-black disabled:opacity-40"
        >
          التالي
          <ChevronLeft size={16} />
        </button>
      </div>
    </ContainerTag>
  );
}
