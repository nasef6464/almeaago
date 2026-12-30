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
let reportingClient: typeof import('./reporting-client.ts').reportingClient | undefined;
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
  reportingClient = (await import('./reporting-client.ts')).reportingClient;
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

function stubFetchResponse(t: test.TestContext, body: string, contentType: string, status = 200) {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return new Response(body, { status, headers: { 'Content-Type': contentType } });
  }) as typeof fetch;
  return urls;
}

function stubFetch(t: test.TestContext, body: string, contentType: string) {
  return stubFetchResponse(t, body, contentType, 200);
}

test('exportCsv allows for a long streaming export', { skip }, async (t) => {
  const seen = spyTimeouts(t);
  const urls = stubFetch(t, 'id,score\n1,90\n', 'text/csv');

  const blob = await reportingClient!.exportCsv({ pathId: 'p1' });

  assert.deepEqual(seen, [120_000]);
  assert.equal(urls[0], '/api/v1/reports/results.csv?pathId=p1');
  assert.equal(await blob.text(), 'id,score\n1,90\n');
});

test('ordinary reporting requests stay on the default request timeout', { skip }, async (t) => {
  const seen = spyTimeouts(t);
  stubFetch(t, '{}', 'application/json');

  await reportingClient!.overview({});

  assert.deepEqual(seen, [15_000]);
});

test('overview surfaces localized Arabic permission message on 403 Forbidden', { skip }, async (t) => {
  stubFetchResponse(t, JSON.stringify({ message: 'Forbidden' }), 'application/json', 403);

  await assert.rejects(
    () => reportingClient!.overview({ schoolId: 'school-1' }),
    (err: unknown) => err instanceof Error && err.message === 'ليس لديك صلاحية للوصول إلى تقارير هذا النطاق أو الفصل.',
  );
});

test('overview preserves custom Arabic error message on 403', { skip }, async (t) => {
  stubFetchResponse(t, JSON.stringify({ message: 'غير مصرح بهذا الفصل' }), 'application/json', 403);

  await assert.rejects(
    () => reportingClient!.overview({ schoolId: 'school-1', classId: 'class-denied' }),
    (err: unknown) => err instanceof Error && err.message === 'غير مصرح بهذا الفصل',
  );
});

test('native Excel export retains exact report filters, timeout and spreadsheet MIME', {skip}, async t=>{
 const seen=spyTimeouts(t);
 const type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
 const urls=stubFetch(t,'PK test spreadsheet',type);
 const blob=await reportingClient!.exportXlsx({schoolId:'s1',classId:'c1',dateFrom:'2026-09-01',dateTo:'2026-09-28'});
 assert.equal(urls[0],'/api/v1/reports/results.xlsx?schoolId=s1&classId=c1&dateFrom=2026-09-01&dateTo=2026-09-28');
 assert.deepEqual(seen,[120_000]);
 assert.equal(blob.type,type);
});
test('native Excel export rejects permission denial or wrong response type', {skip}, async t=>{
 stubFetchResponse(t,'{"message":"Forbidden"}','application/json',403);
 await assert.rejects(()=>reportingClient!.exportXlsx({}),/ليس لديك صلاحية/);
});

test('Excel export does not treat a 200 HTML response as a workbook', {skip}, async t=>{
 stubFetch(t,'<html>login</html>','text/html');
 await assert.rejects(()=>reportingClient!.exportXlsx({}),/لم يصل ملف Excel صالح/);
});
