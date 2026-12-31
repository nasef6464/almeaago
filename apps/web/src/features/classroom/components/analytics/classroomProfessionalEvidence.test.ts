import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ClassroomReport, ClassroomSession } from '../../api/classroom-types';
import { professionalEvidence } from './classroomProfessionalEvidenceModel.ts';

const start='2026-12-28T08:00:00Z',end='2026-12-28T08:30:00Z',finalizedAt='2026-12-28T08:30:01Z';
const session={id:'s',schoolId:'school',classId:'class',subjectId:'math',teacherId:'teacher',status:'ended',startedAt:start,endedAt:end,totalQuestions:2} as ClassroomSession;
const report={sessionId:'s',schoolId:'school',classId:'class',subjectId:'math',teacherId:'teacher',status:'ended',startedAt:start,endedAt:end,durationMinutes:30,roster:{expected:3,joined:2,present:1,late:1,absent:1,excused:0,absentFromSession:1},totals:{responses:3,correct:2},questions:[{questionId:'q',questionVersion:1,ordinal:1},{questionId:'q',questionVersion:2,ordinal:2}],attendance:[{studentId:'private-student',studentName:'private-name'}],studentResponses:[{studentId:'private-student',correct:true}]} as unknown as ClassroomReport;
test('professional evidence is an explicit aggregate projection of the saved report',()=>{
  assert.deepEqual(professionalEvidence(session,report,finalizedAt),{
    sessionId:'s',schoolId:'school',classId:'class',subjectId:'math',teacherId:'teacher',
    startedAt:start,endedAt:end,finalizedAt,durationMinutes:30,publishedQuestions:2,questionVersions:2,
    expected:3,joined:2,present:1,late:1,absent:1,excused:0,responses:3,
  });
});
test('professional evidence rejects mismatched scope, unfinished source, missing final time, and invalid metrics',()=>{
  for(const changed of [{schoolId:'other'},{sessionId:'other'},{classId:'other'},{subjectId:'other'},{teacherId:'other'},{status:'live'},{endedAt:null},{endedAt:'invalid'},{endedAt:'2026-12-28T09:00:00Z'},{durationMinutes:-1},{totals:{responses:-1,correct:0}},{roster:{...report.roster,present:-1}}]){
    assert.equal(professionalEvidence(session,{...report,...changed} as ClassroomReport,finalizedAt),null);
  }
  assert.equal(professionalEvidence({...session,status:'live'},report,finalizedAt),null);
  assert.equal(professionalEvidence(session,report,'invalid'),null);
  assert.equal(professionalEvidence(session,report,start),null);
});
test('legacy missing duration remains unknown; zero participation is a measured zero',()=>{
  const value=professionalEvidence(session,{...report,durationMinutes:null,totals:{responses:0,correct:0}},finalizedAt);
  assert.equal(value?.durationMinutes,null);
  assert.equal(value?.responses,0);
});

test('malformed historical question entries cannot produce a professional witness',()=>{
 assert.equal(professionalEvidence(session,{...report,questions:[null]} as unknown as ClassroomReport,finalizedAt),null);
});
