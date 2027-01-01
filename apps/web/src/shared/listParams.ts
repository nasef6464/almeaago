// Unified list search/pagination URL contract: q + page (1-based), trimmed
// query capped at 120 chars, invalid page falls back to 1.
export interface ListParams { q: string; page: number }
export function parseListParams(params: URLSearchParams): ListParams {
  const q = (params.get('q') ?? '').trim().slice(0, 120);
  const raw = Number(params.get('page'));
  const page = Number.isInteger(raw) && raw >= 1 ? raw : 1;
  return { q, page };
}
export function applyListParams(params: URLSearchParams, next: Partial<ListParams>): URLSearchParams {
  const out = new URLSearchParams(params);
  if (next.q !== undefined) { const q = next.q.trim().slice(0, 120); if (q) out.set('q', q); else out.delete('q'); out.delete('page'); }
  if (next.page !== undefined) { if (next.page > 1) out.set('page', String(next.page)); else out.delete('page'); }
  return out;
}
