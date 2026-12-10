import test from 'node:test';
import assert from 'node:assert/strict';

import { formatDurationSeconds, lessonMetaLabel } from './lessonMeta.ts';

test('formatDurationSeconds formats minutes and hours', () => {
  assert.equal(formatDurationSeconds(1800), '30 دقيقة');
  assert.equal(formatDurationSeconds(3600), '1 ساعة');
  assert.equal(formatDurationSeconds(5400), '1 ساعة و 30 د');
});

test('formatDurationSeconds returns empty for zero instead of a fake type label', () => {
  assert.equal(formatDurationSeconds(0), '');
  assert.equal(formatDurationSeconds(-5), '');
});

test('lessonMetaLabel falls back to the lesson type when no duration exists', () => {
  assert.equal(lessonMetaLabel({ type: 'video', durationSeconds: 0 }), 'درس مرئي');
  assert.equal(lessonMetaLabel({ type: 'text', durationSeconds: 0 }), 'درس نصي');
  assert.equal(lessonMetaLabel({ type: 'file', durationSeconds: 0 }), 'ملف');
  assert.equal(lessonMetaLabel({ type: 'quiz', durationSeconds: 0 }), 'اختبار');
  assert.equal(lessonMetaLabel({ type: 'live_youtube', durationSeconds: 0 }), 'بث مباشر');
  assert.equal(lessonMetaLabel({ type: 'unknown-future-type', durationSeconds: 0 }), 'درس');
});

test('lessonMetaLabel prefers duration over type and label over duration', () => {
  assert.equal(lessonMetaLabel({ type: 'text', durationSeconds: 600 }), '10 دقيقة');
  assert.equal(
    lessonMetaLabel({ type: 'text', durationSeconds: 600, durationLabel: 'ربع ساعة' }),
    'ربع ساعة',
  );
});
