import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchAllPages } from './fetchAllPages.ts';

const rows = (page: number, count: number) => Array.from({ length: count }, (_, i) => ({ id: `p${page}-${i}` }));

test('walks every page until hasMore is false', async () => {
  const calls: number[] = [];
  const out = await fetchAllPages(async (page) => {
    calls.push(page);
    return { items: rows(page, page < 3 ? 2 : 1), page, limit: 2, hasMore: page < 3, total: 5 };
  }, { limit: 2 });
  assert.deepEqual(calls, [1, 2, 3]);
  assert.equal(out.items.length, 5);
  assert.equal(out.truncated, false);
  assert.equal(out.total, 5);
});

test('reports truncation at the page cap instead of hiding it', async () => {
  const out = await fetchAllPages(async (page) => ({ items: rows(page, 2), page, limit: 2, hasMore: true }), { limit: 2, maxPages: 3 });
  assert.equal(out.items.length, 6);
  assert.equal(out.truncated, true);
});

test('restarts once when the list shifts mid-walk, then succeeds', async () => {
  let walk = 0;
  const out = await fetchAllPages(async (page) => {
    if (page === 1) walk += 1;
    if (walk === 1) return { items: [{ id: 'same' }], page, limit: 2, hasMore: page === 1 };
    return { items: rows(page, page < 2 ? 2 : 1), page, limit: 2, hasMore: page < 2, total: 3 };
  }, { limit: 2 });
  assert.equal(walk, 2);
  assert.equal(out.items.length, 3);
  assert.equal(out.truncated, false);
  assert.equal(out.changed, undefined);
});

test('returns deduped rows flagged changed when the list keeps shifting', async () => {
  const out = await fetchAllPages(
    async (page) => ({ items: [{ id: 'same' }], page, limit: 2, hasMore: page === 1 }),
    { limit: 2 },
  );
  assert.deepEqual(out.items.map((r) => r.id), ['same']);
  assert.equal(out.truncated, true);
  assert.equal(out.changed, true);
});

test('flags changed when hasMore ends before the declared total', async () => {
  const out = await fetchAllPages(
    async (page) => ({ items: rows(page, 1), page, limit: 2, hasMore: false, total: 4 }),
    { limit: 2 },
  );
  assert.equal(out.items.length, 1);
  assert.equal(out.truncated, true);
  assert.equal(out.changed, true);
  assert.equal(out.total, 4);
});

test('fails closed on a page echo mismatch or oversized page', async () => {
  await assert.rejects(
    fetchAllPages(async () => ({ items: rows(1, 1), page: 9, limit: 2, hasMore: false }), { limit: 2 }),
    /اكتمال القائمة/,
  );
  await assert.rejects(
    fetchAllPages(async (page) => ({ items: rows(page, 3), page, limit: 2, hasMore: false }), { limit: 2 }),
    /اكتمال القائمة/,
  );
});
