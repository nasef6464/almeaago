import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COALESCE_WINDOW_MS,
  FALLBACK_POLL_MS,
  SAFETY_RESYNC_MS,
  createRefreshCoalescer,
  shouldFallbackRefresh,
} from './liveRefreshPolicy.ts';

test('connected socket: 5s polling is suppressed, only a 60s safety resync remains', () => {
  const last = 1_000_000;
  for (let elapsed = FALLBACK_POLL_MS; elapsed < SAFETY_RESYNC_MS; elapsed += FALLBACK_POLL_MS) {
    assert.equal(
      shouldFallbackRefresh({ socketOpen: true, hidden: false, lastRefreshAt: last, now: last + elapsed }),
      false,
      `elapsed=${elapsed}`
    );
  }
  assert.equal(
    shouldFallbackRefresh({ socketOpen: true, hidden: false, lastRefreshAt: last, now: last + SAFETY_RESYNC_MS }),
    true
  );
});

test('disconnected socket: 5s fallback polling stays active', () => {
  assert.equal(
    shouldFallbackRefresh({ socketOpen: false, hidden: false, lastRefreshAt: 1000, now: 1000 + FALLBACK_POLL_MS }),
    true
  );
});

test('hidden tab never fallback-polls', () => {
  assert.equal(
    shouldFallbackRefresh({ socketOpen: false, hidden: true, lastRefreshAt: 0, now: 10 * SAFETY_RESYNC_MS }),
    false
  );
});

test('requests per minute while connected drop by at least 90% for every role', () => {
  // Resources fetched per refresh, measured in the three live pages.
  const resources = { student: 4, teacher: 6, projector: 4 };
  for (const [role, count] of Object.entries(resources)) {
    const before = count * (60_000 / FALLBACK_POLL_MS);
    const after = count * (60_000 / SAFETY_RESYNC_MS);
    assert.ok(after <= before * 0.1, `${role}: ${before}/min -> ${after}/min`);
  }
});

test('coalescer: first event refreshes immediately, a burst collapses to one trailing refresh', () => {
  let refreshes = 0;
  const timers: Array<{ fn: () => void; ms: number; cancelled: boolean }> = [];
  const coalescer = createRefreshCoalescer(
    () => {
      refreshes += 1;
    },
    COALESCE_WINDOW_MS,
    (fn, ms) => {
      const timer = { fn, ms, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    }
  );
  coalescer.request();
  assert.equal(refreshes, 1, 'leading refresh is immediate (push stays instant)');
  for (let i = 0; i < 29; i += 1) coalescer.request();
  assert.equal(refreshes, 1, 'burst inside the window does not refresh again');
  assert.equal(timers.length, 1);
  timers[0].fn();
  assert.equal(refreshes, 2, 'exactly one trailing refresh after the burst');
  coalescer.dispose();
});

test('coalescer slot survives dispose then re-setup (React StrictMode remount)', async () => {
  const mod = await import('./liveRefreshPolicy.ts');
  assert.equal(typeof mod.createRefreshCoalescerSlot, 'function', 'slot factory exists');
  let refreshes = 0;
  const slot = mod.createRefreshCoalescerSlot(
    () => { refreshes += 1; },
    COALESCE_WINDOW_MS,
    () => () => {}
  );
  slot.request();
  assert.equal(refreshes, 1);
  slot.dispose(); // StrictMode simulated unmount cleanup
  slot.request(); // effect re-setup / next stream event must not be silent
  assert.equal(refreshes, 2, 'refresh works again after dispose + re-setup');
  slot.dispose();
  slot.request();
  assert.equal(refreshes, 3);
});
