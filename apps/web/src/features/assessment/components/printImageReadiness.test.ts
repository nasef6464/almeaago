import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizePrintImages } from './printImageReadiness.ts';

// Instinct review 2026-12-14: a question image that fails to load must not
// silently produce an incomplete PDF. Print stays blocked and the failed
// question numbers are named.
test('failed question image blocks print and is named', () => {
  const state = summarizePrintImages([
    { questionNumber: 1, complete: true, naturalWidth: 640, failed: false },
    { questionNumber: 3, complete: true, naturalWidth: 0, failed: true },
  ]);
  assert.equal(state.ready, false);
  assert.deepEqual(state.failedQuestionNumbers, [3]);
});

test('broken image detected by zero natural width even without error event', () => {
  const state = summarizePrintImages([
    { questionNumber: 2, complete: true, naturalWidth: 0, failed: false },
  ]);
  assert.equal(state.ready, false);
  assert.deepEqual(state.failedQuestionNumbers, [2]);
});

test('all images loaded means ready; still-loading means not ready yet', () => {
  assert.deepEqual(
    summarizePrintImages([{ questionNumber: 1, complete: true, naturalWidth: 10, failed: false }]),
    { ready: true, failedQuestionNumbers: [] },
  );
  assert.equal(
    summarizePrintImages([{ questionNumber: 1, complete: false, naturalWidth: 0, failed: false }]).ready,
    false,
  );
  assert.deepEqual(summarizePrintImages([]), { ready: true, failedQuestionNumbers: [] });
});
