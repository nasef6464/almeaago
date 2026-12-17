// Shared browser HTTP entry point. Feature code should use apiFetch instead of
// calling fetch directly, so the API base URL, credentials and default Accept
// header have one implementation.

export const API_BASE = String(import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '');

export interface ApiFetchOptions {
  baseUrl?: string;
  credentials?: RequestCredentials;
  /** Set to null to leave the browser's default Accept header untouched. */
  accept?: string | null;
}

export function apiUrl(path: string, baseUrl: string = API_BASE): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${baseUrl}${path}`;
}

export function csrfHeaders(token: string): Record<string, string> {
  return { 'X-CSRF-Token': token };
}

const API_ERROR_MESSAGES: Record<string, string> = {
  'Forbidden': 'هذا الإجراء غير متاح لحسابك حاليًا.',
  'Invalid request': 'تعذر التحقق من البيانات المدخلة. يرجى مراجعة الحقول المطلوبة.',
  'The page could not be found': 'تعذر العثور على الصفحة المطلوبة. يرجى إعادة المحاولة أو العودة إلى الرئيسية.',
  'Assessment not found': 'الاختبار غير متاح حاليًا. ربما أُزيل أو لم يعد منشورًا.',
  'Commerce state conflict': 'تعذر التحقق من رمز التفعيل. يرجى التأكد من الرمز وإعادة المحاولة.',
  'Commerce record not found': 'رمز التفعيل غير صالح أو منتهي الصلاحية. تحقق منه أو تواصل مع مدرستك.',
};

/**
 * Convert raw API/server error text to a user-facing Arabic message.
 * Known transport messages are translated explicitly; unknown English text
 * never reaches the learner. Arabic server messages are kept as-is.
 */
export function localizedApiMessage(status: number | undefined, rawMessage: unknown, fallback = 'تعذر تنفيذ الطلب'): string {
  const raw = typeof rawMessage === 'string' ? rawMessage.trim() : '';
  if (raw && /[\u0600-\u06FF]/.test(raw)) return raw;
  if (raw) {
    const mapped = API_ERROR_MESSAGES[raw] ?? API_ERROR_MESSAGES[raw.toLowerCase()];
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

export function userFacingError(error: unknown, fallback = 'تعذر تنفيذ الطلب'): string {
  if (error !== null && typeof error === 'object') {
    const candidate = error as { status?: unknown; message?: unknown };
    return localizedApiMessage(typeof candidate.status === 'number' ? candidate.status : undefined, candidate.message, fallback);
  }
  return fallback;
}

export function apiFetch(path: string, init: RequestInit = {}, options: ApiFetchOptions = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (options.accept !== null && !headers.has('Accept')) {
    headers.set('Accept', options.accept ?? 'application/json');
  }
  return fetch(apiUrl(path, options.baseUrl), {
    ...init,
    credentials: init.credentials ?? options.credentials ?? 'include',
    headers,
  });
}

// Presigned object-storage URLs and data: URLs are not product API calls. They
// must not receive the shared API defaults (base URL, credentials, Accept);
// this explicit entry point keeps those few calls out of feature code.
export function externalFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return fetch(input, init);
}
