import assert from 'node:assert/strict';
import test from 'node:test';
import { printOptionLabel } from './printOptionLabel.ts';

// Owner direction 2026-12-14: printed choices carry Latin letters
// A B C D (not أ ب ج د), and the answer key uses the same letters.
test('first four options are A B C D, never Arabic letters', () => {
  assert.deepEqual([0, 1, 2, 3].map(printOptionLabel), ['A', 'B', 'C', 'D']);
  for (const arabic of ['أ', 'ب', 'ج', 'د']) {
    assert.ok(![0, 1, 2, 3, 4, 5].map(printOptionLabel).includes(arabic));
  }
});

test('options beyond four continue E F G and past Z', () => {
  assert.deepEqual([4, 5, 6].map(printOptionLabel), ['E', 'F', 'G']);
  assert.equal(printOptionLabel(25), 'Z');
  assert.equal(printOptionLabel(26), 'AA');
  assert.equal(printOptionLabel(27), 'AB');
});
