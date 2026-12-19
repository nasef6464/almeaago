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
let questionBankClient: typeof import('./questionbank-client.ts').questionBankClient | undefined;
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
  questionBankClient = (await import('./questionbank-client.ts')).questionBankClient;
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

const asset = {
  id: 'asset-1', publicUrl: 'https://cdn.example.test/a.mp3', mimeType: 'audio/mpeg',
  sizeBytes: 5, sha256: 'hash', version: 1, status: 'active', verifiedAt: null,
};

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

test('uploadAsset gives the presign and complete calls a long timeout', { skip }, async (t) => {
  const seen = spyTimeouts(t);
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method?: string }> = [];
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method });
    if (url === '/api/v1/media/uploads/presign') {
      return json({
        asset: { ...asset, status: 'pending_upload' },
        uploadRequired: true,
        upload: { url: 'https://storage.example.test/put/1', method: 'PUT', headers: { 'Content-Type': 'audio/mpeg' }, expiresAt: '2026-01-01T00:00:00Z' },
      });
    }
    if (url === 'https://storage.example.test/put/1') return new Response(null, { status: 200 });
    if (url === '/api/v1/media/uploads/asset-1/complete') return json({ asset });
    throw new Error('unexpected fetch ' + url);
  }) as typeof fetch;

  const uploaded = await questionBankClient!.uploadAsset(
    new File(['audio'], 'a.mp3', { type: 'audio/mpeg' }), 'Q1', 'explanation_audio', 'csrf',
  );

  assert.equal(uploaded.id, 'asset-1');
  assert.deepEqual(calls, [
    { url: '/api/v1/media/uploads/presign', method: 'POST' },
    { url: 'https://storage.example.test/put/1', method: 'PUT' },
    { url: '/api/v1/media/uploads/asset-1/complete', method: 'POST' },
  ]);
  assert.deepEqual(seen, [60_000, 60_000]);
});

test('uploadAsset keeps the long timeout on the presign-only path', { skip }, async (t) => {
  const seen = spyTimeouts(t);
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = (async () => json({ asset, uploadRequired: false })) as typeof fetch;

  const uploaded = await questionBankClient!.uploadAsset(
    new File(['audio'], 'a.mp3', { type: 'audio/mpeg' }), 'Q1', 'explanation_audio', 'csrf',
  );

  assert.equal(uploaded.id, 'asset-1');
  assert.deepEqual(seen, [60_000]);
});

test('ordinary question bank requests stay on the default request timeout', { skip }, async (t) => {
  const seen = spyTimeouts(t);
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return json({ sectionId: 'sec1' });
  }) as typeof fetch;

  await questionBankClient!.section('q/1');

  assert.deepEqual(urls, ['/api/v1/questions/q%2F1/section']);
  assert.deepEqual(seen, [15_000]);
});
