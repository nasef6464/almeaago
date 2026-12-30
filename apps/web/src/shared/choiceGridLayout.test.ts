import assert from 'node:assert/strict';
import test from 'node:test';
import { choiceGridDirection } from './choiceGridLayout.ts';
import { resolveContentDirection, resolveDeclaredDirection } from './questionPresentation.ts';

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

test('a numeric-only English stem still prints A at the left', () => {
  // Regression: these stems carry no Latin word once the math is stripped, so
  // the stem alone says nothing and the row used to fall back to D C B A.
  const numericOnly = ['\\( 5 \\times 3 = 15 \\)', '\\( \\frac{1}{2} \\)', '2 + 2 = ?', '70', '\\( 3 \\) \\( + \\) \\( 4 \\)'];
  for (const stem of numericOnly) {
    assert.equal(resolveContentDirection(stem), undefined, stem);
    assert.equal(
      choiceGridDirection(resolveContentDirection(stem), resolveDeclaredDirection({ optionLabelStyle: 'latin' })),
      'ltr',
      stem,
    );
  }
});

test('a numeric-only Arabic stem keeps the Arabic order', () => {
  for (const presentation of [{ optionLabelStyle: 'arabic' as const }, { mathDirection: 'rtl' as const }, undefined]) {
    assert.equal(choiceGridDirection(resolveContentDirection('\\( ٥ \\times ٣ \\)'), resolveDeclaredDirection(presentation)), 'rtl');
  }
});

test('the stem text wins over the declared language', () => {
  assert.equal(choiceGridDirection(resolveContentDirection('Find the value of x.'), resolveDeclaredDirection({ optionLabelStyle: 'arabic' })), 'ltr');
  assert.equal(choiceGridDirection(resolveContentDirection('أوجد قيمة س.'), resolveDeclaredDirection({ optionLabelStyle: 'latin' })), 'rtl');
});
