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
let aiClient: typeof import('./ai-client.ts').aiClient | undefined;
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
  aiClient = (await import('./ai-client.ts')).aiClient;
}
const skip = registerHooks ? false : 'node:module registerHooks is unavailable';

function spyTimeouts(t: test.TestContext) {
  const original = AbortSignal.timeout;
  const seen: number[] = [];
  AbortSignal.timeout = ((ms: number) => {
    seen.push(ms);
    return original.call(AbortSignal, ms);
  }) as typeof AbortSignal.timeout;
  t.after(() => {
    AbortSignal.timeout = original;
  });
  return seen;
}

function stubJsonFetch(t: test.TestContext, onCall: (url: string, init?: RequestInit) => void = () => {}) {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    onCall(String(input), init);
    return new Response(JSON.stringify({ questions: [], provider: 'openai', model: 'm', latencyMs: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return calls;
}

test('generateAssessment JSON requests allow for the long server generation budget', { skip }, async (t) => {
  const seen = spyTimeouts(t);
  const controller = new AbortController();
  const calls = stubJsonFetch(t, () => controller.abort());

  const result = await aiClient!.generateAssessment({ promptText: 'make an exam', subjectId: 's1' }, 'csrf', controller.signal);

  assert.deepEqual(seen, [120_000]);
  assert.equal(calls[0].url, '/api/v1/ai/generate-assessment');
  assert.equal(calls[0].init?.method, 'POST');
  assert.equal(calls[0].init?.signal?.aborted, true);
  assert.deepEqual(result.questions, []);
});

test('generateAssessment file uploads allow for the long server generation budget', { skip }, async (t) => {
  const seen = spyTimeouts(t);
  const calls = stubJsonFetch(t);

  await aiClient!.generateAssessment({ file: new File(['exam'], 'exam.pdf', { type: 'application/pdf' }), schoolId: 'sch1' }, 'csrf');

  assert.deepEqual(seen, [120_000]);
  assert.equal(calls[0].url, '/api/v1/ai/generate-assessment');
  assert.equal(calls[0].init?.method, 'POST');
  assert.ok(calls[0].init?.body instanceof FormData);
});

test('ordinary AI requests stay on the default request timeout', { skip }, async (t) => {
  const seen = spyTimeouts(t);
  stubJsonFetch(t);

  await aiClient!.usage();

  assert.deepEqual(seen, [15_000]);
});

test('provider credential CRUD requests hit exact paths with CSRF headers', { skip }, async (t) => {
  const calls = stubJsonFetch(t);

  await aiClient!.providerCredentials('gemini');
  await aiClient!.createProviderCredential('gemini', { requestId: '11111111-1111-4111-8111-111111111111', label: 'k1', apiKey: 'AIzaSy-test-1234', priority: 10 }, 'csrf-1');
  await aiClient!.updateProviderCredential('gemini', 'id-1', { label: 'k1-b', priority: 20, enabled: false, resetFailures: true, expectedUpdatedAt: '2026-12-26T00:00:00Z' }, 'csrf-2');
  await aiClient!.deleteProviderCredential('gemini', 'id-1', 'csrf-3');

  assert.equal(calls.length, 4);
  assert.equal(calls[0].url, '/api/v1/ai/admin/providers/gemini/credentials');
  assert.equal(calls[0].init?.cache, 'no-store');
  assert.equal(JSON.parse(String(calls[1].init?.body)).requestId, '11111111-1111-4111-8111-111111111111');
  assert.equal(calls[1].init?.method, 'POST');
  assert.equal(new Headers(calls[1].init?.headers).get('X-CSRF-Token'), 'csrf-1');
  assert.equal(calls[2].url, '/api/v1/ai/admin/providers/gemini/credentials/id-1');
  assert.equal(calls[2].init?.method, 'PATCH');
  assert.equal(new Headers(calls[2].init?.headers).get('X-CSRF-Token'), 'csrf-2');
  assert.equal(calls[3].url, '/api/v1/ai/admin/providers/gemini/credentials/id-1');
  assert.equal(calls[3].init?.method, 'DELETE');
  assert.equal(new Headers(calls[3].init?.headers).get('X-CSRF-Token'), 'csrf-3');
});
