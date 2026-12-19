import { forwardRef, lazy, Suspense } from 'react';
import { RouteErrorBoundary } from '../../../shared/components/RouteErrorBoundary';
import type {
  SharedVideoPlayerHandle,
  SharedVideoPlayerProps,
} from './SharedVideoPlayer';

export type { SharedVideoPlayerHandle, SharedVideoPlayerProps };

const SharedVideoPlayerLazy = lazy(() =>
  import('./SharedVideoPlayer').then((m) => ({
    default: m.SharedVideoPlayer,
  })),
);

export const LazySharedVideoPlayer = forwardRef<
  SharedVideoPlayerHandle,
  SharedVideoPlayerProps
>(function LazySharedVideoPlayer(props, ref) {
  return (
    <RouteErrorBoundary
      compact
      title="تعذر تحميل مشغّل الفيديو"
      resetKeys={[props.url]}
    >
      <Suspense
        fallback={
          <div
            role="status"
            className="grid h-full min-h-40 w-full place-items-center bg-slate-900 px-4 py-6 text-center text-xs font-bold text-white"
          >
            جارٍ تجهيز مشغّل الفيديو…
          </div>
        }
      >
        <SharedVideoPlayerLazy ref={ref} {...props} />
      </Suspense>
    </RouteErrorBoundary>
  );
});
