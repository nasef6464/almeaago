import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test, { after, before } from 'node:test';

import { TAXONOMY_UPDATED_EVENT } from './taxonomy-cache.ts';

// Feature modules use bundler-style extensionless imports, which Node's type
// stripping does not resolve. Map relative extensionless specifiers to their
// `.ts` source so this test exercises the real taxonomy admin client.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z0-9]+$/i.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        // Fall through to the default resolver for non-TypeScript specifiers.
      }
    }
    return nextResolve(specifier, context);
  },
});

interface FetchCall {
  url: string;
  method: string;
  headers: Headers;
  body: string | null;
  eventsAtRequest: number;
}

interface MutationCase {
  name: string;
  run: () => Promise<unknown>;
  method: 'POST' | 'PATCH' | 'DELETE';
  path: string;
  payload?: unknown;
}

const calls: FetchCall[] = [];
const events: Event[] = [];
let respond: (call: FetchCall) => Response = () => jsonResponse({ ok: true });
const originalFetch = globalThis.fetch;
const target = new EventTarget();
target.addEventListener(TAXONOMY_UPDATED_EVENT, (event) => {
  events.push(event);
});
const globalScope = globalThis as unknown as { window?: unknown; fetch?: unknown };

let taxonomyAdminClient: typeof import('../../taxonomy/api/taxonomy-admin-client.ts').taxonomyAdminClient;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

before(async () => {
  globalScope.window = target;
  globalScope.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: FetchCall = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? init.body : null,
      eventsAtRequest: events.length,
    };
    calls.push(call);
    return respond(call);
  };
  ({ taxonomyAdminClient } = await import('../../taxonomy/api/taxonomy-admin-client.ts'));
});

after(() => {
  globalScope.fetch = originalFetch;
  delete globalScope.window;
});

const pathInput = {
  code: 'path-a',
  name: 'المسار أ',
  description: 'desc',
  sortOrder: 1,
  settings: { stageSelection: 'auto', nested: { deep: [1, 2, 3] } },
};

const mutations: MutationCase[] = [
  {
    name: 'createPath',
    run: () => taxonomyAdminClient.createPath(pathInput, 'csrf-token'),
    method: 'POST',
    path: '/api/v1/taxonomy/admin/paths',
    payload: pathInput,
  },
  {
    name: 'updatePath',
    run: () => taxonomyAdminClient.updatePath('path/a', { name: 'محدث', showInHome: true, settings: { showSubjectCards: false } }, 'csrf-token'),
    method: 'PATCH',
    path: `/api/v1/taxonomy/admin/paths/${encodeURIComponent('path/a')}`,
    payload: { name: 'محدث', showInHome: true, settings: { showSubjectCards: false } },
  },
  {
    name: 'createLevel',
    run: () => taxonomyAdminClient.createLevel({ pathId: 'p1', code: 'lvl', name: 'المستوى', sortOrder: 1 }, 'csrf-token'),
    method: 'POST',
    path: '/api/v1/taxonomy/admin/levels',
    payload: { pathId: 'p1', code: 'lvl', name: 'المستوى', sortOrder: 1 },
  },
  {
    name: 'updateLevel',
    run: () => taxonomyAdminClient.updateLevel('level/1', { name: 'محدث', isVisible: true }, 'csrf-token'),
    method: 'PATCH',
    path: `/api/v1/taxonomy/admin/levels/${encodeURIComponent('level/1')}`,
    payload: { name: 'محدث', isVisible: true },
  },
  {
    name: 'createSubject',
    run: () => taxonomyAdminClient.createSubject({ pathId: 'p1', code: 'sub', name: 'المادة', sortOrder: 2, icon: 'x', color: '#fff' }, 'csrf-token'),
    method: 'POST',
    path: '/api/v1/taxonomy/admin/subjects',
    payload: { pathId: 'p1', code: 'sub', name: 'المادة', sortOrder: 2, icon: 'x', color: '#fff' },
  },
  {
    name: 'updateSubject',
    run: () => taxonomyAdminClient.updateSubject('subject 1', { name: 'محدث', settings: { color: 'blue' } }, 'csrf-token'),
    method: 'PATCH',
    path: `/api/v1/taxonomy/admin/subjects/${encodeURIComponent('subject 1')}`,
    payload: { name: 'محدث', settings: { color: 'blue' } },
  },
  {
    name: 'createSkill',
    run: () => taxonomyAdminClient.createSkill({ subjectId: 's1', code: 'sk', name: 'مهارة', kind: 'main' }, 'csrf-token'),
    method: 'POST',
    path: '/api/v1/taxonomy/admin/skills',
    payload: { subjectId: 's1', code: 'sk', name: 'مهارة', kind: 'main' },
  },
  {
    name: 'updateSkill',
    run: () => taxonomyAdminClient.updateSkill('skill/1', { name: 'محدث', status: 'archived' }, 'csrf-token'),
    method: 'PATCH',
    path: `/api/v1/taxonomy/admin/skills/${encodeURIComponent('skill/1')}`,
    payload: { name: 'محدث', status: 'archived' },
  },
  {
    name: 'deleteRecord(skill_section)',
    run: () => taxonomyAdminClient.deleteRecord('skill_section', 'section/1', 'csrf-token'),
    method: 'DELETE',
    path: `/api/v1/taxonomy/admin/skill-sections/${encodeURIComponent('section/1')}`,
  },
  {
    name: 'bulkDelete(subject)',
    run: () => taxonomyAdminClient.bulkDelete('subject', ['s1', 's2'], 'csrf-token'),
    method: 'POST',
    path: '/api/v1/taxonomy/admin/bulk-delete/subject',
    payload: { ids: ['s1', 's2'] },
  },
];

test('every successful taxonomy admin mutation dispatches exactly one invalidation event', async () => {
  respond = () => jsonResponse({ ok: true });
  assert.equal(mutations.length, 10);
  for (const item of mutations) {
    calls.length = 0;
    events.length = 0;

    await item.run();

    assert.equal(events.length, 1, `${item.name} must dispatch once`);
    assert.equal(calls.length, 1, `${item.name} must send one request`);
    assert.equal(calls[0].eventsAtRequest, 0, `${item.name} must dispatch after the response`);
    assert.equal(calls[0].method, item.method, item.name);
    assert.equal(calls[0].url, item.path, item.name);
    assert.equal(calls[0].headers.get('X-CSRF-Token'), 'csrf-token', item.name);
    if (item.payload !== undefined) {
      assert.equal(calls[0].headers.get('Content-Type'), 'application/json', item.name);
      assert.deepEqual(JSON.parse(calls[0].body ?? 'null'), item.payload, item.name);
    }
  }
});

test('failed taxonomy admin mutations reject without dispatching the invalidation event', async () => {
  respond = () => jsonResponse({ message: 'تعذر تنفيذ طلب التصنيف' }, 409);
  for (const item of mutations) {
    calls.length = 0;
    events.length = 0;

    await assert.rejects(item.run(), /تعذر تنفيذ طلب التصنيف/, item.name);

    assert.equal(calls.length, 1, item.name);
    assert.equal(events.length, 0, `${item.name} must not dispatch on failure`);
  }
});

test('a network failure rejects without dispatching the invalidation event', async () => {
  events.length = 0;
  calls.length = 0;
  respond = () => {
    throw new TypeError('network down');
  };

  await assert.rejects(taxonomyAdminClient.updatePath('p1', { name: 'x' }, 'csrf-token'), /network down/);

  assert.equal(calls.length, 1);
  assert.equal(events.length, 0);
});

test('taxonomy bootstrap GET stays out of the mutation event path', async () => {
  respond = () => jsonResponse({ paths: [], levels: [], subjects: [], skills: [] });
  calls.length = 0;
  events.length = 0;

  await taxonomyAdminClient.bootstrap();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].url, '/api/v1/taxonomy/admin/bootstrap');
  assert.equal(events.length, 0);
});

test('settings objects serialize unchanged as JSON', async () => {
  respond = () => jsonResponse({ ok: true });
  calls.length = 0;
  events.length = 0;
  const input = {
    code: 'path-settings',
    name: 'Settings',
    settings: { arbitrary: { nested: ['a', 1, true, null] } },
  };

  await taxonomyAdminClient.createPath(input, 'csrf-token');

  assert.equal(calls[0].body, JSON.stringify(input));
});
