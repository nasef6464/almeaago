import assert from 'node:assert/strict';
import test from 'node:test';
import { ACCESS_CODE_ALREADY_REDEEMED_MESSAGE, accessCodeSuccessMessage } from './access-code-message.ts';

test('access-code success copy distinguishes a replay from a new grant', () => {
  assert.equal(accessCodeSuccessMessage(true, 'new grant'), ACCESS_CODE_ALREADY_REDEEMED_MESSAGE);
  assert.equal(accessCodeSuccessMessage(false, 'new grant'), 'new grant');
  assert.equal(accessCodeSuccessMessage(undefined, 'new grant'), 'new grant');
});
