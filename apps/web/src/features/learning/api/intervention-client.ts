import { request } from './learning-request';

export type InterventionStatus='active'|'completed'|'cancelled';
export interface InterventionEvidence{
  evidenceCount:number;
  correct:number;
  accuracy:number|null;
  measuredAt?:string|null;
}
export interface SchoolIntervention{
  id:string;
  schoolId:string;
  classId:string;
  studentId:string;
  studentName?:string;
  pathId:string;
  subjectId:string;
  skillId:string;
  skillName?:string;
  actionType:'study_plan';
  studyPlanId:string;
  status:InterventionStatus;
  assignedBy:string;
  followUpAt:string|null;
  remediationThreshold:number|null;
  minimumEvidence:number;
  baseline:InterventionEvidence;
  outcome?:InterventionEvidence|null;
  createdAt:string;
  updatedAt:string;
}
export interface InterventionPage{items:SchoolIntervention[];page:number;limit:number;hasMore:boolean}
export interface InterventionOutcome{
  intervention:SchoolIntervention;
  confidence:'insufficient'|'measured';
  delta?:number;
  thresholdMet?:boolean;
}
export interface InterventionCreateInput{
  schoolId:string;
  classId:string;
  studentId:string;
  pathId:string;
  subjectId:string;
  skillId:string;
  followUpAt:string|null;
  remediationThreshold:number|null;
  minimumEvidence:number;
}
export interface InterventionScheduleSlot {slotId:string;assignmentId:string;start:string;end:string;capacity:number}
export interface InterventionScheduleInput {schoolId:string;classId:string;pathId:string;subjectId:string;skillId:string;windowStart:string;windowEnd:string;interventionIds:string[];slots:InterventionScheduleSlot[]}
export interface InterventionScheduleResult {previewOnly:true;availabilitySource:'staff_supplied_unconfirmed';conflictScope:'recorded_same_school_remedial_only';sessions:Array<{slotId:string;assignmentId:string;teacherId:string;start:string;end:string;interventionIds:string[]}>;deferred:Array<{interventionId:string;reason:string}>}
export interface InterventionScheduleOption {assignmentId:string;teacherId:string;teacherName:string}
export const interventionClient={
 scheduleOptions(input:Pick<InterventionScheduleInput,'schoolId'|'classId'|'pathId'|'subjectId'|'skillId'>,signal?:AbortSignal){return request<{options:InterventionScheduleOption[];hasMore:boolean}>('/api/v1/interventions/staff/schedule-options?'+new URLSearchParams(input),{signal,cache:'no-store'})},
 schedulePreview(input:InterventionScheduleInput,csrfToken:string,signal?:AbortSignal){return request<InterventionScheduleResult>('/api/v1/interventions/staff/schedule-preview',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify(input),signal,cache:'no-store'})},
  staff(schoolId:string,classId:string,status:InterventionStatus='active',page=1,limit=50,signal?:AbortSignal){
    const p=new URLSearchParams({schoolId,status,page:String(page),limit:String(limit)});
    if(classId)p.set('classId',classId);
    return request<InterventionPage>(`/api/v1/interventions/staff?${p.toString()}`,{signal});
  },
  create(input:InterventionCreateInput,csrfToken:string){
    return request<{intervention:SchoolIntervention}>('/api/v1/interventions/staff',{
      method:'POST',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
      body:JSON.stringify(input),
    });
  },
  patch(row:SchoolIntervention,patch:{status:InterventionStatus;followUpAt:string|null;remediationThreshold:number|null;minimumEvidence:number},csrfToken:string){
    return request<{intervention:SchoolIntervention}>(`/api/v1/interventions/staff/${encodeURIComponent(row.id)}`,{
      method:'PATCH',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
      body:JSON.stringify({expectedUpdatedAt:row.updatedAt,...patch}),
    });
  },
  measure(row:SchoolIntervention,csrfToken:string){
    return request<{outcome:InterventionOutcome}>(`/api/v1/interventions/staff/${encodeURIComponent(row.id)}/measure`,{
      method:'POST',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
      body:JSON.stringify({expectedUpdatedAt:row.updatedAt}),
    });
  },
  mine(status:InterventionStatus='active',page=1,limit=20,signal?:AbortSignal){
    const p=new URLSearchParams({status,page:String(page),limit:String(limit)});
    return request<InterventionPage>(`/api/v1/interventions/mine?${p.toString()}`,{signal});
  },
};
