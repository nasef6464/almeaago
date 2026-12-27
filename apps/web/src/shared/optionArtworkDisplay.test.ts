import assert from 'node:assert/strict';
import test from 'node:test';
import { choiceGridColumns } from './choiceGridLayout.ts';
import { stripDuplicateOptionLabel } from './questionPresentation.ts';

test('artwork choices are always 2x2 for four options at every width', () => {
  for (const available of [320, 390, 820, 1440]) {
    assert.equal(choiceGridColumns({ count: 4, hasImages: true, available, preferred: 220, gap: 12, desktop: available >= 1024 }), 2, `width ${available}`);
  }
});

test('text-table choices are 2x2 so tables stay readable (P146-Q65 shape)', () => {
  assert.equal(choiceGridColumns({ count: 4, hasTables: true, available: 1440, preferred: 300, gap: 12, desktop: true }), 2);
  assert.equal(choiceGridColumns({ count: 4, hasTables: true, available: 360, preferred: 300, gap: 8, desktop: false }), 2);
});

test('plain text choices keep the automatic fit behaviour', () => {
  assert.equal(choiceGridColumns({ count: 4, available: 1440, preferred: 200, gap: 12, desktop: true }), 4);
  assert.equal(choiceGridColumns({ count: 4, available: 360, preferred: 300, gap: 8, desktop: false }), 1);
});

test('duplicate label letter is hidden when the choice artwork is the answer', () => {
  assert.equal(stripDuplicateOptionLabel('A', 'A', true), '');
  assert.equal(stripDuplicateOptionLabel('ب', 'ب', true), '');
  assert.equal(stripDuplicateOptionLabel('C)', 'C', true), '');
  assert.equal(stripDuplicateOptionLabel('A) مثلث قائم', 'A', true), 'مثلث قائم');
  assert.equal(stripDuplicateOptionLabel('A', 'A', false), 'A');
  assert.equal(stripDuplicateOptionLabel('$5$', 'A', true), '$5$');
});
