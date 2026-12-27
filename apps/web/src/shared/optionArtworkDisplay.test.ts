import assert from 'node:assert/strict';
import test from 'node:test';
import { choiceGridColumns, isWideChoiceContainer } from './choiceGridLayout.ts';
import { stripDuplicateOptionLabel } from './questionPresentation.ts';

test('choices arrange automatically: short four in a row, medium 2x2, long one per row', () => {
  // Short choices (numbers, small figures) share one row when they fit.
  assert.equal(choiceGridColumns({ count: 4, available: 820, preferred: 150, gap: 12, desktop: true }), 4);
  assert.equal(choiceGridColumns({ count: 4, available: 1440, preferred: 150, gap: 12, desktop: true }), 4);
  // Medium choices land in 2x2 on phone and tablet alike.
  assert.equal(choiceGridColumns({ count: 4, hasImages: true, available: 342, preferred: 150, gap: 8, desktop: false }), 2);
  assert.equal(choiceGridColumns({ count: 4, available: 700, preferred: 220, gap: 12, desktop: false }), 2);
  // Long choices stack one per row instead of shrinking.
  assert.equal(choiceGridColumns({ count: 4, available: 342, preferred: 300, gap: 8, desktop: false }), 1);
  assert.equal(choiceGridColumns({ count: 4, hasImages: true, available: 342, preferred: 320, gap: 8, desktop: false }), 1);
});

test('text-table choices follow the same automatic rule (P146-Q65 shape)', () => {
  assert.equal(choiceGridColumns({ count: 4, hasTables: true, available: 342, preferred: 160, gap: 8, desktop: false }), 2);
  assert.equal(choiceGridColumns({ count: 4, hasTables: true, available: 1440, preferred: 300, gap: 12, desktop: true }), 4);
  assert.equal(choiceGridColumns({ count: 4, hasTables: true, available: 342, preferred: 300, gap: 8, desktop: false }), 1);
});

test('plain text choices keep the automatic fit behaviour', () => {
  assert.equal(choiceGridColumns({ count: 4, available: 1440, preferred: 200, gap: 12, desktop: true }), 4);
  assert.equal(choiceGridColumns({ count: 4, available: 360, preferred: 300, gap: 8, desktop: false }), 1);
});

test('only an explicitly punctuated matching label with a visible chip can be suppressed', () => {
  assert.equal(stripDuplicateOptionLabel('A', 'A', true, true), 'A');
  assert.equal(stripDuplicateOptionLabel('ب', 'ب', true, true), 'ب');
  assert.equal(stripDuplicateOptionLabel('C)', 'C', true, true), '');
  assert.equal(stripDuplicateOptionLabel('(✓)', '✓', true, true), '');
  assert.equal(stripDuplicateOptionLabel('B)', 'A', true, true), 'B)');
  assert.equal(stripDuplicateOptionLabel('A) مثلث قائم', 'A', true, true), 'A) مثلث قائم');
  assert.equal(stripDuplicateOptionLabel('C)', 'C', true, false), 'C)');
  assert.equal(stripDuplicateOptionLabel('C)', 'C', false, true), 'C)');
  assert.equal(stripDuplicateOptionLabel('$A$', 'A', true, true), '$A$');
});

test('plain text choices follow the container width, not the viewport', () => {
  // Review phone preview on a wide screen: ~342px grid inside the 390px frame.
  assert.equal(isWideChoiceContainer(342), false);
  assert.equal(choiceGridColumns({
    count: 4, available: 342, preferred: 108, gap: 8, desktop: isWideChoiceContainer(342),
  }), 2);
  // Wide preview / desktop card: short text choices may use one row of four.
  assert.equal(isWideChoiceContainer(774), true);
  assert.equal(choiceGridColumns({
    count: 4, available: 774, preferred: 108, gap: 8, desktop: isWideChoiceContainer(774),
  }), 4);
  // Long text in a phone-width container still stacks.
  assert.equal(choiceGridColumns({
    count: 4, available: 342, preferred: 300, gap: 8, desktop: isWideChoiceContainer(342),
  }), 1);
});
