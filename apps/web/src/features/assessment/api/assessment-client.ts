import { apiFetch } from '../../../shared/api/http';
import type {AssessmentDetail,AssessmentFilters,AssessmentPage,AssessmentSummary,AssessmentWorkflowStatus,AssessmentWriteInput,QuestionPage,ATAPreviewInput,ATAPreview,TeacherWorksheet} from './assessment-types';
type ErrorBody={message?:string;error?:{message?:string};assessment?:AssessmentDetail;authorNotified?:boolean};
type UnknownRecord=Record<string,unknown>;
function asRecord(value:unknown):UnknownRecord{return value!==null&&typeof value==='object'?value as UnknownRecord:{}}
function asRecords(value:unknown):UnknownRecord[]{return Array.isArray(value)?value.map(asRecord):[]}
function normalizeSummary(value:unknown):AssessmentSummary{
  const x=asRecord(value);
  return {
    id:(x.id??x.ID??'') as string,
    schoolDraftSchoolId:x.schoolDraftSchoolId as string|undefined,
    code:(x.code??x.Code??'') as string,
    title:(x.title??x.Title??'') as string,
    pathId:(x.pathId??x.PathID??'') as string,
    subjectId:(x.subjectId??x.SubjectID??'') as string,
    kind:(x.kind??x.Kind??'normal') as AssessmentSummary['kind'],
    ...(typeof x.mockCategory==='string' ? {mockCategory: x.mockCategory} : {}),
    normalMode:(x.normalMode??x.NormalMode??'') as AssessmentSummary['normalMode'],
    subjectPlacement:x.subjectPlacement as AssessmentSummary['subjectPlacement'],
    workflowStatus:(x.workflowStatus??x.WorkflowStatus??'draft') as AssessmentWorkflowStatus,
    ownerType:(x.ownerType??x.OwnerType??'platform') as AssessmentSummary['ownerType'],
    revision:Number(x.revision??x.Revision??0),
    currentVersion:Number(x.currentVersion??x.CurrentVersion??1),
    isPublished:Boolean(x.isPublished??x.IsPublished??false),
    isVisible:typeof x.isVisible==='boolean'?x.isVisible:typeof x.IsVisible==='boolean'?x.IsVisible:undefined,
    placementCount:typeof (x.placementCount??x.PlacementCount)==='number'?Number(x.placementCount??x.PlacementCount):undefined,
    updatedAt:(x.updatedAt??x.UpdatedAt??'') as string,
  };
}
function normalizeDetail(value:unknown):AssessmentDetail{
  const raw=asRecord(value);
  const a=asRecord(raw.assessment||raw.Assessment||raw);
  const v=asRecord(a.version||a.Version);
  const sections=asRecords(a.sections||a.Sections).map((sec)=>({
    id:(sec.id??sec.ID??'') as string,
    title:(sec.title??sec.Title??'') as string,
    subjectId:(sec.subjectId??sec.SubjectID??'') as string,
    sortOrder:Number(sec.sortOrder??sec.SortOrder??0),
    timeLimitSeconds:(sec.timeLimitSeconds??sec.TimeLimitSeconds??null) as number|null,
    domain:(sec.domain??sec.Domain??'') as string,
    strictLock:Boolean(sec.strictLock??sec.StrictLock??false),
  }));
  const questions=asRecords(a.questions||a.Questions).map((q)=>({
    questionId:(q.questionId??q.QuestionID??'') as string,
    questionVersion:Number(q.questionVersion??q.QuestionVersion??1),
    sectionId:(q.sectionId??q.SectionID??'') as string,
    sortOrder:Number(q.sortOrder??q.SortOrder??0),
    points:Number(q.points??q.Points??1),
  }));
  return {
    id:(a.id??a.ID??'') as string,
    ...(typeof a.schoolDraftSchoolId === 'string' ? { schoolDraftSchoolId: a.schoolDraftSchoolId } : {}),
    code:(a.code??a.Code??'') as string,
    title:(a.title??a.Title??v.title??v.Title??'') as string,
    pathId:(a.pathId??a.PathID??v.pathId??v.PathID??'') as string,
    subjectId:(a.subjectId??a.SubjectID??v.subjectId??v.SubjectID??'') as string,
    ...(typeof v.mockCategory==='string' ? {mockCategory: v.mockCategory} : {}),
    kind:(a.kind??a.Kind??v.kind??v.Kind??'normal') as AssessmentSummary['kind'],
    workflowStatus:(a.workflowStatus??a.WorkflowStatus??'draft') as AssessmentWorkflowStatus,
    ownerType:(a.ownerType??a.OwnerType??'platform') as AssessmentSummary['ownerType'],
    ownerUserId:(a.ownerUserId??a.OwnerUserID??'') as string,
    ownerSchoolId:(a.ownerSchoolId??a.OwnerSchoolID??'') as string,
    assignedTeacherId:(a.assignedTeacherId??a.AssignedTeacherID??'') as string,
    reviewerNotes:(a.reviewerNotes??a.ReviewerNotes??'') as string,
    isVisible:Boolean(a.isVisible??a.IsVisible??false),
    isPublished:Boolean(a.isPublished??a.IsPublished??false),
    revision:Number(a.revision??a.Revision??0),
    currentVersion:Number(a.currentVersion??a.CurrentVersion??1),
    updatedAt:(a.updatedAt??a.UpdatedAt??'') as string,
    version:v as unknown as AssessmentDetail['version'],
    sections,
    questions,
  };
}
export class AssessmentHttpError extends Error {
  readonly status:number;
  readonly body?:ErrorBody;
  constructor(status:number,message:string,body?:ErrorBody){super(message);this.name='AssessmentHttpError';this.status=status;this.body=body}
}
async function request<T>(path:string,init:RequestInit={}):Promise<T>{const r=await apiFetch(path,{...init,credentials:'include',headers:{Accept:'application/json',...init.headers}});if(!r.ok){let b:ErrorBody={};try{b=await r.json() as ErrorBody}catch{}throw new AssessmentHttpError(r.status,b.error?.message||b.message||'تعذر تنفيذ الطلب الآن.',b)}return await r.json() as T}
function qs(f:AssessmentFilters){const p=new URLSearchParams();p.set('page',String(f.page||1));p.set('limit',String(f.limit||50));if(f.pathId)p.set('pathId',f.pathId);if(f.subjectId)p.set('subjectId',f.subjectId);if(f.classId)p.set('classId',f.classId);if(f.schoolId)p.set('schoolId',f.schoolId);if(f.ownedByMe)p.set('ownedByMe','true');if(f.workflowStatus)p.set('workflowStatus',f.workflowStatus);if(f.kind)p.set('kind',f.kind);if(f.mockCategory)p.set('mockCategory',f.mockCategory);if(f.normalMode)p.set('normalMode',f.normalMode);if(f.search)p.set('search',f.search);return p.toString()}
export const assessmentClient={
 teacherWorksheet:(id:string,revision:number,key:boolean,signal?:AbortSignal)=>request<{worksheet:TeacherWorksheet}>(`/api/v1/assessments/${encodeURIComponent(id)}/worksheet?expectedRevision=${revision}${key?"&answerKey=true":""}`,{signal,cache:"no-store"}),
 ataPreview:(input:ATAPreviewInput,csrf:string,signal?:AbortSignal)=>request<ATAPreview>('/api/v1/assessments/ata-preview',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(input),signal}),
 list:async(f:AssessmentFilters,s?:AbortSignal):Promise<AssessmentPage>=>{
   const raw=asRecord(await request<unknown>(`/api/v1/assessments?${qs(f)}`,{signal:s,cache:'no-store'}));
   // An older server may ignore the filter. Never show that broader list as personal.
   if(f.ownedByMe && raw.ownedByMe !== true) throw new Error('تعذر تأكيد نطاق الاختبارات الشخصية.');
   return {
     items:asRecords(raw.items||raw.Items).map(normalizeSummary),
     page:Number(raw.page??raw.Page??1),
     limit:Number(raw.limit??raw.Limit??50),
     hasMore:Boolean(raw.hasMore??raw.HasMore??false),
   };
 },
 get:async(id:string,s?:AbortSignal):Promise<{assessment:AssessmentDetail}>=>{
   const raw=await request<unknown>(`/api/v1/assessments/${encodeURIComponent(id)}`,{signal:s,cache:'no-store'});
   return {assessment:normalizeDetail(raw)};
 },
 create:(input:AssessmentWriteInput,csrf:string)=>request<{assessment:AssessmentDetail}>('/api/v1/assessments',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(input)}),
 update:(id:string,input:AssessmentWriteInput,csrf:string)=>request<{assessment:AssessmentDetail}>(`/api/v1/assessments/${encodeURIComponent(id)}`,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(input)}),
 workflow:(id:string,expectedRevision:number,status:AssessmentWorkflowStatus,reviewerNotes:string,csrf:string)=>request<{assessment:AssessmentDetail;authorNotified?:boolean}>(`/api/v1/assessments/${encodeURIComponent(id)}/workflow`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({expectedRevision,status,reviewerNotes})}),
 resendRejectionNotification:(id:string,csrf:string)=>request<{assessment:AssessmentDetail;authorNotified?:boolean}>(`/api/v1/assessments/${encodeURIComponent(id)}/workflow/rejection-notification`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:'{}'}),
 schoolPublicationClasses:(id:string,signal?:AbortSignal)=>request<{classes:Array<{id:string;name:string}>}>(`/api/v1/assessments/${encodeURIComponent(id)}/school-publication/classes`,{signal}),
 publishSchoolDraft:(id:string,expectedRevision:number,classIds:string[],csrf:string)=>request<{published:boolean}>(`/api/v1/assessments/${encodeURIComponent(id)}/school-publication`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({expectedRevision,classIds})}),
 publication:(id:string,expectedRevision:number,published:boolean,csrf:string)=>request<{assessment:AssessmentDetail}>(`/api/v1/assessments/${encodeURIComponent(id)}/publication`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({expectedRevision,published})}),
 visibility:(id:string,expectedRevision:number,isVisible:boolean,csrf:string)=>request<{assessment:AssessmentDetail}>(`/api/v1/assessments/${encodeURIComponent(id)}/visibility`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({expectedRevision,isVisible})}),
 deleteAssessment:(id:string,csrf:string)=>request<{deleted:boolean}>(`/api/v1/assessments/${encodeURIComponent(id)}`,{method:'DELETE',headers:{'X-CSRF-Token':csrf}}),
 bulkDelete:(ids:string[],csrf:string)=>request<{deletedIds:string[];blocked:Array<{id:string;reason:string}>}>('/api/v1/assessments/bulk-delete',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({ids})}),
 questions:(pathId:string,subjectId:string,search:string,difficulty?:string,limit=50,s?:AbortSignal,page=1,collectionId?:string,schoolId?:string,skillIds?:string[],surface?:string)=>{const p=new URLSearchParams({page:String(page),limit:String(Math.min(limit,50)),pathId,subjectId,workflowStatus:'approved',picker:'true'});if(collectionId)p.set('collectionId',collectionId);if(surface)p.set('surface',surface);if(schoolId)p.set('schoolId',schoolId);for(const id of skillIds||[])if(id)p.append('skillId',id);if(search)p.set('search',search);if(difficulty&&difficulty!=='all')p.set('difficulty',difficulty);return request<QuestionPage>(`/api/v1/questions?${p}`,{signal:s})}
};
