import test from 'node:test';
import assert from 'node:assert/strict';
import { LIVE_LESSON_TYPES, statusLabel } from './trainerDashboardUtils.ts';

test('statusLabel preserves all workflow labels and the draft fallback', () => {
  assert.equal(statusLabel('approved'), 'معتمد');
  assert.equal(statusLabel('pending_review'), 'قيد المراجعة');
  assert.equal(statusLabel('rejected'), 'مرفوض');
  assert.equal(statusLabel('archived'), 'مؤرشف');
  assert.equal(statusLabel('draft'), 'مسودة');
  assert.equal(statusLabel('anything-else'), 'مسودة');
});

test('LIVE_LESSON_TYPES keeps exactly the four scheduled live lesson types', () => {
  assert.deepEqual([...LIVE_LESSON_TYPES].sort(), ['google_meet', 'live_youtube', 'teams', 'zoom']);
});
