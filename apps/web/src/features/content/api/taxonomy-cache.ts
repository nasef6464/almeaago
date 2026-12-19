// Short-lived dedupe/cache for taxonomy bootstrap GETs.
//
// Taxonomy bootstrap endpoints are requested by most screens. Coalescing
// concurrent callers avoids a burst of identical requests, and a short TTL
// avoids refetching during navigation. Taxonomy admin mutations invalidate
// explicitly through the `almeaa:taxonomy-updated` window event so edits are
// visible immediately; in-flight responses started before invalidation are
// never written to the cache.

export const TAXONOMY_UPDATED_EVENT = 'almeaa:taxonomy-updated';
export const TAXONOMY_CACHE_TTL_MS = 45_000;

export interface DedupeGetContext {
  /** Shared signal for the coalesced request; aborted only when every waiter aborts. */
  signal: AbortSignal;
}

export interface DedupeGetOptions {
  signal?: AbortSignal;
  /** Overrides the cache default TTL for this lookup. */
  ttlMs?: number;
}

export interface DedupeCache {
  get<T>(
    key: string,
    load: (context: DedupeGetContext) => Promise<T>,
    options?: DedupeGetOptions,
  ): Promise<T>;
  /** Drop every cached value and orphan in-flight requests so their results are not cached. */
  invalidate(): void;
  dispose(): void;
}

export interface CreateDedupeCacheOptions {
  ttlMs?: number;
  now?: () => number;
  eventTarget?: EventTarget | null;
}

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

interface Flight {
  key: string;
  generation: number;
  controller: AbortController;
  waiters: number;
  cancelled: boolean;
  promise: Promise<unknown>;
}

function createAbortError(): Error {
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

export function createDedupeCache(options: CreateDedupeCacheOptions = {}): DedupeCache {
  const defaultTtlMs = options.ttlMs ?? TAXONOMY_CACHE_TTL_MS;
  const now = options.now ?? (() => Date.now());
  const entries = new Map<string, CacheEntry>();
  const flights = new Map<string, Flight>();
  let generation = 0;

  function invalidate(): void {
    generation += 1;
    entries.clear();
    flights.clear();
  }

  function removeFlight(flight: Flight): void {
    if (flights.get(flight.key) === flight) flights.delete(flight.key);
  }

  // A cache hit still honors the caller's signal: an abort that lands before
  // the caller's continuation rejects only that caller.
  function cachedResult<T>(value: T, signal: AbortSignal | undefined): Promise<T> {
    if (!signal) return Promise.resolve(value);
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const onAbort = () => {
        if (settled) return;
        settled = true;
        reject(createAbortError());
      };
      signal.addEventListener('abort', onAbort, { once: true });
      Promise.resolve().then(() => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      });
    });
  }

  function waitForFlight<T>(flight: Flight, signal: AbortSignal | undefined): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const detach = () => {
        if (signal) signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        if (settled) return;
        settled = true;
        detach();
        flight.waiters -= 1;
        if (flight.waiters <= 0) {
          flight.cancelled = true;
          removeFlight(flight);
          flight.controller.abort();
        }
        reject(createAbortError());
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      flight.promise.then(
        (value) => {
          if (settled) return;
          settled = true;
          detach();
          resolve(value as T);
        },
        (error: unknown) => {
          if (settled) return;
          settled = true;
          detach();
          reject(error);
        },
      );
    });
  }

  function get<T>(
    key: string,
    load: (context: DedupeGetContext) => Promise<T>,
    lookup: DedupeGetOptions = {},
  ): Promise<T> {
    const callerSignal = lookup.signal;
    if (callerSignal?.aborted) return Promise.reject(createAbortError());

    const cached = entries.get(key);
    if (cached) {
      if (cached.expiresAt > now()) return cachedResult(cached.value as T, callerSignal);
      entries.delete(key);
    }

    let flight = flights.get(key);
    if (!flight) {
      const controller = new AbortController();
      let settle!: (value: unknown) => void;
      let fail!: (error: unknown) => void;
      const promise = new Promise<unknown>((resolve, reject) => {
        settle = resolve;
        fail = reject;
      });
      const created: Flight = { key, generation, controller, waiters: 0, cancelled: false, promise };
      // A shared flight can reject after every waiter aborted; keep it handled.
      promise.catch(() => undefined);
      const finish = (value: unknown): void => {
        if (!created.cancelled && created.generation === generation) {
          entries.set(key, { value, expiresAt: now() + (lookup.ttlMs ?? defaultTtlMs) });
        }
        removeFlight(created);
        settle(value);
      };
      const abort = (error: unknown): void => {
        removeFlight(created);
        fail(error);
      };
      // Register before invoking the loader so a synchronous throw or a
      // re-entrant lookup cannot join a half-created flight.
      flights.set(key, created);
      flight = created;
      try {
        Promise.resolve(load({ signal: controller.signal })).then(finish, abort);
      } catch (error) {
        abort(error);
      }
    }

    flight.waiters += 1;
    return waitForFlight<T>(flight, callerSignal);
  }

  const onTaxonomyUpdated = (): void => invalidate();
  options.eventTarget?.addEventListener(TAXONOMY_UPDATED_EVENT, onTaxonomyUpdated);

  return {
    get,
    invalidate,
    dispose() {
      invalidate();
      options.eventTarget?.removeEventListener(TAXONOMY_UPDATED_EVENT, onTaxonomyUpdated);
    },
  };
}

// One cache for the whole app: taxonomy bootstrap data is shared by every
// screen and is refreshed by `almeaa:taxonomy-updated` after admin mutations.
const sharedCache = createDedupeCache({
  eventTarget: typeof window === 'undefined' ? null : window,
});

export function dedupeGet<T>(
  key: string,
  load: (context: DedupeGetContext) => Promise<T>,
  options?: DedupeGetOptions,
): Promise<T> {
  return sharedCache.get(key, load, options);
}

export function invalidateTaxonomyCache(): void {
  sharedCache.invalidate();
}

/**
 * Broadcast that taxonomy data changed so every cached taxonomy bootstrap is
 * invalidated. Only call after the server accepted a mutation.
 */
export function notifyTaxonomyUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new Event(TAXONOMY_UPDATED_EVENT));
  } catch {
    // A stale cache is recoverable; a committed mutation must not look failed
    // because an event listener or dispatch misbehaved.
  }
}

/**
 * Run a taxonomy admin mutation and publish the invalidation event only after
 * the server confirms success. Failed mutations dispatch nothing.
 */
export async function runTaxonomyMutation<T>(mutation: () => Promise<T>): Promise<T> {
  const result = await mutation();
  // Clear this tab's cache directly, then broadcast so other consumers refresh.
  invalidateTaxonomyCache();
  notifyTaxonomyUpdated();
  return result;
}
