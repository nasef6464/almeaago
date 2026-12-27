// Shared browser HTTP entry point. Feature code should use apiFetch instead of
// calling fetch directly, so the API base URL, credentials and default Accept
// header have one implementation.

export const API_BASE = String(import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '');

/** Default per-request timeout for apiFetch; callers can override it per call. */
export const DEFAULT_API_TIMEOUT_MS = 15_000;

export interface ApiFetchOptions {
  baseUrl?: string;
  credentials?: RequestCredentials;
  /** Set to null to leave the browser's default Accept header untouched. */
  accept?: string | null;
  /** Abort the request after this many milliseconds. Defaults to 15000; 0 disables the timeout. */
  timeoutMs?: number;
}

export function apiUrl(path: string, baseUrl: string = API_BASE): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${baseUrl}${path}`;
}

// Vercel's edge returns its own NOT_FOUND for API paths that end in a slash
// before the rewrite matches (LIVE-02/#419); the Go server accepts both forms.
// Strip that slash before the query string and leave non-API paths untouched.
export function normalizeApiPath(path: string): string {
  if (!path.startsWith('/api/')) return path;
  const queryIndex = path.indexOf('?');
  const pathname = queryIndex === -1 ? path : path.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : path.slice(queryIndex);
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1) + query;
  }
  return path;
}

export function csrfHeaders(token: string): Record<string, string> {
  return { 'X-CSRF-Token': token };
}

const API_ERROR_MESSAGES: Record<string, string> = {
  'Forbidden': 'هذا الإجراء غير متاح لحسابك حاليًا.',
  'Invalid request': 'تعذر التحقق من البيانات المدخلة. يرجى مراجعة الحقول المطلوبة.',
  'The page could not be found': 'تعذر العثور على الصفحة المطلوبة. يرجى إعادة المحاولة أو العودة إلى الرئيسية.',
  'Assessment not found': 'الاختبار غير متاح حاليًا؛ قد يكون مخفيًا أو أُزيل أو لم يعد منشورًا.',
  'Failed to fetch': 'تعذر الاتصال بالخادم. تحقق من اتصالك وحاول مرة أخرى.',
  'Load failed': 'تعذر الاتصال بالخادم. تحقق من اتصالك وحاول مرة أخرى.',
};
const API_ERROR_MESSAGES_LOWER: Record<string, string> = Object.fromEntries(
  Object.entries(API_ERROR_MESSAGES).map(([key, value]) => [key.toLowerCase(), value]),
);

/** Extract the safe-to-log raw message from the common API error envelopes. */
export function apiErrorText(body: unknown): string | undefined {
  if (body === null || typeof body !== 'object') return undefined;
  const envelope = body as { message?: unknown; error?: unknown };
  if (typeof envelope.message === 'string' && envelope.message.trim()) return envelope.message;
  if (typeof envelope.error === 'string' && envelope.error.trim()) return envelope.error;
  if (envelope.error !== null && typeof envelope.error === 'object') {
    const nested = (envelope.error as { message?: unknown }).message;
    if (typeof nested === 'string' && nested.trim()) return nested;
  }
  return undefined;
}

/** Extract the machine-readable error code from the common API error envelopes. */
export function apiErrorCode(body: unknown): string {
  if (body === null || typeof body !== 'object') return '';
  const envelope = body as { code?: unknown };
  return typeof envelope.code === 'string' ? envelope.code.trim() : '';
}

/**
 * Convert raw API/server error text to a user-facing Arabic message.
 * Known transport messages are translated explicitly; unknown English text
 * never reaches the learner. Arabic server messages are kept as-is.
 */
export function localizedApiMessage(status: number | undefined, rawMessage: unknown, fallback = 'تعذر تنفيذ الطلب'): string {
  const raw = typeof rawMessage === 'string' ? rawMessage.trim() : '';
  if (raw && /[\u0600-\u06FF]/.test(raw)) return raw;
  if (raw) {
    const mapped = API_ERROR_MESSAGES[raw] ?? API_ERROR_MESSAGES_LOWER[raw.toLowerCase()];
    if (mapped) return mapped;
  }
  if (status === 400) return 'تعذر تنفيذ الطلب. يرجى مراجعة البيانات المدخلة.';
  if (status === 401) return 'انتهت الجلسة. يرجى تسجيل الدخول مجددًا.';
  if (status === 403) return 'هذا الإجراء غير متاح لحسابك حاليًا.';
  if (status === 404) return 'العنصر المطلوب غير موجود أو انتهت صلاحيته.';
  if (status === 409) return 'تعذر إتمام العملية بسبب تعارض في الحالة الحالية. يرجى تحديث الصفحة والمحاولة مجددًا.';
  if (status === 422) return 'يرجى مراجعة البيانات المدخلة والمحاولة مرة أخرى.';
  if (status === 429) return 'عدد كبير من المحاولات. يرجى الانتظار قليلًا ثم المحاولة مجددًا.';
  if (status !== undefined && status >= 500) return 'حدث خلل مؤقت. يرجى المحاولة مرة أخرى بعد قليل.';
  return fallback;
}

/** Access-code redemption has its own user-facing wording. */
export function localizedAccessCodeMessage(status: number | undefined, rawMessage: unknown): string {
  const raw = typeof rawMessage === 'string' ? rawMessage.trim().toLowerCase() : '';
  if (raw === 'commerce record not found' || status === 404) {
    return 'رمز التفعيل غير صالح أو منتهي الصلاحية. تحقق منه أو تواصل مع مدرستك.';
  }
  if (raw === 'commerce state conflict' || status === 409) {
    return 'تعذر التحقق من رمز التفعيل. يرجى التأكد من الرمز وإعادة المحاولة.';
  }
  return localizedApiMessage(status, rawMessage, 'تعذر تفعيل كود الوصول. تحقق من الرمز وحاول مرة أخرى.');
}

export function userFacingError(error: unknown, fallback = 'تعذر تنفيذ الطلب'): string {
  if (error !== null && typeof error === 'object') {
    const candidate = error as { status?: unknown; message?: unknown };
    return localizedApiMessage(typeof candidate.status === 'number' ? candidate.status : undefined, candidate.message, fallback);
  }
  return fallback;
}

interface MergedSignal {
  signal: AbortSignal;
  cleanup: () => void;
}

function noop(): void {}

// Prefer native timeout+any signals; fall back to a manual controller for older runtimes.
function withTimeoutSignal(callerSignal: AbortSignal | null | undefined, timeoutMs: number): MergedSignal {
  if (typeof AbortSignal.timeout === 'function' && (!callerSignal || typeof AbortSignal.any === 'function')) {
    const timeout = AbortSignal.timeout(timeoutMs);
    return { signal: callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout, cleanup: noop };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException(`API request timed out after ${timeoutMs}ms`, 'TimeoutError'));
  }, timeoutMs);
  const onAbort = () => {
    clearTimeout(timer);
    controller.abort(callerSignal?.reason);
  };
  if (callerSignal?.aborted) {
    clearTimeout(timer);
    controller.abort(callerSignal.reason);
  } else {
    callerSignal?.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onAbort);
    },
  };
}

export function apiFetch(path: string, init: RequestInit = {}, options: ApiFetchOptions = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (options.accept !== null && !headers.has('Accept')) {
    headers.set('Accept', options.accept ?? 'application/json');
  }
  const requestInit: RequestInit = {
    ...init,
    credentials: init.credentials ?? options.credentials ?? 'include',
    headers,
  };
  let cleanup = noop;
  const timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
  if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
    const merged = withTimeoutSignal(init.signal, timeoutMs);
    requestInit.signal = merged.signal;
    cleanup = merged.cleanup;
  }
  let pending: Promise<Response>;
  try {
    pending = fetch(apiUrl(normalizeApiPath(path), options.baseUrl), requestInit);
  } catch (error) {
    cleanup();
    throw error;
  }
  return cleanup === noop ? pending : pending.finally(cleanup);
}

// Presigned object-storage URLs and data: URLs are not product API calls. They
// must not receive the shared API defaults (base URL, credentials, Accept);
// this explicit entry point keeps those few calls out of feature code.
export function externalFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return fetch(input, init);
}
