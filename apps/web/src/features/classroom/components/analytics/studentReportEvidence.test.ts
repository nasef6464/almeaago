import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ClassroomReport } from '../../api/classroom-types';
import { studentEvidence, skillEvidence } from './studentReportEvidence.ts';

test('individual response evidence distinguishes wrong, missing, absent and insufficient evidence', () => {
  const report = {
    questions: [0, 1, 2, 3].map(ordinal => ({
      ordinal, questionId: 'q'+ordinal, questionVersion: 1, skillIds: ['skill'],
      publishedAt: '2026-12-28T08:00:00Z',
    })),
    attendance: [
      { studentId: 'weak', joinedAt: '2026-12-28T07:59:00Z' },
      { studentId: 'strong', joinedAt: '2026-12-28T07:59:00Z' },
      { studentId: 'absent', joinedAt: null },
    ],
    studentResponses: [
      ...[0,1,2].map(ordinal=>({studentId:'weak',ordinal,selectedOptionIndex: 0,correct:false})),
      {studentId:'strong',ordinal:0,selectedOptionIndex: 1,correct:true},
    ],
  } as unknown as ClassroomReport;
  const students = studentEvidence(report)!;
  assert.deepEqual(students.map(s=>[s.answered,s.correct,s.wrong,s.unanswered]),[[3,0,3,1],[1,1,0,3],[0,0,0,0]]);
  const skills = skillEvidence(students, report.questions, { skill: 'الجبر' });
  assert.deepEqual(skills[0]?.targetStudentIds, ['weak']);
  assert.equal(skills[0]?.totalQuestions, 4);
  assert.equal(studentEvidence({...report, studentResponses: undefined}), null);
});

test('incomplete legacy snapshots do not crash or manufacture individual answers',()=>{
 const broken=[
  {questions:[],studentResponses:[]},
  {attendance:[],questions:[null],studentResponses:[]},
  {attendance:[null],questions:[],studentResponses:[]},
  {attendance:[{studentId:'s'}],questions:[{ordinal:1}],studentResponses:[null]},
  {attendance:[{studentId:'s'}],questions:[{ordinal:1}],studentResponses:[{studentId:'s',ordinal:1,correct:'yes',selectedOptionIndex:0}]},
 ];
 for(const report of broken)assert.equal(studentEvidence(report as unknown as ClassroomReport),null);
});
