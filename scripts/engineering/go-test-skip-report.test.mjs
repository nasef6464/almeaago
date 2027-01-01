import assert from 'node:assert/strict';
import test from 'node:test';
import { collectSkips, newSkips, summarize } from './go-test-skip-report.mjs';

const events = [
  { Action: 'run', Package: 'pkg/a', Test: 'TestOne' },
  { Action: 'output', Package: 'pkg/a', Test: 'TestOne', Output: '    x_test.go:1: needs DATABASE_URL\n' },
  { Action: 'skip', Package: 'pkg/a', Test: 'TestOne' },
  { Action: 'run', Package: 'pkg/a', Test: 'TestTwo' },
  { Action: 'pass', Package: 'pkg/a', Test: 'TestTwo' },
];

test('collects skips with reasons, ignores passes', () => {
  const skips = collectSkips(events);
  assert.equal(skips.length, 1);
  assert.equal(skips[0].test, 'TestOne');
  assert.match(skips[0].reason, /DATABASE_URL/);
});

test('ratchet fails only on new or increased skips', () => {
  const counts = summarize(collectSkips(events));
  assert.deepEqual(newSkips(counts, counts), []);
  assert.deepEqual(newSkips({}, counts), []);
  assert.equal(newSkips(counts, {}).length, 1);
  const increased = { ...counts };
  const key = Object.keys(counts)[0];
  increased[key] = counts[key] + 1;
  assert.equal(newSkips(increased, counts).length, 1);
});
