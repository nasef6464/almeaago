import assert from 'node:assert/strict';
import test from 'node:test';
import { describeParentWeeklyAverage } from './parentDashboardHelpers.ts';

test('describeParentWeeklyAverage reports insufficient data instead of 0% good mastery when no attempts exist', () => {
  const result = describeParentWeeklyAverage(0, 0);
  assert.equal(result.display, 'لا قياس');
  assert.equal(result.label, 'بيانات غير كافية');
});

test('describeParentWeeklyAverage reports real 0% score as needing follow-up when attempts exist', () => {
  const result = describeParentWeeklyAverage(2, 0);
  assert.equal(result.display, '0%');
  assert.equal(result.label, 'بحاجة إلى متابعة');
});

test('describeParentWeeklyAverage labels good and excellent scores accurately', () => {
  assert.equal(describeParentWeeklyAverage(3, 72).display, '72%');
  assert.equal(describeParentWeeklyAverage(3, 72).label, 'مستوى إتقان جيد');
  assert.equal(describeParentWeeklyAverage(4, 88).display, '88%');
  assert.equal(describeParentWeeklyAverage(4, 88).label, 'مستوى إتقان ممتاز');
});
