import assert from 'node:assert/strict';
import test from 'node:test';
import { choiceGridDirection } from './choiceGridLayout.ts';

test('choice tiles follow the question direction, not the choice text', () => {
  assert.equal(choiceGridDirection('ltr'), 'ltr');
  assert.equal(choiceGridDirection('rtl'), 'rtl');
});

test('a question without a stated direction keeps the Arabic order', () => {
  assert.equal(choiceGridDirection(undefined), 'rtl');
  assert.equal(choiceGridDirection(null), 'rtl');
  assert.equal(choiceGridDirection(''), 'rtl');
  assert.equal(choiceGridDirection('up'), 'rtl');
});
