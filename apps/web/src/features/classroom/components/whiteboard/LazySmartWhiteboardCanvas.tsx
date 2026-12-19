import { lazy, Suspense } from 'react';
import { RouteErrorBoundary } from '../../../../shared/components/RouteErrorBoundary';
import type { WhiteboardElement, WhiteboardTheme } from '../../api/classroom-types';

const SmartWhiteboardCanvasLazy = lazy(() =>
  import('./SmartWhiteboardCanvas').then((m) => ({
    default: m.SmartWhiteboardCanvas,
  })),
);

export interface LazySmartWhiteboardCanvasProps {
  sessionId?: string;
  isReadOnly?: boolean;
  onSyncState?: (elements: WhiteboardElement[], theme: WhiteboardTheme) => void;
  initialElements?: WhiteboardElement[];
  initialTheme?: WhiteboardTheme;
  fallbackVariant?: 'dark' | 'light';
}

export function LazySmartWhiteboardCanvas({
  fallbackVariant = 'light',
  ...canvasProps
}: LazySmartWhiteboardCanvasProps) {
  const fallbackClass =
    fallbackVariant === 'dark'
      ? 'rounded-2xl border border-white/10 bg-white/5 px-4 py-10 text-center text-sm font-bold text-slate-200'
      : 'rounded-2xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm font-bold text-slate-600';

  return (
    <RouteErrorBoundary
      compact
      title="تعذر تحميل السبورة الذكية"
      resetKeys={[canvasProps.sessionId]}
    >
      <Suspense
        fallback={
          <div role="status" className={fallbackClass}>
            جارٍ تحميل السبورة الذكية…
          </div>
        }
      >
        <SmartWhiteboardCanvasLazy {...canvasProps} />
      </Suspense>
    </RouteErrorBoundary>
  );
}
