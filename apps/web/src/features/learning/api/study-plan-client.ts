import { request } from './learning-request';

export type StudyPlanStatus='active'|'archived';
export type StudyPlanWeekday='saturday'|'sunday'|'monday'|'tuesday'|'wednesday'|'thursday'|'friday';
export type StudyPlanItemType='lesson'|'assessment'|'resource';
export type StudyPlanPhase='foundation'|'practice'|'review';

export interface StudyPlanSummary{
  id:string;
  studentId:string;
  name:string;
  pathId:string;
  startDate:string;
  endDate:string;
  skipCompletedQuizzes:boolean;
  dailyMinutes:number;
  preferredStartTime:string;
  status:StudyPlanStatus;
  itemCount:number;
  createdAt:string;
  updatedAt:string;
}
export interface StudyPlanItem{
  id:string;
  subjectId:string;
  itemType:StudyPlanItemType;
  lessonId:string;
  courseId:string;
  libraryItemId:string;
  assessmentPlacementId:string;
  scheduledDate:string;
  scheduledTime:string;
  durationMinutes:number;
  phase:StudyPlanPhase;
  sortOrder:number;
  title:string;
  externalUrl:string;
  completed:boolean;
  available:boolean;
  assessmentSlot:string;
}
export interface StudyPlan extends StudyPlanSummary{
  subjectIds:string[];
  courseIds:string[];
  offDays:StudyPlanWeekday[];
  items:StudyPlanItem[];
}
export interface StudyPlanPage{items:StudyPlanSummary[];page:number;limit:number;hasMore:boolean}
export interface StudyPlanWrite{
  name:string;
  pathId:string;
  subjectIds:string[];
  courseIds:string[];
  startDate:string;
  endDate:string;
  skipCompletedQuizzes:boolean;
  offDays:StudyPlanWeekday[];
  dailyMinutes:number;
  preferredStartTime:string;
  status:StudyPlanStatus;
}

export interface StudyPlanPreviewItem {placementId:string;assessmentVersion:number;title:string;subjectId:string;date?:string;time?:string;durationMinutes:number;reason?:string}
export interface StudyPlanPreview {previewOnly:true;scope:'assessment_only';rankingPolicy:'equal_activity_priority_v1';candidateLimit:number;omittedUntimed:number;omittedUnavailable:number;omittedDuplicate:number;totalMinutes:number;scheduled:StudyPlanPreviewItem[];deferred:StudyPlanPreviewItem[]}

function normalizeStudyPlanResponse({plan}: {plan: StudyPlan}) {
  return {plan: {
    ...plan,
    subjectIds: plan.subjectIds ?? [],
    courseIds: plan.courseIds ?? [],
    offDays: plan.offDays ?? [],
    items: plan.items ?? [],
  }};
}

export const studyPlanClient={
  list(pathId:string,status:StudyPlanStatus='active',page=1,limit=20,signal?:AbortSignal){
    const p=new URLSearchParams({pathId,status,page:String(page),limit:String(limit)});
    return request<StudyPlanPage>(`/api/v1/study-plans?${p.toString()}`,{signal});
  },
  get(id:string,signal?:AbortSignal){
    return request<{plan:StudyPlan}>(`/api/v1/study-plans/${encodeURIComponent(id)}`,{signal}).then(normalizeStudyPlanResponse);
  },
  preview(input:StudyPlanWrite,csrfToken:string,signal?:AbortSignal){
    return request<StudyPlanPreview>('/api/v1/study-plans/preview',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify(input),signal});
  },
  create(input:StudyPlanWrite,csrfToken:string){
    return request<{plan:StudyPlan}>('/api/v1/study-plans',{
      method:'POST',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
      body:JSON.stringify(input),
    }).then(normalizeStudyPlanResponse);
  },
  update(plan:StudyPlan,input:StudyPlanWrite,csrfToken:string){
    return request<{plan:StudyPlan}>(`/api/v1/study-plans/${encodeURIComponent(plan.id)}`,{
      method:'PATCH',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
      body:JSON.stringify({expectedUpdatedAt:plan.updatedAt,...input}),
    }).then(normalizeStudyPlanResponse);
  },
  delete(id:string,csrfToken:string){
    return request<{success:boolean}>(`/api/v1/study-plans/${encodeURIComponent(id)}`,{
      method:'DELETE',
      headers:{'X-CSRF-Token':csrfToken},
    });
  },
};
