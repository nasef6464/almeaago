export type StudentLiveSession = {
  id: string;
  schoolName: string;
  className: string;
  subjectName: string;
  teacherName: string;
  startedAt: string;
};

/** Do not interrupt a timed attempt or poll while the learner is in a live classroom. */
export function showLiveDiscoveryOnRoute(path: string): boolean {
  return !(/^\/(?:classroom(?:\/|$)|admin-dashboard(?:\/|$)|assessment-attempts(?:\/|$)|assessments\/[^/]+\/start(?:\/|$)|quiz(?:\/|$)|live-assessment(?:\/|$)|barcode-test(?:\/|$)|b(?:\/|$))/.test(path));
}

type DiscoveryOptions = {
  read(signal: AbortSignal): Promise<StudentLiveSession[]>;
  onSessions(sessions: StudentLiveSession[]): void;
  visible(): boolean;
  subscribeVisibility(listener: () => void): () => void;
  schedule(fn: () => void, ms: number): unknown;
  cancel(timer: unknown): void;
  jitter(): number;
};

/** One request in flight, no background polling, no old data after a failed refresh. */
export function startLiveDiscovery(options: DiscoveryOptions): () => void {
  let stopped = false;
  let active: AbortController | undefined;
  let timer: unknown;
  let requestTimeout: unknown;
  const clearTimer = () => {
    if (timer !== undefined) options.cancel(timer);
    timer = undefined;
  };
  const reset = () => {
    clearTimer();
    active?.abort();
    active = undefined;
    if (requestTimeout !== undefined) options.cancel(requestTimeout);
    requestTimeout = undefined;
    options.onSessions([]);
  };
  async function refresh() {
    clearTimer();
    if (stopped || active || !options.visible()) return;
    const request = new AbortController();
    active = request;
    const timeout = options.schedule(() => request.abort(), 12000);
    requestTimeout = timeout;
    let failed = false;
    let hasLive = false;
    try {
      const sessions = await options.read(request.signal);
      if (active === request && !stopped && !request.signal.aborted) {
        hasLive = sessions.length > 0;
        options.onSessions(sessions);
      } else if (active === request && !stopped) {
        failed = true;
        options.onSessions([]);
      }
    } catch {
      failed = true;
      if (active === request && !stopped) options.onSessions([]);
    } finally {
      options.cancel(timeout);
      if (active === request) {
        requestTimeout = undefined;
        active = undefined;
        // Back off when offline; jitter spreads class-size bursts across time.
        if (!stopped && options.visible()) timer = options.schedule(() => void refresh(), (failed ? 60000 : hasLive ? 15000 : 30000) + Math.floor(options.jitter() * 5000));
      }
    }
  }
  const unsubscribe = options.subscribeVisibility(() => {
    if (stopped) return;
    if (!options.visible()) reset();
    else if (!active) void refresh();
  });
  if (options.visible()) void refresh();
  return () => {
    stopped = true;
    unsubscribe();
    clearTimer();
    active?.abort();
    active = undefined;
    if (requestTimeout !== undefined) options.cancel(requestTimeout);
    requestTimeout = undefined;
  };
}
