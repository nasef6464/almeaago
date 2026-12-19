import { apiFetch } from '../../../shared/api/http';
import { normalizeApiPath, isGatewayNotFoundMessage } from './apiPath';

export async function request<T>(path: string, init: RequestInit = {}) {
  const response = await apiFetch(normalizeApiPath(path), {
    ...init,
    credentials: 'include',
    headers: { Accept: 'application/json', ...init.headers },
  });
  if (!response.ok) {
    // HTTP gateways can return JSON null or a nested error envelope.
    // Never turn a failed save into a JavaScript TypeError or a success.
    let message = 'تعذر تنفيذ الطلب';
    try {
      const body: unknown = await response.json();
      if (body !== null && typeof body === 'object') {
        const errorBody = body as {
          message?: unknown;
          error?: { message?: unknown } | null;
        };
        const nested = errorBody.error?.message;
        const candidate = typeof nested === 'string' && nested.trim()
          ? nested
          : errorBody.message;
        if (typeof candidate === 'string' && candidate.trim() && !isGatewayNotFoundMessage(candidate)) {
          message = candidate;
        }
      }
    } catch {
      // Preserve the localized fallback when a proxy sends non-JSON content.
    }
    throw Object.assign(new Error(message), { status: response.status });
  }
  return response.json() as Promise<T>;
}
