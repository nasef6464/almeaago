import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Student question contract for the daily speed drill: the client bundle
// carries no bank, answer key or speed trick before the attempt, and the
// score comes from the server grade result only.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('speed drill client carries no bank, key or trick before grading', () => {
  const data = read('./dailySpeedDrillData.ts');
  assert.equal(data.includes('SPEED_DRILL_BANK'), false);
  assert.equal(data.includes('correctAnswerIndex'), false);
  const questionType = data.slice(
    data.indexOf('interface SpeedDrillQuestion'),
    data.indexOf('interface SpeedDrillDay'),
  );
  assert.equal(questionType.includes('correctOptionIndex'), false);
  assert.equal(questionType.includes('speedTrick'), false);

  const modal = read('./DailySpeedDrillModal.tsx');
  assert.equal(modal.includes('correctAnswerIndex'), false);
  assert.equal(modal.includes('q.speedTrick'), false);
  assert.ok(modal.includes('speedDrillClient.grade'));

  const card = read('./DailySpeedDrillCard.tsx');
  assert.equal(card.includes('getDailyQuestions'), false);
  assert.ok(card.includes('speedDrillClient.today'));
});

test('review practice question type carries no solution video', () => {
  const client = read('../api/review-mastery-client.ts');
  const practice = client.slice(
    client.indexOf('interface ReviewPracticeQuestion'),
    client.indexOf('interface ReviewPracticeItem'),
  );
  assert.equal(practice.includes('videoUrl:'), false);
  assert.equal(practice.includes('correctOptionIndex:'), false);
  assert.equal(practice.includes('explanation:'), false);
});

test('speed drill attempt is persisted once before any key reveal', () => {
  const root = new URL('../../../../../../', import.meta.url);
  const readRoot = (p: string) => readFileSync(new URL(p, root), 'utf8');
  const up = readRoot('migrations/000115_speed_drill_attempts.up.sql');
  assert.match(up, /PRIMARY KEY\s*\(\s*student_id\s*,\s*date_key\s*\)/);
  const down = readRoot('migrations/000115_speed_drill_attempts.down.sql');
  assert.match(down, /DROP TABLE speed_drill_attempts/);

  const repo = readRoot('internal/learning/repository/postgres/speed_drill.go');
  assert.match(repo, /INSERT INTO speed_drill_attempts/);
  assert.match(repo, /ON CONFLICT \(student_id, date_key\) DO NOTHING/);

  const service = readRoot('internal/learning/application/speed_drill.go');
  const recordAt = service.indexOf('RecordSpeedDrillAttempt');
  assert.ok(recordAt > 0, 'grade must persist the attempt');
  // The graded result (key + trick) is only returned from the stored row.
  assert.ok(service.indexOf('return stored', recordAt) > recordAt);
  assert.match(service, /Attempt:/);

  const modal = read('./DailySpeedDrillModal.tsx');
  // +25 is a claim about a reward: show it only for a newly recorded
  // server attempt, never on failure or when reviewing a saved attempt.
  assert.match(modal, /recorded \? '\+25 نقطة'/);
  assert.equal(modal.includes('>+25 نقطة<'), false);
});
