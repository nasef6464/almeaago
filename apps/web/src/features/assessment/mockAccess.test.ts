import assert from 'node:assert/strict';
import test from 'node:test';
import { deniedCopy, mockPackagesURL } from './mockAccessCopy.ts';

test('mock access denial copy is Arabic and only paid denials offer packages', () => {
  assert.equal(deniedCopy('paid_required').upgrade, true);
  assert.equal(deniedCopy('package_required').upgrade, true);
  assert.equal(deniedCopy('directed_assignment_required').upgrade, false);
  assert.equal(deniedCopy('course_context_required').upgrade, false);
  assert.equal(deniedCopy('unknown_reason').upgrade, false);
  assert.match(deniedCopy('paid_required').message, /باقة/);
});

test('mock packages URL preserves scope and return path', () => {
  const url = mockPackagesURL('path /1', '/dashboard?tab=mock-exams', 'subject-1');
  assert.equal(url, '/category/path%20%2F1?tab=packages&contentType=mock_exams&returnTo=%2Fdashboard%3Ftab%3Dmock-exams&subjectId=subject-1');
});
