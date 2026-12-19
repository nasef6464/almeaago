import assert from 'node:assert/strict';
import test from 'node:test';

import {
  TAXONOMY_CACHE_TTL_MS,
  TAXONOMY_UPDATED_EVENT,
  createDedupeCache,
  type DedupeGetContext,
} from './taxonomy-cache.ts';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

test('taxonomy cache TTL stays inside the 30-60 second budget', () => {
  assert.ok(TAXONOMY_CACHE_TTL_MS >= 30_000);
  assert.ok(TAXONOMY_CACHE_TTL_MS <= 60_000);
  assert.equal(TAXONOMY_UPDATED_EVENT, 'almeaa:taxonomy-updated');
});

test('coalesces concurrent identical GETs and serves the cached value for the TTL window', async () => {
  let clock = 1_000;
  let loads = 0;
  const gate = deferred<string>();
  const cache = createDedupeCache({ ttlMs: 30_000, now: () => clock });
  const load = () => {
    loads += 1;
    return gate.promise;
  };

  const first = cache.get('taxonomy:core', load);
  const second = cache.get('taxonomy:core', load);
  assert.equal(loads, 1);

  gate.resolve('v1');
  assert.deepEqual(await Promise.all([first, second]), ['v1', 'v1']);
  assert.equal(loads, 1);

  assert.equal(await cache.get('taxonomy:core', load), 'v1');
  clock += 29_999;
  assert.equal(await cache.get('taxonomy:core', load), 'v1');
  assert.equal(loads, 1);

  clock += 2;
  const third = cache.get('taxonomy:core', () => {
    loads += 1;
    return Promise.resolve('v2');
  });
  assert.equal(await third, 'v2');
  assert.equal(loads, 2);
});

test('keeps different keys independent', async () => {
  const cache = createDedupeCache({ ttlMs: 45_000 });
  const loads: string[] = [];
  const load = (value: string) => () => {
    loads.push(value);
    return Promise.resolve(value);
  };

  assert.equal(await cache.get('taxonomy:core', load('core')), 'core');
  assert.equal(await cache.get('taxonomy:full', load('full')), 'full');
  assert.deepEqual(loads, ['core', 'full']);
});

test('does not cache failures and lets waiters retry', async () => {
  let attempts = 0;
  const cache = createDedupeCache({ ttlMs: 45_000 });
  const failing = deferred<string>();
  const load = () => {
    attempts += 1;
    return failing.promise;
  };

  const first = cache.get('taxonomy:core', load);
  const second = cache.get('taxonomy:core', load);
  failing.reject(new Error('boom'));
  await assert.rejects(first, /boom/);
  await assert.rejects(second, /boom/);
  assert.equal(attempts, 1);

  assert.equal(await cache.get('taxonomy:core', () => {
    attempts += 1;
    return Promise.resolve('recovered');
  }), 'recovered');
  assert.equal(attempts, 2);
});

test('invalidates on the taxonomy-updated window event and ignores unrelated events', async () => {
  const target = new EventTarget();
  const cache = createDedupeCache({ ttlMs: 45_000, eventTarget: target });
  let loads = 0;
  const load = () => Promise.resolve(`v${++loads}`);

  assert.equal(await cache.get('taxonomy:core', load), 'v1');
  assert.equal(await cache.get('taxonomy:core', load), 'v1');

  target.dispatchEvent(new Event('almeaa:other'));
  assert.equal(await cache.get('taxonomy:core', load), 'v1');

  target.dispatchEvent(new Event(TAXONOMY_UPDATED_EVENT));
  assert.equal(await cache.get('taxonomy:core', load), 'v2');

  cache.dispose();
  target.dispatchEvent(new Event(TAXONOMY_UPDATED_EVENT));
  assert.equal(await cache.get('taxonomy:core', load), 'v3');
  target.dispatchEvent(new Event(TAXONOMY_UPDATED_EVENT));
  assert.equal(await cache.get('taxonomy:core', load), 'v3');
});

test('drops an in-flight result that resolves after invalidation', async () => {
  const cache = createDedupeCache({ ttlMs: 45_000 });
  const gates: Array<ReturnType<typeof deferred<string>>> = [];
  let loads = 0;
  const load = () => {
    loads += 1;
    const gate = deferred<string>();
    gates.push(gate);
    return gate.promise;
  };

  const staleCaller = cache.get('taxonomy:core', load);
  assert.equal(loads, 1);
  cache.invalidate();

  const freshCaller = cache.get('taxonomy:core', load);
  assert.equal(loads, 2);
  gates[1].resolve('fresh');
  assert.equal(await freshCaller, 'fresh');

  gates[0].resolve('stale');
  assert.equal(await staleCaller, 'stale');
  // The stale resolution must not overwrite the fresh value or become cacheable.
  assert.equal(await cache.get('taxonomy:core', load), 'fresh');
  assert.equal(loads, 2);
});

test('a lookup after invalidation starts a new flight instead of joining the stale one', async () => {
  const cache = createDedupeCache({ ttlMs: 45_000 });
  const gates: Array<ReturnType<typeof deferred<string>>> = [];
  let loads = 0;
  const load = () => {
    loads += 1;
    const gate = deferred<string>();
    gates.push(gate);
    return gate.promise;
  };

  const staleCaller = cache.get('taxonomy:full', load);
  cache.invalidate();
  const freshCaller = cache.get('taxonomy:full', load);
  assert.equal(loads, 2);

  gates[0].resolve('stale');
  assert.equal(await staleCaller, 'stale');
  const joined = cache.get('taxonomy:full', load);
  assert.equal(loads, 2);

  gates[1].resolve('fresh');
  assert.deepEqual(await Promise.all([freshCaller, joined]), ['fresh', 'fresh']);
  assert.equal(await cache.get('taxonomy:full', load), 'fresh');
  assert.equal(loads, 2);
});

test('per-caller abort only rejects that caller and keeps the shared flight alive', async () => {
  const gate = deferred<string>();
  let sharedSignal: AbortSignal | undefined;
  const cache = createDedupeCache({ ttlMs: 45_000 });
  const load = (context: DedupeGetContext) => {
    sharedSignal = context.signal;
    return gate.promise;
  };

  const controller = new AbortController();
  const aborted = cache.get('taxonomy:core', load, { signal: controller.signal });
  const kept = cache.get('taxonomy:core', load);
  controller.abort();
  await assert.rejects(aborted, isAbortError);
  assert.equal(sharedSignal?.aborted, false);

  gate.resolve('value');
  assert.equal(await kept, 'value');
  assert.equal(await cache.get('taxonomy:core', load), 'value');
});

test('last waiter abort cancels the shared request and never poisons the cache', async () => {
  const cache = createDedupeCache({ ttlMs: 45_000 });
  const gates: Array<ReturnType<typeof deferred<string>>> = [];
  let sharedSignal: AbortSignal | undefined;
  let loads = 0;
  const load = (context: DedupeGetContext) => {
    loads += 1;
    sharedSignal = context.signal;
    const gate = deferred<string>();
    gates.push(gate);
    return gate.promise;
  };

  const controller = new AbortController();
  const pending = cache.get('taxonomy:full', load, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, isAbortError);
  assert.equal(sharedSignal?.aborted, true);

  // Even a loader that ignores its signal must not cache the cancelled result.
  gates[0].resolve('cancelled');
  await gates[0].promise;
  await Promise.resolve();
  await Promise.resolve();

  const retry = cache.get('taxonomy:full', load);
  assert.equal(loads, 2);
  gates[1].resolve('fresh');
  assert.equal(await retry, 'fresh');
  assert.equal(await cache.get('taxonomy:full', load), 'fresh');
  assert.equal(loads, 2);
});

test('a cache hit still honors an abort that lands before the caller resumes', async () => {
  const cache = createDedupeCache({ ttlMs: 45_000 });
  let loads = 0;
  const load = () => {
    loads += 1;
    return Promise.resolve('cached');
  };
  assert.equal(await cache.get('taxonomy:core', load), 'cached');

  const controller = new AbortController();
  const pending = cache.get('taxonomy:core', load, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, isAbortError);

  assert.equal(await cache.get('taxonomy:core', load), 'cached');
  assert.equal(loads, 1);
});

test('an already aborted signal rejects without starting a loader or reading the cache', async () => {
  const cache = createDedupeCache({ ttlMs: 45_000 });
  let loads = 0;
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    cache.get('taxonomy:core', () => {
      loads += 1;
      return Promise.resolve('value');
    }, { signal: controller.signal }),
    isAbortError,
  );
  assert.equal(loads, 0);

  assert.equal(await cache.get('taxonomy:core', () => {
    loads += 1;
    return Promise.resolve('value');
  }), 'value');
  await assert.rejects(cache.get('taxonomy:core', () => Promise.resolve('value'), { signal: controller.signal }), isAbortError);
  assert.equal(loads, 1);
});
