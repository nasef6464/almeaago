import type { ClassroomReport, ClassroomSession } from '../../api/classroom-types';
export interface ProfessionalEvidence {
 sessionId:string;schoolId:string;classId:string;subjectId:string;teacherId:string;
 startedAt:string|null;endedAt:string;finalizedAt:string;durationMinutes:number|null;publishedQuestions:number;questionVersions:number;
 expected:number;joined:number;present:number;late:number;absent:number;excused:number;responses:number;
}
const validCount=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
const validTime=(value:unknown):value is string=>typeof value==='string'&&Number.isFinite(Date.parse(value));
export function professionalEvidence(session:ClassroomSession,report:ClassroomReport,finalizedAt:string):ProfessionalEvidence|null{
 if(!['ended','archived'].includes(session.status)||report.status!=='ended'||
  !session.id||!session.schoolId||!session.classId||!session.subjectId||!session.teacherId||
  session.id!==report.sessionId||session.schoolId!==report.schoolId||session.classId!==report.classId||
  session.subjectId!==report.subjectId||session.teacherId!==report.teacherId||
  !validTime(session.endedAt)||!validTime(report.endedAt)||Date.parse(session.endedAt)!==Date.parse(report.endedAt)||
  !validTime(finalizedAt)||Date.parse(finalizedAt)<Date.parse(report.endedAt))return null;
 if(report.startedAt!==null&&(!validTime(report.startedAt)||Date.parse(report.startedAt)>Date.parse(report.endedAt)))return null;
 if(report.durationMinutes!==null&&!validCount(report.durationMinutes))return null;
 const {roster,totals,questions}=report;
 if(!roster||!totals||!Array.isArray(questions)||
  ![roster.expected,roster.joined,roster.present,roster.late,roster.absent,roster.excused,totals.responses].every(validCount)||
  questions.some(q=>!q||typeof q.questionId!=='string'||!q.questionId||!validCount(q.questionVersion)||q.questionVersion===0))return null;
 return {
  sessionId:report.sessionId,schoolId:report.schoolId,classId:report.classId,subjectId:report.subjectId,teacherId:report.teacherId,
  startedAt:report.startedAt,endedAt:report.endedAt,finalizedAt,durationMinutes:report.durationMinutes,
  publishedQuestions:questions.length,questionVersions:new Set(questions.map(q=>JSON.stringify([q.questionId,q.questionVersion]))).size,
  expected:roster.expected,joined:roster.joined,present:roster.present,late:roster.late,absent:roster.absent,excused:roster.excused,responses:totals.responses,
 };
}
