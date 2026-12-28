import type { ClassroomPeriod } from '../../classroom/api/classroom-types.ts';
import type { ReportingResultPage } from '../../reporting/api/reporting-types.ts';

export type StudentProfileDays=30|60;
export function studentProfileDateRange(days:StudentProfileDays,now=Date.now()) {
  const today=new Date(now);
  today.setUTCHours(0,0,0,0);
  const from=new Date(today);
  from.setUTCDate(from.getUTCDate()-days+1);
  return {dateFrom:from.toISOString().slice(0,10),dateTo:today.toISOString().slice(0,10)};
}

const validCount=(value:number)=>Number.isSafeInteger(value)&&value>=0;
const rawAccuracy=(correct:number,answered:number)=>answered>0?Math.round(correct*1000/answered)/10:null;
export const formatProfileAccuracy=(accuracy:number|null)=>accuracy===null?'—':`${accuracy}%`;

// The individual endpoint scopes records on the server. Independently fail
// closed if the response cannot be attributed to the requested student.
export function summarizeStudentResults(page:ReportingResultPage,studentId:string) {
  if(!page||!Array.isArray(page.items)||!validCount(page.total)||page.total<page.items.length
    ||!validCount(page.page)||page.page<1||!validCount(page.limit)||page.limit<1||page.items.length>page.limit
    ||typeof page.hasMore!=='boolean')return null;
  const attemptIds=new Set<string>();
  let correct=0,wrong=0,unanswered=0;
  for(const item of page.items){
    if(!item||item.studentId!==studentId||!item.attemptId||attemptIds.has(item.attemptId)
      ||![item.correctAnswers,item.wrongAnswers,item.unanswered].every(validCount))return null;
    attemptIds.add(item.attemptId);
    correct+=item.correctAnswers;wrong+=item.wrongAnswers;unanswered+=item.unanswered;
  }
  const answered=correct+wrong;
  return {total:page.total,pageResults:page.items.length,correct,wrong,unanswered,answered,
    accuracy:rawAccuracy(correct,answered),fullScope:page.page===1&&!page.hasMore&&page.total===page.items.length};
}

export function summarizeStudentClassrooms(report:ClassroomPeriod,studentId:string) {
  if(!report||!Array.isArray(report.rows)||!validCount(report.page)||report.page<1
    ||typeof report.hasMore!=='boolean'||!(report.days===30||report.days===60))return null;
  const groups=new Set<string>();
  let sessions=0,joined=0,evidenceSessions=0,answered=0,correct=0,unanswered=0;
  for(const row of report.rows){
    if(!row||row.studentId!==studentId||!row.classId||!row.subjectId||!row.teacherId
      ||![row.sessions,row.joined,row.evidenceSessions,row.answered,row.correct,row.unanswered].every(validCount)
      ||row.joined>row.sessions||row.evidenceSessions>row.sessions||row.correct>row.answered
      ||(!row.evidenceSessions&&(row.answered||row.correct||row.unanswered)))return null;
    const key=JSON.stringify([row.classId,row.subjectId,row.teacherId]);
    if(groups.has(key))return null;
    groups.add(key);
    sessions+=row.sessions;joined+=row.joined;evidenceSessions+=row.evidenceSessions;
    answered+=row.answered;correct+=row.correct;unanswered+=row.unanswered;
  }
  return {sessions,joined,evidenceSessions,answered:evidenceSessions?answered:null,correct:evidenceSessions?correct:null,
    unanswered:evidenceSessions?unanswered:null,accuracy:rawAccuracy(correct,answered),fullScope:report.page===1&&!report.hasMore};
}
