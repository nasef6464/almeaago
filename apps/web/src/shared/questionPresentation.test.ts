import assert from 'node:assert/strict';
import test from 'node:test';
import { assessmentOptionLabel, optionLabel, resolveOptionLabelIndex } from './questionPresentation.ts';

test('resolveOptionLabelIndex uses display order for default labels and original index for custom labels', () => {
  assert.equal(resolveOptionLabelIndex(undefined, 2, 0), 0);
  assert.equal(resolveOptionLabelIndex({ optionLabelStyle: 'latin' }, 2, 0), 0);
  assert.equal(resolveOptionLabelIndex({ optionLabelStyle: 'latin', optionLabels: ['', '', ''] }, 2, 0), 0);
  assert.equal(resolveOptionLabelIndex({ optionLabelStyle: 'latin', optionLabels: ['L0', 'L1', 'L2'] }, 2, 0), 2);
  assert.equal(resolveOptionLabelIndex({ optionLabelStyle: 'latin', optionLabels: ['L0', 'L1', 'L2'] }, 0, 1), 0);
  assert.equal(resolveOptionLabelIndex({ optionLabelStyle: 'arabic' }, 2, 0, true), 2);
});

test('custom option labels render by original index for the [2,0,1] shuffled order', () => {
  const presentation = { optionLabelStyle: 'latin' as const, optionLabels: ['أول', 'ثاني', 'ثالث'] };
  const shuffled = [2, 0, 1];
  const labels = shuffled.map((originalIndex, displayIndex) =>
    optionLabel(resolveOptionLabelIndex(presentation, originalIndex, displayIndex), presentation),
  );
  assert.deepEqual(labels, ['ثالث', 'أول', 'ثاني']);
  const defaultLabels = shuffled.map((originalIndex, displayIndex) =>
    optionLabel(resolveOptionLabelIndex({ optionLabelStyle: 'latin' as const }, originalIndex, displayIndex), { optionLabelStyle: 'latin' as const }),
  );
  assert.deepEqual(defaultLabels, ['A', 'B', 'C']);
});

test('path convention overrides a stored wrong label style', () => {
  const options = [{ index: 0, text: 'x' }, { index: 1, text: 'y' }];
  assert.equal(assessmentOptionLabel(undefined, { pathCode: 'tahsili', learnerPresentation: { optionLabelStyle: 'arabic' }, optionsEmbeddedInImage: false, options }, options[1], 1), 'B');
  assert.equal(assessmentOptionLabel(undefined, { pathCode: 'qudurat', learnerPresentation: { optionLabelStyle: 'latin' }, optionsEmbeddedInImage: false, options }, options[1], 1), 'ب');
});
