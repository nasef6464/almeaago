import assert from 'node:assert/strict';
import test from 'node:test';
import { editFormulaSlot } from './questionDigitInput.ts';

test('Arabic fraction and matrix inputs retain their authored digits', () => {
  for (const value of ['٢٥', '٥', '١', '٢', '٣', '٤', '16']) {
    assert.equal(editFormulaSlot('', value, 'arabic-indic', value.length, value), value);
  }
});

test('a localized field changes only the edited range', () => {
  assert.equal(editFormulaSlot('25', '٢٣٥', 'arabic-indic', 2, '٣'), '2٣5');
  assert.equal(editFormulaSlot('25', '٢٥6', 'arabic-indic', 3, '6'), '256');
  assert.equal(editFormulaSlot('٢٥', '2', 'western', 1, null), '٢');
  assert.equal(editFormulaSlot('٢٥', '25', 'western', 2, '25'), '25');
  assert.equal(editFormulaSlot('٣٫٥', '3.56', 'western', 4, '6'), '٣٫٥6');
});
