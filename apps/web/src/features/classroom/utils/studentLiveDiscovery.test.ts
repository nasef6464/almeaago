import assert from 'node:assert/strict';
import test from 'node:test';
import { showLiveDiscoveryOnRoute, startLiveDiscovery, type StudentLiveSession } from './studentLiveDiscovery.ts';

const live: StudentLiveSession = { id: 'abc', className: 'أ', schoolName: 'المدرسة', subjectName: 'رياضيات', teacherName: 'معلم', startedAt: '2026-12-28T16:00:00Z' };
function harness(initialVisible = true) {
  let visible = initialVisible;
  let listener: (() => void) | undefined;
  let key = 0;
  const timers = new Map<number, { callback: () => void; delay: number }>();
  const reads: Array<{ signal: AbortSignal; resolve: (rows: StudentLiveSession[]) => void; reject: (reason: Error) => void }> = [];
  const snapshots: StudentLiveSession[][] = [];
  const cleanup = startLiveDiscovery({
    read: signal => new Promise((resolve, reject) => reads.push({ signal, resolve, reject })),
    onSessions: sessions => snapshots.push(sessions),
    visible: () => visible,
    subscribeVisibility: fn => { listener = fn; return () => { listener = undefined; }; },
    schedule: (callback, delay) => { timers.set(++key, { callback, delay }); return key; },
    cancel: id => { timers.delete(id as number); },
    jitter: () => 0,
  });
  return {
    reads, snapshots, timers, cleanup,
    setVisible(next: boolean) { visible = next; listener?.(); },
    fire(delay: number) {
      const entry = [...timers.entries()].find(([, item]) => item.delay === delay);
      assert.ok(entry, `missing timer ${delay}, pending: ${JSON.stringify([...timers])}`);
      timers.delete(entry[0]); entry[1].callback();
    }
  };
}
async function settled() { await Promise.resolve(); await Promise.resolve(); }

test('scoped notifications refresh when visible and disappear when class ends', async () => {
  const h = harness();
  assert.equal(h.reads.length, 1);
  h.reads[0].resolve([live]); await settled();
  assert.deepEqual(h.snapshots.at(-1), [live]);
  h.fire(15000); assert.equal(h.reads.length, 2);
  h.reads[1].resolve([]); await settled();
  assert.deepEqual(h.snapshots.at(-1), []);
  h.fire(30000); assert.equal(h.reads.length, 3);
  h.cleanup();
});

test('hidden tabs stop polling and discard stale response; foreground refetches', async () => {
  const h = harness(false);
  assert.equal(h.reads.length, 0);
  h.setVisible(true); assert.equal(h.reads.length, 1);
  h.setVisible(false); assert.equal(h.reads[0].signal.aborted, true);
  assert.deepEqual(h.snapshots.at(-1), []);
  h.setVisible(true); assert.equal(h.reads.length, 2);
  h.reads[1].resolve([]); await settled();
  h.reads[0].resolve([live]); await settled();
  assert.deepEqual(h.snapshots.at(-1), []);
  h.cleanup(); assert.equal(h.timers.size, 0);
});

test('failed fetch clears prior live card and backs off; disposal never updates', async () => {
  const h = harness();
  h.reads[0].resolve([live]); await settled();
  h.fire(15000);
  h.reads[1].reject(new Error('offline')); await settled();
  assert.deepEqual(h.snapshots.at(-1), []);
  h.fire(60000);
  h.cleanup();
  assert.equal(h.reads[2].signal.aborted, true);
  h.reads[2].resolve([live]); await settled();
  assert.deepEqual(h.snapshots.at(-1), []);
});

test('discovery avoids distracting active assessment or classroom routes', () => {
  for (const route of ['/dashboard','/learning','/notifications','/reports']) assert.equal(showLiveDiscoveryOnRoute(route), true, route);
  for (const route of ['/classroom/abc','/classroom/join','/quiz','/quiz/abc','/assessments/abc/start','/assessment-attempts/abc','/barcode-test','/b/abc','/admin-dashboard']) assert.equal(showLiveDiscoveryOnRoute(route), false, route);
});
