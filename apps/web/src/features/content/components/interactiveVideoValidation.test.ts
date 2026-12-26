import assert from 'node:assert/strict';
import test from 'node:test';
import { interactiveVideoError, interactiveVideoQuestionsChanged } from './interactiveVideoValidation.ts';

const valid = {
  id: 'bank-1', timestamp: 20, rewatchTimestamp: 5, mustPass: true,
  actionOnFail: 'rewatch' as const,
  inlineQuestion: { text: 'Question', options: ['A', 'B'], correctOptionIndex: 0 },
};

test('interactive authoring rejects iframe links but preserves noninteractive playback', () => {
  assert.equal(interactiveVideoError([], 'https://vimeo.com/123', 40), '');
  assert.equal(interactiveVideoError([valid], 'https://youtu.be/abcDE1234_-', 40), '');
  assert.equal(interactiveVideoError([valid], '', 0), '');
  for (const link of ['https://vimeo.com/123', 'https://drive.google.com/open?id=lesson']) {
    assert.notEqual(interactiveVideoError([valid], link, 40), '');
  }
});

test('interactive authoring rejects broken checkpoints and accepts image choices', () => {
  for (const invalid of [
    { ...valid, id: '' },
    { ...valid, timestamp: 40 },
    { ...valid, timestamp: 20.5 },
    { ...valid, rewatchTimestamp: 21 },
    { ...valid, inlineQuestion: { ...valid.inlineQuestion, correctOptionIndex: 2 } },
    { ...valid, inlineQuestion: { ...valid.inlineQuestion, options: ['A', ''] } },
  ]) {
    assert.notEqual(interactiveVideoError([invalid], '', 40), '');
  }
  assert.notEqual(interactiveVideoError([valid, valid], '', 40), '');
  assert.equal(interactiveVideoError([{...valid, inlineQuestion: {text:'', imageUrl:'/image', options:['',''], correctOptionIndex:0}}], '', 40), '');
});

test('an unchanged legacy checkpoint does not count as a checkpoint edit', () => {
  const legacy = { id: 'old' };
  assert.equal(interactiveVideoQuestionsChanged(JSON.stringify({ text: 'old', interactiveQuestions: [legacy] }), [legacy]), false);
  assert.equal(interactiveVideoQuestionsChanged(JSON.stringify({ interactiveQuestions: [legacy] }), [valid]), true);
  assert.equal(interactiveVideoQuestionsChanged('plain description', []), false);
});
