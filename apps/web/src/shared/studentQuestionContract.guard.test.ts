import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Student question contract: before an attempt the payload carries no answer
// key, explanation, hint or solution video, and grading is server-side only.
// Secrets may only arrive inside the post-attempt grade result.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('video player never grades locally from an answer key', () => {
  const player = read('../features/learning/components/SharedVideoPlayer.tsx');
  assert.equal(player.includes('question.correctOptionIndex'), false);
  const overlay = read('../features/learning/components/VideoQuestionOverlay.tsx');
  const item = overlay.slice(overlay.indexOf('InteractiveQuestionItem'), overlay.indexOf('OverlayProps'));
  assert.equal(item.includes('correctOptionIndex'), false);
  assert.equal(overlay.includes('activeQuestion.correctOptionIndex'), false);
});

test('attempt question type carries no solution video before the attempt', () => {
  const client = read('../features/assessment/api/attempt-client.ts');
  const attemptQuestion = client.slice(client.indexOf('AttemptQuestion'), client.indexOf('SavedAnswer'));
  assert.equal(attemptQuestion.includes('videoUrl'), false);
  assert.equal(attemptQuestion.includes('correctOptionIndex'), false);
  assert.equal(attemptQuestion.includes('explanation'), false);
});
