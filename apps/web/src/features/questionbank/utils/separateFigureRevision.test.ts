import test from 'node:test';
import assert from 'node:assert/strict';
import { separateFigureSourceMeta, separateFigurePreview } from './separateFigureRevision.ts';

test('confirmed separate figure retains all provenance and restores text and labels', () => {
  const initial = { documentCode: 'legacy-book', sourceItemId: 'P079-Q15', passage: 'context', learnerPresentation: { optionLabelStyle: 'arabic', mathDirection: 'rtl', showOptionText: false, showOptionLabels: false, questionNumber: '١٥', optionLabels: ['', '', '', ''] } };
  const next = separateFigureSourceMeta(initial);
  assert.deepEqual(next, { ...initial, learnerPresentation: { ...initial.learnerPresentation, showOptionText: true, showOptionLabels: true } });
  assert.equal(initial.learnerPresentation.showOptionText, false);
  assert.deepEqual(separateFigurePreview({ mathDirection: 'rtl', showOptionText: false }), { mathDirection: 'rtl', showOptionText: true, showOptionLabels: true });
});

test('conversion tolerates missing metadata but does not overwrite non-object legacy data', () => {
  assert.deepEqual(separateFigureSourceMeta(null), { learnerPresentation: { showOptionText: true, showOptionLabels: true } });
  assert.equal(separateFigureSourceMeta('legacy string'), null);
  assert.equal(separateFigureSourceMeta({ learnerPresentation: 'legacy string' }), null);
});
