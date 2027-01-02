import assert from 'node:assert/strict';
import test from 'node:test';
import {
  lessonPreviewGrader,
  lessonPreviewPlayerQuestions,
  lessonPreviewQuestionsFromContentText,
  lessonPreviewVideoUrl,
} from './lessonStudentPreviewModel.ts';
import type { InteractiveVideoQuestion } from './lessonEditorConstants.ts';

const questions: InteractiveVideoQuestion[] = [
  {
    id: 'q-required', timestamp: 30, rewatchTimestamp: 10, actionOnFail: 'continue', mustPass: true,
    inlineQuestion: { text: '2+2؟', options: ['3', '4'], correctOptionIndex: 1, pathCode: 'QDR' },
  },
  {
    id: 'q-rewatch', timestamp: 60, rewatchTimestamp: 40, actionOnFail: 'rewatch', mustPass: false,
    inlineQuestion: { text: '3+3؟', options: ['6', '7'], correctOptionIndex: 0 },
  },
  {
    id: 'q-bank', timestamp: 90, rewatchTimestamp: 80, actionOnFail: 'continue', mustPass: true,
    sourceQuestionId: 'bank-1',
    inlineQuestion: { text: 'من البنك', options: ['أ', 'ب'] },
  },
];

test('preview player questions carry no answer key (student contract)', () => {
  const player = lessonPreviewPlayerQuestions(questions);
  assert.equal(player.length, 3);
  assert.equal(JSON.stringify(player).includes('correctOptionIndex'), false);
  assert.deepEqual(player[0], {
    id: 'q-required', timestamp: 30, rewatchTimestamp: 10, actionOnFail: 'continue',
    mustPass: true, text: '2+2؟', options: ['3', '4'], pathCode: 'QDR',
    imageUrl: undefined, imageAssetId: undefined, imageAlt: undefined,
    optionsEmbeddedInImage: undefined, optionAssetIds: undefined, passage: undefined,
    learnerPresentation: undefined,
  });
});

test('preview grader mirrors server completion/reveal semantics', async () => {
  const grade = lessonPreviewGrader(questions);
  // Required + wrong: not completed, key not revealed (retry allowed).
  assert.deepEqual(await grade('q-required', 0), { correct: false, completed: false });
  // Required + correct: completed and revealed.
  assert.deepEqual(await grade('q-required', 1), { correct: true, completed: true, correctOptionIndex: 1 });
  // Optional rewatch + wrong: not completed, no reveal.
  assert.deepEqual(await grade('q-rewatch', 1), { correct: false, completed: false });
  // Dismiss optional: completed, revealed. Dismiss required: not completed.
  assert.deepEqual(await grade('q-rewatch', undefined), { correct: false, completed: true, correctOptionIndex: 0 });
  assert.deepEqual(await grade('q-required', undefined), { correct: false, completed: false });
});

test('bank-pinned preview question without a local key never traps the player', async () => {
  const grade = lessonPreviewGrader(questions);
  const result = await grade('q-bank', 0);
  assert.equal(result.completed, true);
  // Ungraded, not failed: the player must not rewind a rewatch checkpoint or
  // mark the author's pick wrong when no local key exists to grade it.
  assert.equal(result.ungraded, true);
  assert.equal(result.correctOptionIndex, undefined);
  assert.match(result.explanation || '', /معاينة/);
  await assert.rejects(() => grade('missing', 0));
});

test('uploaded lessons preview from the signed preview URL, never the canonical empty videoUrl', () => {
  assert.equal(
    lessonPreviewVideoUrl({ videoSource: 'upload', videoUrl: '', previewVideoUrl: 'https://r2.signed.invalid/v' }),
    'https://r2.signed.invalid/v',
  );
  assert.equal(
    lessonPreviewVideoUrl({ videoSource: 'upload', videoUrl: 'https://stale.invalid/v', previewVideoUrl: '' }),
    '',
  );
  assert.equal(
    lessonPreviewVideoUrl({ videoSource: 'youtube', videoUrl: 'https://youtu.be/x', previewVideoUrl: 'https://r2.signed.invalid/v' }),
    'https://youtu.be/x',
  );
  assert.equal(lessonPreviewVideoUrl({ videoSource: '', videoUrl: ' https://youtu.be/y ', previewVideoUrl: '' }), 'https://youtu.be/y');
});

test('owner preview reads draft interactive questions from lesson content text', () => {
  const body = JSON.stringify({ text: 'شرح', interactiveQuestions: questions });
  assert.deepEqual(lessonPreviewQuestionsFromContentText(body), questions);
  assert.deepEqual(lessonPreviewQuestionsFromContentText('نص عادي'), []);
  assert.deepEqual(lessonPreviewQuestionsFromContentText('{"interactiveQuestions":"x"}'), []);
  assert.deepEqual(lessonPreviewQuestionsFromContentText(''), []);
});
