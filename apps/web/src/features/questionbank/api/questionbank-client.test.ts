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
    if (url === 'https://storage.example.test/put/1') { assert.equal(init?.credentials,'omit'); return new Response(null, { status: 200 }); }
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

test('question bank signed POST remains multipart and sends no application credentials or CSRF to storage', {skip}, async t=>{
  const originalFetch=globalThis.fetch;
  t.after(()=>{globalThis.fetch=originalFetch});
  const calls:string[]=[];
  globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
    const url=String(input);calls.push(url);
    if(url==='/api/v1/media/uploads/presign'){
      const body=JSON.parse(String(init?.body));
      assert.equal(body.kind,'question_source_page');
      assert.equal(body.questionCode,'Q-source');
      assert.equal(body.mimeType,'image/png'); // Source pages must not be converted.
      assert.equal(new Headers(init?.headers).get('X-CSRF-Token'),'csrf');
      return json({asset:{...asset,status:'pending_upload'},uploadRequired:true,upload:{url:'https://storage.example.test/form',method:'POST',formFields:{signature:'synthetic-signature',key:'path'}}});
    }
    if(url==='https://storage.example.test/form'){
      assert.equal(init?.method,'POST');
      assert.ok(init?.body instanceof FormData);
      assert.equal(init.body.get('signature'),'synthetic-signature');
      const file=init.body.get('file') as File;
      assert.equal(file.type,'image/png');
      assert.equal(await file.text(),'source');
      assert.equal(init?.credentials,'omit');
      assert.equal(new Headers(init?.headers).has('X-CSRF-Token'),false);
      return new Response(null,{status:201});
    }
    if(url==='/api/v1/media/uploads/asset-1/complete')return json({asset});
    throw new Error('unexpected fetch '+url);
  }) as typeof fetch;
  await questionBankClient!.uploadAsset(new File(['source'],'source.png',{type:'image/png'}),'Q-source','question_source_page','csrf');
  assert.deepEqual(calls,['/api/v1/media/uploads/presign','https://storage.example.test/form','/api/v1/media/uploads/asset-1/complete']);
});

test('private revision-bound draft figure remains a separate verified same-origin request with stale guard', {skip}, async t=>{
  const originalFetch=globalThis.fetch;
  t.after(()=>{globalThis.fetch=originalFetch});
  const figure=new Blob(['figure'],{type:'image/webp'});
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await figure.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
  const paths:string[]=[];
  globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
    const url=String(input);paths.push(url);
    assert.equal(url,'/api/v1/media/question-figures/question-1/2');
    assert.equal(init?.method,'PUT');
    assert.equal(new Headers(init?.headers).get('X-Content-SHA256'),sha256);
    assert.equal(new Headers(init?.headers).get('Content-Type'),'image/webp');
    assert.equal(await (init?.body as Blob).text(),'figure');
    return json({asset:{...asset,id:'figure-1',publicUrl:'/api/v1/media/question-figures/figure-1',mimeType:'image/webp',sizeBytes:figure.size,sha256,verifiedAt:'2026-01-01T00:00:00Z'}});
  }) as typeof fetch;
  await assert.rejects(questionBankClient!.uploadPrivateDraftFigure('question-1',2,figure,'csrf',()=>{throw new Error('stale workspace')}),/stale workspace/);
  assert.deepEqual(paths,[]);
  assert.equal((await questionBankClient!.uploadPrivateDraftFigure('question-1',2,figure,'csrf')).id,'figure-1');
  assert.deepEqual(paths,['/api/v1/media/question-figures/question-1/2']);
});
