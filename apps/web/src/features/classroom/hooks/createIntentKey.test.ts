import assert from 'node:assert/strict';
import test from 'node:test';
import {
  emptyCreateIntentKey,
  keyForCreateIntent,
  resetCreateKeyOnError,
} from './createIntentKey.ts';

test('same intent reuses the key so a lost-response retry replays', () => {
  let generated = 0;
  const generate = () => `key-${++generated}`;
  const first = keyForCreateIntent(emptyCreateIntentKey(), 'intent-a', generate);
  const retry = keyForCreateIntent(first.state, 'intent-a', generate);
  assert.equal(first.key, 'key-1');
  assert.equal(retry.key, 'key-1');
  assert.equal(generated, 1);
});

test('changed intent mints a new key instead of colliding with the old fingerprint', () => {
  let generated = 0;
  const generate = () => `key-${++generated}`;
  const first = keyForCreateIntent(emptyCreateIntentKey(), 'intent-a', generate);
  const changed = keyForCreateIntent(first.state, 'intent-b', generate);
  assert.equal(changed.key, 'key-2');
});

test('409 resets the key so the teacher is not stuck; other errors keep it for replay', () => {
  const state = { key: 'key-1', fingerprint: 'intent-a' };
  assert.deepEqual(resetCreateKeyOnError(state, { status: 409 }), emptyCreateIntentKey());
  assert.deepEqual(resetCreateKeyOnError(state, { status: 500 }), state);
  assert.deepEqual(resetCreateKeyOnError(state, new Error('network')), state);
  assert.deepEqual(resetCreateKeyOnError(state, null), state);
});
