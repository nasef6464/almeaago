import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_TRAINER_PERMISSIONS, TRAINER_PERMISSION_ITEMS } from './usersAdminConstants.ts';

test('admin is not offered trainer toggles that have no server counterpart', () => {
  const keys = TRAINER_PERMISSION_ITEMS.map((item) => item.key);
  // Taxonomy, skills and foundation topics are platform-admin-only.
  assert.ok(!keys.includes('manageTaxonomy'));
  assert.ok(!keys.includes('manageSkills'));
  assert.ok(!keys.includes('manageFoundation'));
  assert.equal(DEFAULT_TRAINER_PERMISSIONS.manageTaxonomy, false);
  assert.equal(DEFAULT_TRAINER_PERMISSIONS.manageSkills, false);
  assert.equal(DEFAULT_TRAINER_PERMISSIONS.manageFoundation, false);
});

test('canPublish is labeled as question approval, not generic publishing', () => {
  const item = TRAINER_PERMISSION_ITEMS.find((entry) => entry.key === 'canPublish');
  assert.ok(item);
  assert.match(item.label, /أسئلة بنك الأسئلة/);
  assert.doesNotMatch(item.label, /^السماح بالنشر$/);
});

test('manage* toggles are labeled by their real server effect (delete/review), not generic management', () => {
  for (const key of ['manageCourses', 'manageLessons', 'manageLibrary', 'manageQuestions', 'manageAssessments']) {
    const item = TRAINER_PERMISSION_ITEMS.find((entry) => entry.key === key);
    assert.ok(item, key);
    assert.match(item.label, /حذف/, key);
    assert.doesNotMatch(item.label, /^إدارة /, key);
  }
});
