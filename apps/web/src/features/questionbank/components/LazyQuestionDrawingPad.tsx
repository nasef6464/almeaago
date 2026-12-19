import { lazy, Suspense } from 'react';
import { RouteErrorBoundary } from '../../../shared/components/RouteErrorBoundary';
import type { QuestionDrawingPadProps } from './QuestionDrawingPad';

const QuestionDrawingPadLazy = lazy(() =>
  import('./QuestionDrawingPad').then((m) => ({
    default: m.QuestionDrawingPad,
  })),
);

export function LazyQuestionDrawingPad(props: QuestionDrawingPadProps) {
  return (
    <RouteErrorBoundary compact title="تعذر تحميل لوحة الرسم">
      <Suspense
        fallback={
          <div
            role="status"
            className="rounded-2xl border border-indigo-100 bg-indigo-50/40 px-4 py-8 text-center text-xs font-bold text-indigo-800"
          >
            جارٍ تحميل لوحة الرسم…
          </div>
        }
      >
        <QuestionDrawingPadLazy {...props} />
      </Suspense>
    </RouteErrorBoundary>
  );
}
