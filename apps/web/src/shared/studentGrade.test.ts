import assert from 'node:assert/strict';
import test from 'node:test';
import { checkpointOutcome } from './studentGrade.ts';

test('checkpoint outcome is one decision for student and author preview', () => {
  // Ungraded author preview never rewinds, even on a rewatch checkpoint.
  assert.equal(checkpointOutcome({ correct: false, completed: true, ungraded: true }, 'rewatch', false), 'ungraded');
  // Real graded failure on a rewatch checkpoint still rewinds.
  assert.equal(checkpointOutcome({ correct: false, completed: false }, 'rewatch', false), 'rewatch');
  assert.equal(checkpointOutcome({ correct: false, completed: true }, 'continue', false), 'retry');
  assert.equal(checkpointOutcome({ correct: false, completed: false }, undefined, false), 'retry');
  assert.equal(checkpointOutcome({ correct: true, completed: true }, 'rewatch', false), 'correct');
  assert.equal(checkpointOutcome({ correct: false, completed: true }, 'rewatch', true), 'dismiss');
});
