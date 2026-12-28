import {test} from 'node:test';
import assert from 'node:assert/strict';
import {studentProfileDateRange,summarizeStudentResults,summarizeStudentClassrooms,formatProfileAccuracy} from './studentProfileEvidence.ts';
import type { ReportingResult,ReportingResultPage } from '../../reporting/api/reporting-types.ts';
import type { ClassroomPeriod,ClassroomPeriodRow } from '../../classroom/api/classroom-types.ts';

const result=(changes:Partial<ReportingResult>={}):ReportingResult=>({
  attemptId:'a1',studentId:'student-1',studentName:'طالب',assessmentId:'exam',assessmentVersion:1,title:'اختبار',pathId:'path',subjectId:'subject',
  score:50,passed:false,correctAnswers:3,wrongAnswers:1,unanswered:6,timeSpentSeconds:300,finalizedAt:'2026-12-28T12:00:00Z',...changes,
});
const page=(items:ReportingResult[],overrides:Partial<ReportingResultPage>={}):ReportingResultPage=>({items,page:1,limit:20,total:items.length,hasMore:false,...overrides});
const row=(changes:Partial<ClassroomPeriodRow>={}):ClassroomPeriodRow=>({
  studentId:'student-1',studentName:'طالب',classId:'class',className:'الفصل',subjectId:'subject',subjectName:'رياضيات',
  teacherId:'teacher',teacherName:'معلم',sessions:3,joined:2,evidenceSessions:2,answered:4,correct:3,unanswered:2,...changes,
});
const period=(rows:ClassroomPeriodRow[],changes:Partial<ClassroomPeriod>={}):ClassroomPeriod=>({rows,page:1,hasMore:false,days:30,...changes});

test('exact 30/60 inclusive UTC calendar day bounds, no off by one or local-zone drift',()=>{
 const now=Date.parse('2026-12-28T20:05:00+03:00');
 assert.deepEqual(studentProfileDateRange(30,now),{dateFrom:'2026-11-29',dateTo:'2026-12-28'});
 assert.deepEqual(studentProfileDateRange(60,now),{dateFrom:'2026-10-30',dateTo:'2026-12-28'});
});
test('raw results separate unanswered and exclude scores from accuracy; pagination cannot masquerade as full period',()=>{
 const summary=summarizeStudentResults(page([result(),result({attemptId:'a2',correctAnswers:0,wrongAnswers:2,unanswered:0})],{total:51,hasMore:true}),'student-1')!;
 assert.equal(summary.total,51);assert.equal(summary.pageResults,2);assert.equal(summary.accuracy,50);assert.equal(summary.answered,6);assert.equal(summary.unanswered,6);assert.equal(summary.fullScope,false);
 assert.equal(summarizeStudentResults(page([result({correctAnswers:0,wrongAnswers:0,unanswered:10})]),'student-1')!.accuracy,null);
 assert.equal(summarizeStudentResults(page([]),'student-1')!.accuracy,null);
 assert.equal(formatProfileAccuracy(null),'—');
});
test('unexpected student or inconsistent counters fail closed rather than disclose or invent',()=>{
 assert.equal(summarizeStudentResults(page([result({studentId:'foreign'})]),'student-1'),null);
 assert.equal(summarizeStudentResults(page([result({wrongAnswers:-1})]),'student-1'),null);
 assert.equal(summarizeStudentClassrooms(period([row({studentId:'foreign'})]),'student-1'),null);
 assert.equal(summarizeStudentClassrooms(period([row({evidenceSessions:0,answered:4})]),'student-1'),null);
});
test('classroom summaries preserve old-snapshot attendance and null individual evidence; scoped page only',()=>{
 const old=row({subjectId:'old',sessions:2,joined:1,evidenceSessions:0,answered:0,correct:0,unanswered:0});
 const summary=summarizeStudentClassrooms(period([row(),old],{hasMore:true}),'student-1')!;
 assert.deepEqual({sessions:summary.sessions,joined:summary.joined,evidence:summary.evidenceSessions,accuracy:summary.accuracy,answered:summary.answered,unanswered:summary.unanswered,full:summary.fullScope},
  {sessions:5,joined:3,evidence:2,accuracy:75,answered:4,unanswered:2,full:false});
 const historical=summarizeStudentClassrooms(period([old]),'student-1')!;
 assert.equal(historical.accuracy,null);assert.equal(historical.answered,null);assert.equal(historical.unanswered,null);assert.equal(historical.joined,1);
});
