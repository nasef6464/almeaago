import assert from 'node:assert/strict';
import test from 'node:test';
import { applyListParams, parseListParams } from './listParams.ts';
test('list params contract', () => {
  assert.deepEqual(parseListParams(new URLSearchParams('q= abc &page=3')), { q: 'abc', page: 3 });
  assert.deepEqual(parseListParams(new URLSearchParams('page=0')), { q: '', page: 1 });
  assert.deepEqual(parseListParams(new URLSearchParams('page=x')), { q: '', page: 1 });
  const next = applyListParams(new URLSearchParams('page=5&tab=a'), { q: 'جديد' });
  assert.equal(next.get('q'), 'جديد'); assert.equal(next.get('page'), null); assert.equal(next.get('tab'), 'a');
});
