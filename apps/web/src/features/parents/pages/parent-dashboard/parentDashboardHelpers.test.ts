import assert from 'node:assert/strict';
import test from 'node:test';
import { describeParentWeeklyAverage,describeParentSkillEvidence } from './parentDashboardHelpers.ts';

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
  assert.equal(describeParentWeeklyAverage(3, 72).label, 'متوسط في الاختبارات المسجلة');
  assert.equal(describeParentWeeklyAverage(4, 88).display, '88%');
  assert.equal(describeParentWeeklyAverage(4, 88).label, 'متوسط مرتفع في الاختبارات المسجلة');
});

test('parent skill evidence refuses judgment for small, stale and invalid samples',()=>{
 const now=Date.parse('2026-12-28T00:00:00Z');
 assert.equal(describeParentSkillEvidence({evidenceCount:1,lastEvidenceAt:'2026-12-20'},now).measured,false);
 assert.equal(describeParentSkillEvidence({evidenceCount:8,lastEvidenceAt:'2026-01-01'},now).measured,false);
 assert.equal(describeParentSkillEvidence({evidenceCount:3,lastEvidenceAt:'2026-12-20'},now).measured,true);
 assert.equal(describeParentSkillEvidence({evidenceCount:8,lastEvidenceAt:'invalid'},now).measured,false);
});
