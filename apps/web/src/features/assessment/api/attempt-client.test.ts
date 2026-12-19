import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as nodeModule from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// The client uses extensionless runtime imports, which Node's type stripping
// does not resolve on its own; teach this test process to resolve them to .ts.
type ResolveContext = { parentURL?: string };
type RegisterHooks = (hooks: {
  resolve: (specifier: string, context: ResolveContext, nextResolve: (specifier: string, context: ResolveContext) => unknown) => unknown;
}) => void;
const registerHooks = (nodeModule as { registerHooks?: RegisterHooks }).registerHooks;
let attemptClient: typeof import('./attempt-client.ts').attemptClient | undefined;
if (registerHooks) {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      try {
        return nextResolve(specifier, context);
      } catch (error) {
        if (!specifier.startsWith('.') || !context.parentURL) throw error;
        const candidate = new URL(specifier + '.ts', context.parentURL);
        if (!existsSync(fileURLToPath(candidate))) throw error;
        return nextResolve(candidate.href, context);
      }
    },
  });
  attemptClient = (await import('./attempt-client.ts')).attemptClient;
}
const skip = registerHooks ? false : 'node:module registerHooks is unavailable';

type FetchCall = { url: string; signal: AbortSignal | null | undefined };

function stubFetch(t: test.TestContext, onCall: (call: FetchCall) => void = () => {}) {
  const originalFetch = globalThis.fetch;
  const calls: FetchCall[] = [];
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), signal: init?.signal };
    calls.push(call);
    onCall(call);
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return calls;
}

test('attemptClient.get forwards the caller AbortSignal', { skip }, async (t) => {
  const controller = new AbortController();
  const reason = new Error('navigated away');
  const calls = stubFetch(t, () => controller.abort(reason));

  await attemptClient!.get('attempt-1', controller.signal);

  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/v1\/assessment-attempts\/attempt-1$/);
  assert.equal(calls[0].signal?.aborted, true);
  assert.equal(calls[0].signal?.reason, reason);
});

test('attemptClient.results forwards the caller AbortSignal with pagination', { skip }, async (t) => {
  const controller = new AbortController();
  const calls = stubFetch(t, () => controller.abort());

  await attemptClient!.results(2, 30, controller.signal);

  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/v1\/assessment-attempts\/results\?page=2&limit=30$/);
  assert.equal(calls[0].signal?.aborted, true);
});

test('attemptClient.review forwards the caller AbortSignal', { skip }, async (t) => {
  const controller = new AbortController();
  const calls = stubFetch(t, () => controller.abort());

  await attemptClient!.review('attempt/one', controller.signal);

  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/v1\/assessment-attempts\/attempt%2Fone\/review$/);
  assert.equal(calls[0].signal?.aborted, true);
});

test('attemptClient keeps its existing argument shapes when no signal is supplied', { skip }, async (t) => {
  const controller = new AbortController();
  const calls = stubFetch(t, () => controller.abort());

  await attemptClient!.get('attempt-1');
  await attemptClient!.results();
  await attemptClient!.review('attempt-1');

  assert.deepEqual(calls.map((call) => call.url), [
    '/api/v1/assessment-attempts/attempt-1',
    '/api/v1/assessment-attempts/results?page=1&limit=20',
    '/api/v1/assessment-attempts/attempt-1/review',
  ]);
  // A timeout signal is still attached even without a caller signal.
  assert.ok(calls.every((call) => call.signal instanceof AbortSignal));
});
