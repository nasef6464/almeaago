import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_API_TIMEOUT_MS,
  apiErrorText,
  apiFetch,
  apiUrl,
  csrfHeaders,
  externalFetch,
  localizedAccessCodeMessage,
  localizedApiMessage,
  normalizeApiPath,
  userFacingError,
} from './http.ts';

/** A fetch stub that behaves like a real fetch: it rejects when its signal aborts. */
function fetchHonoringAbort(onSignal: (signal: AbortSignal | null | undefined) => void): typeof fetch {
  return (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const signal = init?.signal;
    onSignal(signal);
    return await new Promise<Response>((_resolve, reject) => {
      if (!signal) return;
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  }) as typeof fetch;
}

test('apiUrl joins a relative API path and keeps an absolute URL', () => {
  assert.equal(apiUrl('/api/v1/courses', 'https://api.example'), 'https://api.example/api/v1/courses');
  assert.equal(apiUrl('https://cdn.example/file', 'https://api.example'), 'https://cdn.example/file');
});

test('normalizeApiPath strips a trailing API slash before the query and leaves other paths untouched', () => {
  assert.equal(normalizeApiPath('/api/v1/foo/?x=1'), '/api/v1/foo?x=1');
  assert.equal(normalizeApiPath('/api/v1/foo/'), '/api/v1/foo');
  assert.equal(normalizeApiPath('/api/v1/foo?x=1'), '/api/v1/foo?x=1');
  assert.equal(normalizeApiPath('/api/v1/foo'), '/api/v1/foo');
  assert.equal(normalizeApiPath('/health/ready/'), '/health/ready/');
  assert.equal(normalizeApiPath('/dashboard/'), '/dashboard/');
  assert.equal(normalizeApiPath('https://cdn.example/api/v1/foo/'), 'https://cdn.example/api/v1/foo/');
  // apiUrl itself never rewrites absolute or non-API URLs.
  assert.equal(apiUrl('https://cdn.example/api/v1/foo/', 'https://api.example'), 'https://cdn.example/api/v1/foo/');
  assert.equal(apiUrl('/health/ready/', 'https://api.example'), 'https://api.example/health/ready/');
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
  assert.equal(seen?.init?.method, 'POST');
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

test('apiFetch normalizes trailing API slashes with baseUrl while keeping non-API paths', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  const seen: Array<RequestInfo | URL> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, _init?: RequestInit) => {
    seen.push(input);
    return new Response('{}', { status: 200 });
  }) as typeof fetch;

  await apiFetch('/api/v1/foo/?x=1', {}, { baseUrl: 'https://api.example', timeoutMs: 0 });
  await apiFetch('/api/v1/foo/', {}, { baseUrl: 'https://api.example', timeoutMs: 0 });
  await apiFetch('/health/ready/', {}, { baseUrl: 'https://api.example', timeoutMs: 0 });
  await apiFetch('https://cdn.example/api/v1/foo/', {}, { timeoutMs: 0 });

  assert.deepEqual(seen, [
    'https://api.example/api/v1/foo?x=1',
    'https://api.example/api/v1/foo',
    'https://api.example/health/ready/',
    'https://cdn.example/api/v1/foo/',
  ]);
});

test('apiFetch aborts a request when its timeout elapses', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  let seenSignal: AbortSignal | null | undefined;
  globalThis.fetch = fetchHonoringAbort((signal) => {
    seenSignal = signal;
  });
  // Node 22 unrefs AbortSignal.timeout's timer; keep this test's event loop alive
  // until the short timeout fires (Node 24 already keeps it alive).
  const keepAlive = setTimeout(() => {}, 1000);
  t.after(() => clearTimeout(keepAlive));

  await assert.rejects(
    apiFetch('/api/v1/slow', {}, { timeoutMs: 20 }),
    (error: unknown) => (error as Error).name === 'TimeoutError',
  );
  assert.equal(seenSignal?.aborted, true);
});

test('apiFetch combines the timeout with the caller signal and keeps the caller abort reason', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  let seenSignal: AbortSignal | null | undefined;
  globalThis.fetch = fetchHonoringAbort((signal) => {
    seenSignal = signal;
  });
  const controller = new AbortController();
  const reason = new Error('caller cancelled');

  const pending = apiFetch('/api/v1/slow', { signal: controller.signal }, { timeoutMs: 60_000 });
  assert.ok(seenSignal);
  assert.notEqual(seenSignal, controller.signal);
  controller.abort(reason);

  await assert.rejects(pending, (error: unknown) => error === reason);
  assert.equal(seenSignal?.aborted, true);
  assert.equal(seenSignal?.reason, reason);
});

test('apiFetch timeoutMs:0 disables the timeout and forwards the caller signal unchanged', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  let seen: RequestInit | undefined;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    seen = init;
    return new Response('{}', { status: 200 });
  }) as typeof fetch;
  const controller = new AbortController();

  await apiFetch('/api/v1/fast', { signal: controller.signal }, { timeoutMs: 0 });
  assert.equal(seen?.signal, controller.signal);

  seen = undefined;
  await apiFetch('/api/v1/fast', {}, { timeoutMs: 0 });
  assert.equal(seen?.signal, undefined);
  assert.equal(Object.hasOwn(seen ?? {}, 'signal'), false);
});

test('apiFetch applies a 15000ms timeout by default without waiting for it', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalTimeout = AbortSignal.timeout;
  t.after(() => {
    globalThis.fetch = originalFetch;
    AbortSignal.timeout = originalTimeout;
  });
  let requestedTimeout: number | undefined;
  let timeoutSignal: AbortSignal | undefined;
  AbortSignal.timeout = ((milliseconds: number) => {
    requestedTimeout = milliseconds;
    const signal = originalTimeout.call(AbortSignal, milliseconds);
    timeoutSignal = signal;
    return signal;
  }) as typeof AbortSignal.timeout;
  let seen: RequestInit | undefined;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    seen = init;
    return new Response('{}', { status: 200 });
  }) as typeof fetch;

  await apiFetch('/api/v1/default-timeout', {}, { baseUrl: 'https://api.example' });

  assert.equal(DEFAULT_API_TIMEOUT_MS, 15000);
  assert.equal(requestedTimeout, 15000);
  assert.equal(seen?.signal, timeoutSignal);
  assert.equal(seen?.signal?.aborted, false);
});

test('apiFetch composes caller and timeout signals without AbortSignal.any/timeout', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalAny = AbortSignal.any;
  const originalTimeout = AbortSignal.timeout;
  const signalStatics = AbortSignal as unknown as {
    any: typeof AbortSignal.any | undefined;
    timeout: typeof AbortSignal.timeout | undefined;
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    signalStatics.any = originalAny;
    signalStatics.timeout = originalTimeout;
  });
  signalStatics.any = undefined;
  signalStatics.timeout = undefined;
  let seenSignal: AbortSignal | null | undefined;
  globalThis.fetch = fetchHonoringAbort((signal) => {
    seenSignal = signal;
  });

  const controller = new AbortController();
  const reason = new Error('fallback caller cancelled');
  const pending = apiFetch('/api/v1/slow', { signal: controller.signal }, { timeoutMs: 1000 });
  assert.ok(seenSignal);
  controller.abort(reason);
  await assert.rejects(pending, (error: unknown) => error === reason);
  assert.equal(seenSignal?.reason, reason);

  seenSignal = undefined;
  await assert.rejects(
    apiFetch('/api/v1/slow', {}, { timeoutMs: 20 }),
    (error: unknown) => (error as Error).name === 'TimeoutError' && /timed out/.test((error as Error).message),
  );
  assert.equal(seenSignal?.aborted, true);

  const preAborted = new Error('already aborted');
  await assert.rejects(
    apiFetch('/api/v1/slow', { signal: AbortSignal.abort(preAborted) }, { timeoutMs: 1000 }),
    (error: unknown) => error === preAborted,
  );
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
