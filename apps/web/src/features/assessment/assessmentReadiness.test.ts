import assert from 'node:assert/strict';
import test from 'node:test';
import { assessmentReadinessIssue } from './assessmentReadiness.ts';

test('assessment readiness distinguishes hidden and placement-less published platform exams', () => {
  const base = { isPublished: true, isVisible: true, ownerType: 'platform' as const, kind: 'normal' as const, placementCount: 0 };
  assert.match(assessmentReadinessIssue(base) ?? '', /بلا مكان ظهور مرئي/);
  assert.equal(assessmentReadinessIssue({ ...base, placementCount: 1 }), null);
  assert.equal(assessmentReadinessIssue({ ...base, isVisible: false }), 'منشور لكنه مخفي عن الطلاب');
  assert.equal(assessmentReadinessIssue({ ...base, kind: 'mock' }), null);
  assert.equal(assessmentReadinessIssue({ ...base, ownerType: 'school' }), null);
  assert.equal(assessmentReadinessIssue({ ...base, isPublished: false }), null);
  assert.equal(assessmentReadinessIssue({ ...base, placementCount: undefined }), null);
});
