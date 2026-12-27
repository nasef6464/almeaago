import assert from 'node:assert/strict';
import test from 'node:test';
import { choiceGridColumns } from './choiceGridLayout.ts';
import { stripDuplicateOptionLabel } from './questionPresentation.ts';

// Owner rule (2026-12-27): choices arrange automatically by answer length
// and container space — short four in a row, medium/drawn 2x2, long one
// per row — on phone, tablet and laptop alike, with no manual layout.

test('drawn choices are 2x2 for four options at every width', () => {
  for (const available of [320, 390, 820, 1440]) {
    assert.equal(choiceGridColumns({ count: 4, hasImages: true, available, preferred: 220, gap: 12 }), 2, `width ${available}`);
  }
});

test('text-table choices are 2x2 so tables stay readable (P146-Q65 shape)', () => {
  assert.equal(choiceGridColumns({ count: 4, hasTables: true, available: 1440, preferred: 300, gap: 12 }), 2);
  assert.equal(choiceGridColumns({ count: 4, hasTables: true, available: 360, preferred: 300, gap: 8 }), 2);
});

test('short text choices go four in a row wherever four fit unwrapped', () => {
  // Laptop card and wide review preview.
  assert.equal(choiceGridColumns({ count: 4, available: 1440, preferred: 200, gap: 12 }), 4);
  assert.equal(choiceGridColumns({ count: 4, available: 774, preferred: 108, gap: 8 }), 4);
  // Tablet card (~746px inside an 820px screen): four short choices fit,
  // so no viewport rule may hold them at two columns.
  assert.equal(choiceGridColumns({ count: 4, available: 746, preferred: 160, gap: 12 }), 4);
  // Phone-width container: four tiles would crowd label and text, so the
  // same short choices fall back to 2x2 by space, not by device.
  assert.equal(choiceGridColumns({ count: 4, available: 342, preferred: 108, gap: 8 }), 2);
});

test('medium text choices wrap in 2x2 instead of stacking', () => {
  // The same medium phrase on a phone is long for that container: half a
  // phone tile leaves too little text width beside the label, so it stacks.
  assert.equal(choiceGridColumns({ count: 4, available: 360, preferred: 300, gap: 8 }), 1);
  // Tablet/laptop: medium choices that no longer fit four unwrapped, and
  // do not fit two unwrapped either, still share two columns.
  assert.equal(choiceGridColumns({ count: 4, available: 746, preferred: 420, gap: 12 }), 2);
  assert.equal(choiceGridColumns({ count: 4, available: 900, preferred: 460, gap: 12 }), 2);
});

test('long text choices get one row each', () => {
  assert.equal(choiceGridColumns({ count: 4, available: 342, preferred: 520, gap: 8 }), 1);
  assert.equal(choiceGridColumns({ count: 4, available: 900, preferred: 520, gap: 12 }), 1);
  // A very wide container where two long choices fit unwrapped may pair
  // them; space, not a device rule, decides.
  assert.equal(choiceGridColumns({ count: 4, available: 1440, preferred: 520, gap: 12 }), 2);
});

test('layout follows the container width, not the viewport', () => {
  // Review phone preview on a wide screen: ~342px grid inside the 390px
  // frame lays out like a phone; the wide preview lays out like a laptop.
  assert.equal(choiceGridColumns({ count: 4, available: 342, preferred: 108, gap: 8 }), 2);
  assert.equal(choiceGridColumns({ count: 4, available: 774, preferred: 108, gap: 8 }), 4);
  assert.equal(choiceGridColumns({ count: 4, available: 342, preferred: 520, gap: 8 }), 1);
});

test('duplicate label letter is hidden when the choice artwork is the answer', () => {
  assert.equal(stripDuplicateOptionLabel('A', 'A', true), '');
  assert.equal(stripDuplicateOptionLabel('ب', 'ب', true), '');
  assert.equal(stripDuplicateOptionLabel('C)', 'C', true), '');
  assert.equal(stripDuplicateOptionLabel('A) مثلث قائم', 'A', true), 'مثلث قائم');
  assert.equal(stripDuplicateOptionLabel('A', 'A', false), 'A');
  assert.equal(stripDuplicateOptionLabel('$5$', 'A', true), '$5$');
});
