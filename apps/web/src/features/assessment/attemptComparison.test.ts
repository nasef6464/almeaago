import assert from 'node:assert/strict';
import test from 'node:test';
import { compareLoadedAttempts } from './attemptComparison.ts';
import type { ResultListItem } from './api/attempt-client';

const row = (overrides: Partial<ResultListItem> = {}): ResultListItem => ({
  attemptId: 'attempt-a', assessmentId: 'assessment-a', assessmentVersion: 1,
  assessmentKind: 'normal', title: 'Test', attemptNumber: 1, score: 50, totalQuestions: 20,
  correctAnswers: 10, wrongAnswers: 10, unanswered: 0, passed: false, timeSpentSeconds: 600,
  finalizedAt: '2026-12-01T00:00:00Z', showResultsReport: true, ...overrides,
});
test('compares displayed raw scores only for latest assessment version and question count', () => {
  const latest = row({ attemptId: 'latest', score: 75 });
  const older = row({ attemptId: 'older', score: 55 });
  const result = compareLoadedAttempts([latest, row({ assessmentVersion: 2, score: 0 }),
    row({ assessmentId: 'another', score: 100 }), row({ totalQuestions: 10, score: 100 }), older]);
  assert.deepEqual(result.scores, [75, 55]);
  assert.equal(result.delta, 20);
  assert.equal(result.best, 75);
});
test('no comparisons of unrelated self quizzes or hidden latest results', () => {
  for (const latest of [row({ assessmentId: '', assessmentKind: 'self' }), row({ showResultsReport: false }), row({ assessmentVersion: 0 })]) {
    assert.equal(compareLoadedAttempts([latest, row()]).delta, null);
    assert.equal(compareLoadedAttempts([latest, row()]).best, null);
  }
});
test('ignores hidden, invalid, and differently classified records without inventing zero', () => {
  const result = compareLoadedAttempts([row(), row({ showResultsReport: false, score: 99 }), row({ score: NaN }), row({ assessmentKind: 'mock' })]);
  assert.deepEqual(result.scores, [50]);
  assert.equal(result.delta, null);
});
