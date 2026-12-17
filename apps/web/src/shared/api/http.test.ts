import assert from 'node:assert/strict';
import test from 'node:test';

import { apiErrorText, apiFetch, apiUrl, csrfHeaders, externalFetch, localizedAccessCodeMessage, localizedApiMessage, userFacingError } from './http.ts';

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

test('localizedApiMessage translates known server errors and never leaks raw English', () => {
  assert.equal(localizedApiMessage(403, 'Forbidden'), 'هذا الإجراء غير متاح لحسابك حاليًا.');
  assert.equal(localizedApiMessage(403, 'forbidden'), 'هذا الإجراء غير متاح لحسابك حاليًا.');
  assert.equal(localizedApiMessage(400, 'Invalid request'), 'تعذر التحقق من البيانات المدخلة. يرجى مراجعة الحقول المطلوبة.');
  assert.equal(localizedApiMessage(403, 'Unknown server text'), 'هذا الإجراء غير متاح لحسابك حاليًا.');
  assert.equal(localizedApiMessage(404, 'Assessment not found'), 'الاختبار غير متاح حاليًا؛ قد يكون مخفيًا أو أُزيل أو لم يعد منشورًا.');
  assert.equal(localizedApiMessage(409, 'Commerce state conflict'), 'تعذر إتمام العملية بسبب تعارض في الحالة الحالية. يرجى تحديث الصفحة والمحاولة مجددًا.');
  assert.equal(localizedApiMessage(404, 'Commerce record not found'), 'العنصر المطلوب غير موجود أو انتهت صلاحيته.');
  assert.equal(localizedApiMessage(503, 'upstream unavailable'), 'حدث خلل مؤقت. يرجى المحاولة مرة أخرى بعد قليل.');
  assert.equal(localizedApiMessage(undefined, 'Something unexpected'), 'تعذر تنفيذ الطلب');
  assert.equal(localizedApiMessage(409, 'تعذر تنفيذ العملية الآن'), 'تعذر تنفيذ العملية الآن');
});

test('userFacingError reads HTTP status from client errors', () => {
  assert.equal(userFacingError(Object.assign(new Error('Forbidden'), { status: 403 })), 'هذا الإجراء غير متاح لحسابك حاليًا.');
  assert.equal(userFacingError(new Error('Failed to fetch')), 'تعذر الاتصال بالخادم. تحقق من اتصالك وحاول مرة أخرى.');
  assert.equal(userFacingError(new Error('Commerce state conflict')), 'تعذر تنفيذ الطلب');
  assert.equal(userFacingError(null, 'تعذر بدء المحاكية.'), 'تعذر بدء المحاكية.');
});

test('localizedAccessCodeMessage uses access-code wording only at the redeem boundary', () => {
  assert.equal(localizedAccessCodeMessage(409, 'Commerce state conflict'), 'تعذر التحقق من رمز التفعيل. يرجى التأكد من الرمز وإعادة المحاولة.');
  assert.equal(localizedAccessCodeMessage(404, 'Commerce record not found'), 'رمز التفعيل غير صالح أو منتهي الصلاحية. تحقق منه أو تواصل مع مدرستك.');
  assert.equal(localizedAccessCodeMessage(409, 'Other conflict'), 'تعذر التحقق من رمز التفعيل. يرجى التأكد من الرمز وإعادة المحاولة.');
});

test('apiErrorText reads top-level and nested server error envelopes', () => {
  assert.equal(apiErrorText({ message: 'Forbidden' }), 'Forbidden');
  assert.equal(apiErrorText({ error: { message: 'The page could not be found' } }), 'The page could not be found');
  assert.equal(apiErrorText({ error: 'Invalid request' }), 'Invalid request');
  assert.equal(apiErrorText(null), undefined);
});
