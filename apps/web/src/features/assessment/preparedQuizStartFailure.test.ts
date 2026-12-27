import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ATTEMPT_BUDGET_EXHAUSTED_CODE,
  ATTEMPT_STALE_CODES,
  LEGACY_STALE_MESSAGES,
  PREPARED_QUIZ_EXHAUSTED_MESSAGE,
  PREPARED_QUIZ_GENERIC_MESSAGE,
  PREPARED_QUIZ_NEUTRAL_MESSAGE,
  PREPARED_QUIZ_STALE_MESSAGE,
  preparedQuizStartFailure,
} from './preparedQuizStartFailure.ts';

test('budget exhaustion is the only 409 reported as an exhausted state', () => {
  const exhausted = preparedQuizStartFailure({ status: 409, code: ATTEMPT_BUDGET_EXHAUSTED_CODE });
  assert.equal(exhausted.kind, 'exhausted');
  assert.equal(exhausted.message, PREPARED_QUIZ_EXHAUSTED_MESSAGE);
  assert.equal(exhausted.clearStartKey, false);
  assert.equal(exhausted.refresh, true);
});

test('the server stale codes name the reason and retire the key', () => {
  for (const code of ATTEMPT_STALE_CODES) {
    const stale = preparedQuizStartFailure({ status: 409, code });
    assert.equal(stale.kind, 'stale');
    assert.equal(stale.message, PREPARED_QUIZ_STALE_MESSAGE);
    assert.equal(stale.clearStartKey, true);
    assert.equal(stale.refresh, true);
  }
});

test('an older backend stale 409 is recognised by its message and also retires the key', () => {
  for (const message of LEGACY_STALE_MESSAGES) {
    const stale = preparedQuizStartFailure({ status: 409, message });
    assert.equal(stale.kind, 'stale');
    assert.equal(stale.clearStartKey, true);
    assert.equal(stale.refresh, true);
    // Casing or padding must not change the reading.
    assert.equal(preparedQuizStartFailure({ status: 409, message: ` ${message.toLowerCase()} ` }).kind, 'stale');
  }
});

test('an unknown or missing 409 stays neutral: no reason claimed, card refreshed, key kept', () => {
  for (const cause of [
    { status: 409 },
    { status: 409, code: '', message: '' },
    { status: 409, message: 'Attempt conflicts with assessment state' },
    { status: 409, code: 'assessment_attempt_selection_required', message: 'Multiple attempts are in progress. Submit from the attempt you want to finish.' },
    { status: 409, code: 'anything-else', message: 'something new' },
    { status: 409, code: 'anything-else', message: 'Attempt expired' },
    { status: 409, code: 'assessment_attempt_result_unavailable', message: 'Result unavailable' },
    { status: 409, message: 'Result unavailable' },
  ]) {
    const neutral = preparedQuizStartFailure(cause);
    assert.equal(neutral.kind, 'neutral');
    assert.equal(neutral.message, PREPARED_QUIZ_NEUTRAL_MESSAGE);
    assert.equal(neutral.clearStartKey, false);
    assert.equal(neutral.refresh, true);
  }
});

test('a non-409 failure keeps the generic line and the key', () => {
  for (const cause of [null, { status: 500 }, { status: 502 }, { status: 0 }, { status: 403 }]) {
    const ambiguous = preparedQuizStartFailure(cause);
    assert.equal(ambiguous.kind, 'generic');
    assert.equal(ambiguous.message, PREPARED_QUIZ_GENERIC_MESSAGE);
    assert.equal(ambiguous.clearStartKey, false);
    assert.equal(ambiguous.refresh, false);
  }
});
