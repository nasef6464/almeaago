import { apiFetch } from '../../../shared/api/http';
import type {Attempt} from './attempt-client';
async function request<T>(path:string,init:RequestInit={}):Promise<T>{
  const r=await apiFetch(path,{...init,credentials:'include',headers:{Accept:'application/json',...init.headers}});
  if(!r.ok){
    let b:unknown={};
    try{b=await r.json()}catch{}
    const message=typeof b==='object'&&b!==null&&'message' in b?b.message:undefined;
    throw new Error(message?String(message):'تعذر تنفيذ الطلب الآن.');
  }
  return r.json() as Promise<T>;
}
export interface LearnerAssessmentAssignment{assignmentId:string;assessmentId:string;assessmentVersion:number;title:string;schoolId:string;opensAt:string|null;closesAt:string|null;supervisorMessage:string;instructions?:string;attemptCount:number;maxAttempts:number;canStart:boolean;canResume?:boolean;latestResult?:{attemptId:string;score?:number;finalizedAt:string;showResultsReport:boolean}|null}
export interface LearnerAssignmentPage{items:LearnerAssessmentAssignment[];page:number;limit:number;hasMore:boolean}
export const assessmentAssignmentClient={
 mine:(page=1,limit=30,signal?:AbortSignal)=>request<LearnerAssignmentPage>(`/api/v1/assessment-assignments/mine?page=${page}&limit=${limit}`,{signal}),
 resume:(id:string,csrf:string)=>request<{attempt:Attempt}>(`/api/v1/assessment-assignments/${encodeURIComponent(id)}/resume`,{method:'POST',headers:{'X-CSRF-Token':csrf}}),
 start:(id:string,startKey:string,csrf:string)=>request<{attempt:Attempt}>(`/api/v1/assessment-assignments/${encodeURIComponent(id)}/start`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({startKey})})
};
