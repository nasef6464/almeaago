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
  assert.equal(exhausted.clearStartKey, true);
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

test('a non-409 failure keeps the generic line and still drops the start key', () => {
  const network = preparedQuizStartFailure(null);
  assert.equal(network.kind, 'generic');
  assert.equal(network.message, PREPARED_QUIZ_GENERIC_MESSAGE);
  assert.equal(network.clearStartKey, true);
  assert.equal(network.refresh, false);
  assert.equal(preparedQuizStartFailure({ status: 500 }).kind, 'generic');
  assert.equal(preparedQuizStartFailure({ status: 403 }).kind, 'generic');
});
