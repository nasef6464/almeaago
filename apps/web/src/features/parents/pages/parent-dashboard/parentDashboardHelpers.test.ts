import assert from 'node:assert/strict';
import test from 'node:test';
import { describeParentWeeklyAverage,describeParentSkillEvidence,parentWeeklyAction,parentWeeklySummaryText } from './parentDashboardHelpers.ts';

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

test('weekly next action distinguishes absent assessment from skill evidence', () => {
 const row={studentId:'s',name:'سارة',avatarUrl:'',schoolIds:[],assessmentCount:0,averageScore:0,studyMinutes:0,weakSkills:[],nextAction:''};
 assert.match(parentWeeklyAction(row), /تقييم قصير/);
 assert.match(parentWeeklyAction({...row,assessmentCount:1}), /نتيجة الأسبوع/);
 const skill={pathId:'p',subjectId:'s',skillId:'x',skillName:'الجبر',mastery:10,status:'weak',attempts:1,evidenceCount:1,recommendedAction:'',lastEvidenceAt:'2026-12-20'};
 assert.match(parentWeeklyAction({...row,assessmentCount:1,weakSkills:[skill]},Date.parse('2026-12-28')), /الجبر.*استكمل قياس/);
 const summary=parentWeeklySummaryText({periodStart:'2026-12-21',periodEnd:'2026-12-28',children:[row],page:1,limit:1,hasMore:true});
 assert.match(summary,/لا قياس/);
 assert.match(summary,/ليست محصورة بفترة الأسبوع/);
 assert.match(summary,/الصفحة الحالية فقط/);
});
