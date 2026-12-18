import test from 'node:test';
import assert from 'node:assert/strict';
import { baseVersion, editableFingerprint } from './assessmentEditorUtils.ts';

test('baseVersion seeds a normal exam for the requested path and subject', () => {
  const version = baseVersion('path-1', 'subject-1');
  assert.equal(version.pathId, 'path-1');
  assert.equal(version.subjectId, 'subject-1');
  assert.equal(version.kind, 'normal');
  assert.equal(version.normalMode, 'exam');
  assert.equal(version.passingScore, 60);
  assert.equal(version.timeLimitSeconds, 3600);
  assert.equal(version.maxAttempts, 1);
});

test('editableFingerprint tracks editable fields and normalizes zero time limit to null', () => {
  const version = baseVersion('path-1', 'subject-1');
  const empty = editableFingerprint('CODE', true, version, [], []);
  assert.equal(empty, editableFingerprint(' CODE ', true, version, [], []));
  assert.notEqual(empty, editableFingerprint('OTHER', true, version, [], []));
  assert.notEqual(empty, editableFingerprint('CODE', false, version, [], []));
  const parsed = JSON.parse(editableFingerprint('CODE', true, { ...version, timeLimitSeconds: 0 }, [], [])) as { version: { timeLimitSeconds: number | null } };
  assert.equal(parsed.version.timeLimitSeconds, null);
});
