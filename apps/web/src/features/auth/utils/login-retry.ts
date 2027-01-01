/**
 * Bounded 429 retry for password login.
 *
 * The server rate limiter answers 429 with a Retry-After header (seconds, up
 * to the 10-minute login window). Previously the client ignored the header
 * and showed a generic message, so a whole school behind one NAT address
 * retrying manually made the burst worse. Now short waits are retried
 * automatically (at most MAX_LOGIN_RETRIES times, never an endless loop) and
 * long waits surface an honest Arabic message with the actual wait instead
 * of a made-up duration.
 */

export const MAX_LOGIN_RETRIES = 2;
/** Waits longer than this are not slept through with the form spinning. */
export const MAX_AUTO_RETRY_WAIT_MS = 30_000;

export interface RateLimitResponse {
  status: number;
  headers: { get(name: string): string | null };
}

/** Parse Retry-After (delta-seconds or HTTP-date) into milliseconds. */
export function parseRetryAfterMs(header: string | null, nowMs: number = Date.now()): number | null {
  if (!header) return null;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed) * 1000;
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - nowMs);
  }
  return null;
}

/** Honest Arabic wait text: seconds under a minute, rounded minutes above. */
export function arabicWaitText(waitMs: number): string {
  const seconds = Math.max(1, Math.ceil(waitMs / 1000));
  if (seconds < 60) {
    return seconds === 1 ? 'ثانية واحدة' : seconds === 2 ? 'ثانيتين' : `${seconds} ثانية`;
  }
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? 'دقيقة واحدة' : minutes === 2 ? 'دقيقتين' : `${minutes} دقائق`;
}

export function rateLimitMessage(waitMs: number | null): string {
  if (waitMs === null) {
    return 'محاولات دخول كثيرة الآن. انتظر قليلًا ثم حاول مرة أخرى.';
  }
  return `محاولات دخول كثيرة الآن. انتظر نحو ${arabicWaitText(waitMs)} ثم حاول مرة أخرى.`;
}

export interface LoginRetryOptions {
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Small deterministic jitter source in [0,1); injectable for tests. */
  random?: () => number;
  signal?: AbortSignal;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Run attempt() and, on 429, wait Retry-After (plus up to 250ms jitter so a
 * NAT burst does not retry in lockstep) and try again, at most
 * MAX_LOGIN_RETRIES times. If the required wait exceeds the auto-retry cap,
 * or retries are exhausted, the final 429 response is returned together with
 * its wait so the caller can show rateLimitMessage(waitMs).
 */
export async function fetchWithLoginRetry<T extends RateLimitResponse>(
  attempt: () => Promise<T>,
  options: LoginRetryOptions = {},
): Promise<{ response: T; retryAfterMs: number | null }> {
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  const random = options.random ?? Math.random;

  let response = await attempt();
  for (let retry = 0; response.status === 429 && retry < MAX_LOGIN_RETRIES; retry += 1) {
    const waitMs = parseRetryAfterMs(response.headers.get('Retry-After'), now());
    // Without a usable header, back off briefly instead of hammering.
    const effectiveWaitMs = waitMs ?? (retry + 1) * 2000;
    if (effectiveWaitMs > MAX_AUTO_RETRY_WAIT_MS) {
      return { response, retryAfterMs: effectiveWaitMs };
    }
    if (options.signal?.aborted) {
      return { response, retryAfterMs: effectiveWaitMs };
    }
    await sleep(effectiveWaitMs + Math.floor(random() * 250));
    if (options.signal?.aborted) {
      return { response, retryAfterMs: effectiveWaitMs };
    }
    response = await attempt();
  }
  const retryAfterMs =
    response.status === 429 ? parseRetryAfterMs(response.headers.get('Retry-After'), now()) : null;
  return { response, retryAfterMs };
}
