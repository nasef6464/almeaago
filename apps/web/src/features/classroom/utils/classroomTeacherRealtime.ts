/**
 * Pure realtime helpers for the classroom teacher session.
 *
 * The Go realtime StreamEvent struct is marshalled without JSON tags, so its
 * wire envelope is PascalCase: { Type, SessionID, At, Data }. Lowercase
 * { type, data } envelopes are accepted too. Every other field is ignored.
 *
 * This module intentionally has no runtime imports so node:test can strip types
 * and import it directly (extensionless app imports do not resolve there).
 */

export type ClassroomRefreshPath =
  | 'aggregate'
  | 'presentation'
  | 'whiteboard'
  | 'poll'
  | 'hands'
  | 'attendance'
  | 'competition';

export interface StreamEventEnvelope {
  type: string;
  data: unknown;
}

/**
 * Event type -> refresh paths. Each type owns exactly the paths it can change:
 * presence/snapshot and unknown events schedule nothing, and no event falls back
 * to a full six-request refresh.
 */
export const STREAM_EVENT_PATHS: Readonly<Record<string, readonly ClassroomRefreshPath[]>> = {
  // Response counts live in the aggregate; presentation carries the active
  // question and its embedded aggregate, so only those two paths refresh.
  'response.updated': ['aggregate', 'presentation'],
  'whiteboard.updated': ['whiteboard'],
  'poll.opened': ['poll'],
  'poll.updated': ['poll'],
  'poll.closed': ['poll'],
  'hand.raised': ['hands'],
  'hand.lowered': ['hands'],
  'participant.joined': ['attendance'],
  'attendance.updated': ['attendance'],
  'competition.updated': ['competition'],
  // Session lifecycle, question and batch events are all described by the
  // presentation payload (status, active batch/ordinal, questions, challenge).
  // Publishing/ending a batch or ending a session also changes which batch is
  // active, so the competition state that reads the active batch is refreshed
  // in the same cycle (two requests, never the old six-request full refresh).
  'session.started': ['presentation'],
  'session.ended': ['presentation', 'competition'],
  'question.published': ['presentation', 'competition'],
  'question.revealed': ['presentation'],
  'batch.appended': ['presentation'],
  'batch.ended': ['presentation', 'competition'],
  // Snapshot is delivered once on connect and the initial full refresh already
  // replaces it; presence counts are not rendered by the teacher session.
  snapshot: [],
  'presence.count': [],
};

export function refreshPathsForEvent(type: string): readonly ClassroomRefreshPath[] {
  return STREAM_EVENT_PATHS[type] ?? [];
}

/** Parse either the real PascalCase Go envelope or a lowercase { type, data } envelope. */
export function parseStreamEvent(raw: unknown): StreamEventEnvelope | null {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    if (raw.trim() === '') return null;
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const type = record.Type ?? record.type;
  if (typeof type !== 'string' || type.trim() === '') return null;
  return { type: type.trim(), data: record.Data ?? record.data ?? null };
}

/**
 * Full safety refresh (mount, reconnect resync, 5s fallback). It keeps the
 * pre-existing six requests: presentation already embeds the aggregate, so the
 * aggregate endpoint is only used for response.updated.
 */
export const FULL_REFRESH_PATHS: readonly ClassroomRefreshPath[] = [
  'presentation',
  'whiteboard',
  'poll',
  'hands',
  'attendance',
  'competition',
];

export const REFRESH_DEBOUNCE_MS = 280;

export const RECONNECT_BASE_MS = 1000;
export const RECONNECT_CAP_MS = 15000;
export const RECONNECT_JITTER_RATIO = 0.25;
const RECONNECT_MAX_ATTEMPT = 30;

/**
 * Exponential reconnect delay with a hard cap and downward jitter:
 * capped = min(cap, base * 2^attempt); delay is between 75% and 100% of capped.
 * Jitter never pushes a delay above the cap.
 */
export function reconnectDelay(attempt: number, random: () => number = Math.random): number {
  const safeAttempt = Number.isFinite(attempt) ? Math.min(RECONNECT_MAX_ATTEMPT, Math.max(0, Math.floor(attempt))) : 0;
  const capped = Math.min(RECONNECT_CAP_MS, RECONNECT_BASE_MS * 2 ** safeAttempt);
  const sample = Math.min(1, Math.max(0, random()));
  return Math.round(capped * (1 - RECONNECT_JITTER_RATIO + RECONNECT_JITTER_RATIO * sample));
}

/** Tracks consecutive reconnect failures; reset() is called on a successful open. */
export class ReconnectBackoff {
  private attempt = 0;
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  get attempts(): number {
    return this.attempt;
  }

  next(): number {
    const delay = reconnectDelay(this.attempt, this.random);
    this.attempt = Math.min(this.attempt + 1, RECONNECT_MAX_ATTEMPT);
    return delay;
  }

  reset(): void {
    this.attempt = 0;
  }
}

export interface RefreshSchedulerTimers {
  setTimeout(handler: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface RefreshSchedulerOptions {
  run: (path: ClassroomRefreshPath, signal: AbortSignal) => Promise<void> | void;
  timers: RefreshSchedulerTimers;
  debounceMs?: number;
  onError?: (error: unknown, path: ClassroomRefreshPath) => void;
}

/**
 * Per-path debounce + single-flight scheduler for realtime refreshes.
 *
 * - Events are coalesced into one 280ms window per path (40 response.updated
 *   messages produce one aggregate + one presentation request).
 * - A path never runs twice concurrently. Events that arrive while it runs set
 *   at most one trailing run, which is debounced again after the current run.
 * - dispose() clears every timer and aborts the in-flight fetch signal.
 */
export class ClassroomRefreshScheduler {
  private readonly run: RefreshSchedulerOptions['run'];
  private readonly timers: RefreshSchedulerTimers;
  private readonly debounceMs: number;
  private readonly onError?: RefreshSchedulerOptions['onError'];
  private readonly controller = new AbortController();
  private readonly inFlight = new Set<ClassroomRefreshPath>();
  private readonly trailing = new Set<ClassroomRefreshPath>();
  private readonly handles = new Map<ClassroomRefreshPath, unknown>();
  private disposed = false;

  constructor(options: RefreshSchedulerOptions) {
    this.run = options.run;
    this.timers = options.timers;
    this.debounceMs = options.debounceMs ?? REFRESH_DEBOUNCE_MS;
    this.onError = options.onError;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  /** Parse one WebSocket payload and schedule only the paths its event type owns. */
  ingest(raw: unknown): readonly ClassroomRefreshPath[] {
    const event = parseStreamEvent(raw);
    if (!event) return [];
    const paths = refreshPathsForEvent(event.type);
    if (paths.length > 0) this.schedule(paths);
    return paths;
  }

  /** Queue paths in the coalescing window; an already-running path gets at most one trailing run. */
  schedule(paths: readonly ClassroomRefreshPath[]): void {
    if (this.disposed) return;
    for (const path of paths) {
      if (this.inFlight.has(path)) {
        this.trailing.add(path);
        continue;
      }
      if (this.handles.has(path)) continue;
      const handle = this.timers.setTimeout(() => {
        this.handles.delete(path);
        void this.flush(path);
      }, this.debounceMs);
      this.handles.set(path, handle);
    }
  }

  /** Imperative refresh (user action, reconnect resync, safety interval): skip the debounce window. */
  async runNow(paths: readonly ClassroomRefreshPath[]): Promise<void> {
    if (this.disposed) return;
    const waits: Promise<void>[] = [];
    for (const path of paths) {
      const handle = this.handles.get(path);
      if (handle !== undefined) {
        this.timers.clearTimeout(handle);
        this.handles.delete(path);
      }
      waits.push(this.flush(path));
    }
    await Promise.all(waits);
  }

  /** Cancel every timer, abort in-flight requests, and ignore late completions. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const handle of this.handles.values()) this.timers.clearTimeout(handle);
    this.handles.clear();
    this.trailing.clear();
    this.controller.abort();
  }

  private flush(path: ClassroomRefreshPath): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.inFlight.has(path)) {
      this.trailing.add(path);
      return Promise.resolve();
    }
    this.inFlight.add(path);
    let work: Promise<void>;
    try {
      work = Promise.resolve(this.run(path, this.controller.signal));
    } catch (error) {
      work = Promise.reject(error);
    }
    return work
      .catch((error: unknown) => {
        this.reportError(error, path);
      })
      .finally(() => {
        this.inFlight.delete(path);
        if (this.disposed || !this.trailing.has(path)) return;
        this.trailing.delete(path);
        this.schedule([path]);
      });
  }

  private reportError(error: unknown, path: ClassroomRefreshPath): void {
    try {
      this.onError?.(error, path);
    } catch {
      // Error reporting must never break the scheduler.
    }
  }
}
