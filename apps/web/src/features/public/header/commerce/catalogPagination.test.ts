import assert from 'node:assert/strict';
import test from 'node:test';

import { fetchBoundedCatalog, MAX_CATALOG_PAGES } from './catalogPagination.ts';

test('fetchBoundedCatalog stops at MAX_CATALOG_PAGES even when hasMore stays true', async () => {
  const visitedPages: number[] = [];
  const controller = new AbortController();

  const items = await fetchBoundedCatalog(
    async (page, signal) => {
      assert.equal(signal, controller.signal);
      visitedPages.push(page);
      return { items: [`item-${page}`], hasMore: true };
    },
    controller.signal,
  );

  assert.equal(MAX_CATALOG_PAGES, 20);
  assert.equal(visitedPages.length, 20);
  assert.equal(visitedPages[0], 1);
  assert.equal(visitedPages[19], 20);
  assert.equal(items.length, 20);
  assert.equal(items[19], 'item-20');
});

test('fetchBoundedCatalog stops early when hasMore is false or signal aborts', async () => {
  const pages: number[] = [];
  const items = await fetchBoundedCatalog(async (page) => {
    pages.push(page);
    return { items: [page * 10], hasMore: page < 3 };
  });
  assert.deepEqual(pages, [1, 2, 3]);
  assert.deepEqual(items, [10, 20, 30]);

  const abortedController = new AbortController();
  abortedController.abort();
  let calledAfterAbort = 0;
  const empty = await fetchBoundedCatalog(
    async () => {
      calledAfterAbort += 1;
      return { items: [1], hasMore: true };
    },
    abortedController.signal,
  );
  assert.equal(calledAfterAbort, 0);
  assert.deepEqual(empty, []);
});
