import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveEffectiveEmbeddedOptions } from './questionModel.ts';

test('resolveEffectiveEmbeddedOptions never hides text/options when stem media is missing', () => {
  assert.equal(resolveEffectiveEmbeddedOptions(true, false), false);
  assert.equal(resolveEffectiveEmbeddedOptions(true, true), true);
  assert.equal(resolveEffectiveEmbeddedOptions(false, true), false);
  assert.equal(resolveEffectiveEmbeddedOptions(undefined, false), false);
});
