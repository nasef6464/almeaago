// Live-classroom refresh policy: the WebSocket stream is the primary channel
// (every classroom mutation emits a stream event server-side), so periodic
// HTTP polling is only a fallback for a disconnected socket plus a slow
// safety resync. Polling at full rate over a healthy socket re-fetched
// 4-6 resources per client every 5 seconds for no new information.

/** Fallback poll cadence while the socket is down (unchanged legacy rate). */
export const FALLBACK_POLL_MS = 5_000;

/** Safety resync cadence while the socket is open. */
export const SAFETY_RESYNC_MS = 60_000;

/** Window that collapses a burst of stream events into one trailing refresh. */
export const COALESCE_WINDOW_MS = 1_000;

export interface FallbackRefreshInput {
  socketOpen: boolean;
  hidden: boolean;
  lastRefreshAt: number;
  now: number;
}

export function shouldFallbackRefresh({
  socketOpen,
  hidden,
  lastRefreshAt,
  now,
}: FallbackRefreshInput): boolean {
  if (hidden) return false;
  if (!socketOpen) return true;
  return now - lastRefreshAt >= SAFETY_RESYNC_MS;
}

export type RefreshScheduler = (fn: () => void, ms: number) => () => void;

export interface RefreshCoalescer {
  request: () => void;
  dispose: () => void;
}

/**
 * Leading + trailing throttle: the first request refreshes immediately (a
 * pushed batch stays instant), requests inside the window collapse into a
 * single trailing refresh (30 simultaneous answers no longer fan out into
 * 30 full refreshes on the teacher page).
 */
export function createRefreshCoalescer(
  refresh: () => void,
  windowMs: number,
  schedule: RefreshScheduler
): RefreshCoalescer {
  let cancelTimer: (() => void) | null = null;
  let pending = false;
  let disposed = false;

  const startWindow = () => {
    cancelTimer = schedule(() => {
      cancelTimer = null;
      if (disposed || !pending) return;
      pending = false;
      refresh();
      startWindow();
    }, windowMs);
  };

  return {
    request() {
      if (disposed) return;
      if (cancelTimer === null) {
        refresh();
        startWindow();
      } else {
        pending = true;
      }
    },
    dispose() {
      disposed = true;
      pending = false;
      cancelTimer?.();
      cancelTimer = null;
    },
  };
}

/**
 * Lifecycle-safe holder for a coalescer. React StrictMode (dev) runs
 * effect setup -> cleanup -> setup without re-rendering, so a coalescer
 * created during render and disposed in cleanup would stay dead and every
 * later refresh request would silently no-op. The slot recreates the
 * coalescer lazily on the first request after dispose.
 */
export function createRefreshCoalescerSlot(
  refresh: () => void,
  windowMs: number,
  schedule: RefreshScheduler
): RefreshCoalescer {
  let inner: RefreshCoalescer | null = null;
  return {
    request() {
      if (inner === null) inner = createRefreshCoalescer(refresh, windowMs, schedule);
      inner.request();
    },
    dispose() {
      inner?.dispose();
      inner = null;
    },
  };
}
