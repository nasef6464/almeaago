import { useCallback, useEffect, useRef } from 'react';
import {
  COALESCE_WINDOW_MS,
  FALLBACK_POLL_MS,
  createRefreshCoalescerSlot,
  shouldFallbackRefresh,
  type RefreshCoalescer,
} from './liveRefreshPolicy';

/**
 * Owns the refresh cadence for a live classroom page: stream events refresh
 * immediately (coalesced under bursts), HTTP polling only runs as a fallback
 * while the socket is disconnected, plus a slow safety resync while it is
 * open. Pages report socket state through setSocketOpen and route stream
 * messages through requestRefresh.
 */
export function useClassroomLiveRefresh(
  refresh: () => Promise<void> | void,
  enabled: boolean
): { requestRefresh: () => void; setSocketOpen: (open: boolean) => void } {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const socketOpenRef = useRef(false);
  const lastRefreshAtRef = useRef(Date.now());
  const coalescerRef = useRef<RefreshCoalescer | null>(null);
  if (coalescerRef.current === null) {
    coalescerRef.current = createRefreshCoalescerSlot(
      () => {
        lastRefreshAtRef.current = Date.now();
        void refreshRef.current();
      },
      COALESCE_WINDOW_MS,
      (fn, ms) => {
        const id = window.setTimeout(fn, ms);
        return () => window.clearTimeout(id);
      }
    );
  }

  const requestRefresh = useCallback(() => {
    coalescerRef.current?.request();
  }, []);

  const setSocketOpen = useCallback(
    (open: boolean) => {
      socketOpenRef.current = open;
      // Resync once on (re)connect to cover anything missed while down.
      if (open) requestRefresh();
    },
    [requestRefresh]
  );

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => {
      if (
        shouldFallbackRefresh({
          socketOpen: socketOpenRef.current,
          hidden: document.hidden,
          lastRefreshAt: lastRefreshAtRef.current,
          now: Date.now(),
        })
      ) {
        requestRefresh();
      }
    }, FALLBACK_POLL_MS);
    const onVisible = () => {
      if (!document.hidden) requestRefresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, requestRefresh]);

  useEffect(
    () => () => {
      // Dispose only the inner coalescer; the slot stays and recreates it
      // on the next request, so StrictMode's cleanup->setup cycle (no
      // re-render) cannot leave refresh permanently silent.
      coalescerRef.current?.dispose();
    },
    []
  );

  return { requestRefresh, setSocketOpen };
}
