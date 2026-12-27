import assert from 'node:assert/strict';
import test from 'node:test';
import { preparedQuizCardView, preparedQuizzesVisibleFor } from './preparedQuizCard.ts';

test('prepared quiz card exposes the attempt budget the start endpoint enforces', () => {
  const fresh = preparedQuizCardView({ attemptCount: 0, maxAttempts: 2, canStart: true });
  assert.equal(fresh.canStart, true);
  assert.equal(fresh.exhausted, false);
  assert.equal(fresh.attemptsLabel, 'المحاولات 0 من 2');
  assert.equal(fresh.startLabel, 'ابدأ الاختبار');
  assert.equal(fresh.resumeAttemptId, '');

  const spent = preparedQuizCardView({ attemptCount: 2, maxAttempts: 2, canStart: false });
  assert.equal(spent.canStart, false);
  assert.equal(spent.exhausted, true);
  assert.equal(spent.startLabel, 'استُنفدت المحاولات');

  const resumable = preparedQuizCardView({ attemptCount: 1, maxAttempts: 2, canStart: true, inProgressAttemptId: 'attempt-1' });
  assert.equal(resumable.canStart, true);
  assert.equal(resumable.resumeAttemptId, 'attempt-1');
});

test('prepared quiz card keeps an in-progress attempt reachable after the budget is spent', () => {
  const view = preparedQuizCardView({ attemptCount: 1, maxAttempts: 1, canStart: false, inProgressAttemptId: 'attempt-9' });
  assert.equal(view.canStart, false);
  assert.equal(view.startLabel, 'استُنفدت المحاولات');
  assert.equal(view.resumeAttemptId, 'attempt-9');
});

test('prepared quiz card survives a backend that predates the budget fields', () => {
  const legacy = preparedQuizCardView({});
  assert.equal(legacy.canStart, true);
  assert.equal(legacy.attemptsLabel, '');
  assert.equal(legacy.resumeAttemptId, '');
  assert.equal(preparedQuizCardView({ attemptCount: 3, maxAttempts: 3 }).canStart, false);
  assert.equal(preparedQuizCardView({ attemptCount: 1, maxAttempts: 3 }).canStart, true);
});

test('prepared quizzes are offered to students and guests only', () => {
  assert.equal(preparedQuizzesVisibleFor(null), true);
  assert.equal(preparedQuizzesVisibleFor({ roles: ['student'] }), true);
  assert.equal(preparedQuizzesVisibleFor({ roles: ['student', 'teacher'] }), true);
  assert.equal(preparedQuizzesVisibleFor({ roles: ['teacher'] }), false);
  assert.equal(preparedQuizzesVisibleFor({ roles: ['admin'] }), false);
  assert.equal(preparedQuizzesVisibleFor({}), false);
});
