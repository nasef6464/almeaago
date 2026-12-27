import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ATTEMPT_BUDGET_EXHAUSTED_CODE,
  PREPARED_QUIZ_EXHAUSTED_MESSAGE,
  PREPARED_QUIZ_GENERIC_MESSAGE,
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

test('other 409s are a stale start key, not exhaustion, and must not be replayed', () => {
  for (const code of ['', 'assessment_attempt_selection_required']) {
    const stale = preparedQuizStartFailure({ status: 409, code });
    assert.equal(stale.kind, 'stale');
    assert.equal(stale.message, PREPARED_QUIZ_STALE_MESSAGE);
    assert.equal(stale.clearStartKey, true);
    assert.equal(stale.refresh, false);
  }
  assert.equal(preparedQuizStartFailure({ status: 409, code: 'anything-else' }).kind, 'stale');
});

test('an ambiguous failure keeps the start key so a retry lands on the same attempt', () => {
  for (const cause of [null, { status: 500 }, { status: 502 }, { status: 0 }]) {
    const ambiguous = preparedQuizStartFailure(cause);
    assert.equal(ambiguous.kind, 'generic');
    assert.equal(ambiguous.message, PREPARED_QUIZ_GENERIC_MESSAGE);
    // startDirect commits the attempt before the readback, so a lost response
    // or a 5xx may already own an attempt: replaying the key is idempotent,
    // a new key would start a second attempt and spend another slot.
    assert.equal(ambiguous.clearStartKey, false);
    assert.equal(ambiguous.refresh, false);
  }
  assert.equal(preparedQuizStartFailure({ status: 403 }).kind, 'generic');
  assert.equal(preparedQuizStartFailure({ status: 403 }).clearStartKey, false);
});
