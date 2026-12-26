import assert from 'node:assert/strict';
import test from 'node:test';
import { formatResultPercent, skillDiagnosticAccuracy, skillDiagnosticStatus, skillEvidenceText, skillNeedsFollowUp, type ResultSkill } from './resultSkillEvidence.ts';

const base: ResultSkill = {pathId:'p',subjectId:'s',subjectName:'المادة',skillId:'k',skillName:'المهارة',questionCount:10,correctCount:0,mastery:0,status:'weak'};
test('unknown or sparse answers do not justify strong or weak diagnosis',()=>{
  for(const item of [base,{...base,answeredCount:0,answeredAccuracy:0},{...base,answeredCount:1,answeredAccuracy:0},{...base,answeredCount:2,answeredAccuracy:100,status:'strong' as const}]){
    assert.equal(skillDiagnosticStatus(item),'insufficient');
    assert.equal(skillDiagnosticAccuracy(item),undefined);
    assert.equal(skillNeedsFollowUp(item),false);
  }
  assert.match(skillEvidenceText({...base,answeredCount:0}),/0 مجاب عنها · 10 دون إجابة/);
});
test('diagnosis uses answered accuracy, not raw correct/offered score',()=>{
  const a={...base,answeredCount:3,correctCount:3,mastery:30,answeredAccuracy:100,status:'strong' as const};
  const b={...base,answeredCount:3,correctCount:1,mastery:10,answeredAccuracy:33,status:'weak' as const};
  assert.equal(skillDiagnosticAccuracy(a),100);assert.equal(skillNeedsFollowUp(a),false);
  assert.equal(skillDiagnosticAccuracy(b),33);assert.equal(skillNeedsFollowUp(b),true);
  assert.equal(formatResultPercent(4.167),'4.2');assert.equal(formatResultPercent(100),'100');
});
