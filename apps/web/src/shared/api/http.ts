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
