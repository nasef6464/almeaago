import { apiFetch, apiUrl } from '../../../shared/api/http';
import type{
 ClassroomAggregate,ClassroomAttendance,ClassroomAttendanceStatus,ClassroomBatch,ClassroomChallenge,
 ClassroomCompetition,ClassroomHandRaiseSummary,ClassroomLivePoll,ClassroomParticipant,ClassroomPresentation,
 ClassroomPublishedMode,ClassroomQuestionPage,ClassroomRemedialSchedule,ClassroomReport,
 ClassroomSession,ClassroomStudentCurrentReply,ClassroomWhiteboardState,PollType,SchoolContract,
 WhiteboardElement,WhiteboardTheme,XAPIStatement
}from'./classroom-types';

async function request<T>(path:string,init:RequestInit={},signal?:AbortSignal):Promise<T>{
 const response=await apiFetch(path,{...init,credentials:'include',signal,headers:{Accept:'application/json','Content-Type':'application/json',...init.headers}});
 if(!response.ok){const body=await response.json().catch(()=>({message:'تعذر تنفيذ طلب الفصل الذكي'}));const error=new Error(body.message||'تعذر تنفيذ طلب الفصل الذكي') as Error&{status:number};error.status=response.status;throw error}
 return response.json() as Promise<T>;
}
export interface ParentClassroomSession{
 sessionId:string;schoolName:string;className:string;subjectName:string;teacherName:string;
 day:string;period:number|null;startedAt:string|null;endedAt:string|null;
 attendanceStatus:string;joined:boolean;joinedMethod?:string;questions:number;answered:number;correct:number;
}
function query(values:Record<string,string|number|undefined>){
 const p=new URLSearchParams();Object.entries(values).forEach(([k,v])=>{if(v!==undefined&&v!=='')p.set(k,String(v))});return p.toString();
}
export const classroomClient={
 questions(input:{schoolId:string;classId:string;subjectId:string;search?:string;skillId?:string;page?:number;limit?:number},signal?:AbortSignal){
  return request<ClassroomQuestionPage>('/api/v1/classroom/questions?'+query({...input,page:input.page||1,limit:input.limit||30}),{},signal);
 },
 periodReport(input:{schoolId:string;classId?:string;subjectId?:string;studentId?:string;reportDays:30|60;page:number},signal?:AbortSignal){
  return request<{period:import('./classroom-types').ClassroomPeriod}>('/api/v1/classroom/teacher/sessions?'+query(input),{},signal);
 },
 history(input:{schoolId:string;classId?:string;subjectId?:string;historyDays?:1|7|30|60;page:number;evidenceOnly?:boolean},signal?:AbortSignal){
  const {evidenceOnly,...filters}=input;
  return request<{sessions:ClassroomSession[];page:number;hasMore:boolean}>('/api/v1/classroom/teacher/sessions?'+query({...filters,history:'true',evidenceOnly:evidenceOnly?'true':undefined}),{},signal);
 },
 teacherSessions(schoolIdOrSignal?:string|AbortSignal,signal?:AbortSignal){
  let schoolId:string|undefined;
  let abortSignal:AbortSignal|undefined;
  if(typeof schoolIdOrSignal==='string'){
   schoolId=schoolIdOrSignal;
   abortSignal=signal;
  }else if(schoolIdOrSignal instanceof AbortSignal){
   abortSignal=schoolIdOrSignal;
  }
  const q=schoolId?`?schoolId=${encodeURIComponent(schoolId)}`:'';
  return request<{sessions:ClassroomSession[]}>(`/api/v1/classroom/teacher/sessions${q}`,{},abortSignal);
 },
 create(input:{schoolId:string;classId:string;subjectId:string;questionIds:string[];challengeQuestionIds?:string[];challengeDurationSeconds?:number;day:string;period:number|null;publishedMode:ClassroomPublishedMode},csrf:string,idempotencyKey?:string){
  return request<{session:ClassroomSession;pin:string}>('/api/v1/classroom/sessions',{method:'POST',headers:{'X-CSRF-Token':csrf,...(idempotencyKey?{'Idempotency-Key':idempotencyKey}:{})},body:JSON.stringify(input)});
 },
 start(id:string,expectedRevision:number,csrf:string){return request<{session:ClassroomSession}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/start`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:JSON.stringify({expectedRevision})})},
 appendBatch(id:string,label:string,questionIds:string[],csrf:string){return request<{batch:ClassroomBatch}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/batches`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:JSON.stringify({label,questionIds})})},
 publish(id:string,ordinal:number,csrf:string){return request<{session:ClassroomSession}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/publish/${ordinal}`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:'{}'})},
 reveal(id:string,ordinal:number,csrf:string){return request<{question:unknown}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/reveal/${ordinal}`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:'{}'})},
 endBatch(id:string,batchId:string,csrf:string){return request<{batch:ClassroomBatch}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/batches/${encodeURIComponent(batchId)}/end`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:'{}'})},
 studentLiveSessions(signal?:AbortSignal){return request<{sessions:import('../utils/studentLiveDiscovery').StudentLiveSession[]}>('/api/v1/classroom/student/live-sessions',{},signal)},
 parentSessions(studentId:string,signal?:AbortSignal){return request<{sessions:ParentClassroomSession[]}>('/api/v1/classroom/parent/sessions?studentId='+encodeURIComponent(studentId),{},signal)},
 joinByPin(pin:string,csrf:string,method:'pin'|'qr'='pin'){return request<{participant:ClassroomParticipant;session:ClassroomSession}>(`/api/v1/classroom/join-by-pin`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:JSON.stringify({pin,method})})},
 join(id:string,csrf:string){return request<{participant:ClassroomParticipant;session:ClassroomSession}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/join`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:'{}'})},
 current(id:string,signal?:AbortSignal,stateToken?:string){const q=stateToken?'?'+query({stateToken}):'';return request<ClassroomStudentCurrentReply>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/current${q}`,{},signal)},
 answer(id:string,ordinal:number,selectedOptionIndex:number,csrf:string){return request<{response:{questionOrdinal:number;selectedOptionIndex:number;submittedAt:string;updatedAt:string}}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/answers/${ordinal}`,{method:'PUT',headers:{'X-CSRF-Token':csrf},body:JSON.stringify({selectedOptionIndex})})},
 aggregate(id:string,signal?:AbortSignal){return request<{aggregate:ClassroomAggregate}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/aggregate`,{},signal)},
 studentResponseDetail(id:string,studentId:string,signal?:AbortSignal){return request<{responses:Array<{ordinal:number;selectedOptionIndex:number;correct:boolean}>}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/presentation?view=student&studentId=${encodeURIComponent(studentId)}`,{},signal)},
 projectorProgress(id:string,signal?:AbortSignal){return request<{status:import('./classroom-types').ClassroomSessionStatus;progress:Array<{studentId:string;studentName:string;answered:number;expected:number}>}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/presentation?view=projector`,{},signal)},
 presentation(id:string,signal?:AbortSignal){return request<{presentation:ClassroomPresentation}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/presentation`,{},signal)},
 attendanceSnapshot(id:string,signal?:AbortSignal){return request<{attendance:ClassroomAttendance}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/attendance`,{},signal)},
 attendance(id:string,studentId:string,status:ClassroomAttendanceStatus,csrf:string){return request<{participant:unknown}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/participants/${encodeURIComponent(studentId)}/attendance`,{method:'PATCH',headers:{'X-CSRF-Token':csrf},body:JSON.stringify({status})})},
 challengeState(id:string,signal?:AbortSignal){return request<{challenge:ClassroomChallenge|null}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/challenge-state`,{},signal)},
 configureCompetition(id:string,durationSeconds:number,csrf:string){return request<{challenge:ClassroomChallenge}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/competition/configure`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:JSON.stringify({durationSeconds})})},
 endCompetition(id:string,csrf:string){return request<{challenge:ClassroomChallenge}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/competition/end`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:'{}'})},
 competition(id:string,signal?:AbortSignal){return request<{competition:ClassroomCompetition}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/competition`,{},signal)},
 end(id:string,csrf:string){return request<{report:ClassroomReport;finalizedAt:string}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/end`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:'{}'})},
 report(id:string,signal?:AbortSignal){return request<{report:ClassroomReport;finalizedAt:string}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/report`,{},signal)},
 getWhiteboard(id:string,signal?:AbortSignal){return request<{whiteboard:ClassroomWhiteboardState}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/whiteboard`,{},signal)},
 saveWhiteboard(id:string,input:{theme:WhiteboardTheme;elements:WhiteboardElement[]},csrf:string){return request<{whiteboard:ClassroomWhiteboardState}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/whiteboard`,{method:'PUT',headers:{'X-CSRF-Token':csrf},body:JSON.stringify(input)})},
 activePoll(id:string,signal?:AbortSignal){return request<{poll:ClassroomLivePoll|null}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/polls/active`,{},signal)},
 createPoll(id:string,input:{type:PollType;prompt:string;options:string[];correctOptionIndex?:number|null;timeLimitSeconds:number},csrf:string){return request<{poll:ClassroomLivePoll}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/polls`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:JSON.stringify(input)})},
 votePoll(id:string,pollId:string,optionIndex:number,csrf:string){return request<{poll:ClassroomLivePoll}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/polls/${encodeURIComponent(pollId)}/vote`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:JSON.stringify({optionIndex})})},
 closePoll(id:string,pollId:string,csrf:string){return request<{poll:ClassroomLivePoll}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/polls/${encodeURIComponent(pollId)}/close`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:'{}'})},
 handRaises(id:string,signal?:AbortSignal){return request<ClassroomHandRaiseSummary>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/hand-raise`,{},signal)},
 raiseHand(id:string,csrf:string){return request<{raised:boolean;studentId:string;raisedAt:string}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/hand-raise`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:'{}'})},
 lowerHand(id:string,csrf:string,studentId?:string){
  const path=studentId
   ?`/api/v1/classroom/sessions/${encodeURIComponent(id)}/hand-raise/${encodeURIComponent(studentId)}/lower`
   :`/api/v1/classroom/sessions/${encodeURIComponent(id)}/hand-raise`;
  return request<{raised:boolean;studentId:string}>(path,{method:studentId?'POST':'DELETE',headers:{'X-CSRF-Token':csrf}});
 },
 scheduleRemedial(id:string,input:{title:string;skillId?:string;skillName?:string;scheduledAt:string;durationMinutes:number;provider:'internal'|'teams'|'zoom'|'google_meet';meetingUrl?:string;targetStudentIds?:string[]},csrf:string){return request<{schedule:ClassroomRemedialSchedule}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/remedial-schedule`,{method:'POST',headers:{'X-CSRF-Token':csrf},body:JSON.stringify(input)})},
 remedialSchedules(filters?:{schoolId?:string;sessionId?:string},signal?:AbortSignal){
  const q=filters?query(filters):'';
  return request<{schedules:ClassroomRemedialSchedule[]}>(`/api/v1/classroom/remedial-schedules${q?`?${q}`:''}`,{},signal);
 },
 xapiStatements(id:string,signal?:AbortSignal){return request<{statements:XAPIStatement[]}>(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/xapi`,{},signal)},
 contract(schoolId:string,signal?:AbortSignal){return request<{contract:SchoolContract}>(`/api/v1/school-contracts/${encodeURIComponent(schoolId)}`,{},signal)},
 saveContract(schoolId:string,input:{status:'active'|'inactive'|'expired';modules:string[];validFrom:string|null;validUntil:string|null;expectedRevision:number},csrf:string){return request<{contract:SchoolContract}>(`/api/v1/school-contracts/${encodeURIComponent(schoolId)}`,{method:'PUT',headers:{'X-CSRF-Token':csrf},body:JSON.stringify(input)})},
 websocket(id:string){
  const target=new URL(`/api/v1/classroom/sessions/${encodeURIComponent(id)}/stream`,apiUrl('')||window.location.origin);
  target.protocol=target.protocol==='https:'?'wss:':'ws:';
  return new WebSocket(target.toString());
 }
};
