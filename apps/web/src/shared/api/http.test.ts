import assert from 'node:assert/strict';
import test from 'node:test';

import { apiFetch, apiUrl, csrfHeaders, externalFetch } from './http.ts';

test('apiUrl joins a relative API path and keeps an absolute URL', () => {
  assert.equal(apiUrl('/api/v1/courses', 'https://api.example'), 'https://api.example/api/v1/courses');
  assert.equal(apiUrl('https://cdn.example/file', 'https://api.example'), 'https://cdn.example/file');
});

test('apiFetch applies shared defaults and merges caller headers', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  let seen: { input: RequestInfo | URL; init?: RequestInit } | undefined;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seen = { input, init };
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;

  const response = await apiFetch(
    '/api/v1/demo',
    { method: 'POST', headers: { 'Content-Type': 'application/json' } },
    { baseUrl: 'https://api.example', credentials: 'omit' },
  );

  assert.equal(response.status, 200);
  assert.equal(seen?.input, 'https://api.example/api/v1/demo');
  assert.equal(seen?.init?.credentials, 'omit');
  const headers = new Headers(seen?.init?.headers);
  assert.equal(headers.get('Accept'), 'application/json');
  assert.equal(headers.get('Content-Type'), 'application/json');
});

test('apiFetch lets callers keep the browser Accept header and override credentials', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  let seen: RequestInit | undefined;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    seen = init;
    return new Response('{}', { status: 200 });
  }) as typeof fetch;

  await apiFetch(
    '/api/v1/public',
    { credentials: 'same-origin' },
    { baseUrl: 'https://api.example', accept: null, credentials: 'include' },
  );

  assert.equal(seen?.credentials, 'same-origin');
  assert.equal(new Headers(seen?.headers).has('Accept'), false);
});

test('csrfHeaders carries the token header exactly as given', () => {
  assert.deepEqual(csrfHeaders('token'), { 'X-CSRF-Token': 'token' });
  assert.deepEqual(csrfHeaders(''), { 'X-CSRF-Token': '' });
});

test('externalFetch passes through without API defaults', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  let seen: { input: RequestInfo | URL; init?: RequestInit } | undefined;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seen = { input, init };
    return new Response('{}', { status: 200 });
  }) as typeof fetch;

  await externalFetch('https://storage.example/presigned', { method: 'PUT', headers: { 'Content-Type': 'application/pdf' } });

  assert.equal(seen?.input, 'https://storage.example/presigned');
  assert.equal(seen?.init?.method, 'PUT');
  assert.equal(seen?.init?.credentials, undefined);
  assert.equal(new Headers(seen?.init?.headers).has('Accept'), false);
});
