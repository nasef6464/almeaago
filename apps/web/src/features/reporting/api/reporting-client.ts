import { apiFetch } from '../../../shared/api/http';
import type{ReportingOverview,ReportingQuery,ReportingResultPage,TrainerOverview,ContentQualityPage,IntelligenceOverview,IntelligenceSkillsPage,IntelligenceSourceSummary,IntelligenceGoalsPage,IntelligenceSchoolsPage}from'./reporting-types';

function qs(query:ReportingQuery&{page?:number;limit?:number;days?:number;source?:string}={}){
  const params=new URLSearchParams();
  Object.entries(query).forEach(([key,value])=>{if(value!==undefined&&value!==null&&value!=='')params.set(key,String(value))});
  const raw=params.toString();return raw?'?'+raw:'';
}
function errorMessageForResponse(status:number,rawMessage:unknown,fallback:string){
  const text=typeof rawMessage==='string'?rawMessage.trim():'';
  if(status===403&&(!text||text==='Forbidden'))return 'ليس لديك صلاحية للوصول إلى تقارير هذا النطاق أو الفصل.';
  return text||fallback;
}
async function request<T>(path:string,signal?:AbortSignal):Promise<T>{
  const response=await apiFetch(path,{credentials:'include',headers:{Accept:'application/json'},signal});
  if(!response.ok){const body=await response.json().catch(()=>({message:''}));throw new Error(errorMessageForResponse(response.status,body.message,'تعذر تحميل التقرير'))}
  return response.json() as Promise<T>;
}
const XLSX_MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
async function exportReport(format:'csv'|'xlsx',query:ReportingQuery,signal?:AbortSignal){
  const mime=format==='xlsx'?XLSX_MIME:'text/csv';
  const response=await apiFetch('/api/v1/reports/results.'+format+qs(query),{credentials:'include',headers:{Accept:mime},signal},{timeoutMs:120_000});
  if(!response.ok){
    const body=await response.json().catch(()=>({message:''}));
    if(response.status===413)throw new Error('يتجاوز التقرير حد التصدير المباشر؛ ضيّق الفترة أو الفلاتر ثم أعد المحاولة.');
    if(response.status===422)throw new Error('يحتوي التقرير على نص لا يمكن نقله إلى Excel دون تغيير؛ استخدم CSV أو راجع إدارة المنصة.');
    throw new Error(errorMessageForResponse(response.status,body.message,'تعذر تصدير التقرير'));
  }
  if(format==='xlsx'&&response.headers.get('Content-Type')?.split(';')[0].trim()!==XLSX_MIME)throw new Error('لم يصل ملف Excel صالح. أعد المحاولة.');
  return response.blob();
}

export const reportingClient={
  intelligenceGoals:(pathId:string,subjectId:string,page:number,signal?:AbortSignal)=>request<IntelligenceGoalsPage>('/api/v1/reports/intelligence/goals'+qs({pathId,subjectId,page,limit:20}),signal),
  intelligenceSchools:(pathId:string,subjectId:string,days:number,page:number,signal?:AbortSignal)=>request<IntelligenceSchoolsPage>('/api/v1/reports/intelligence/schools'+qs({pathId,subjectId,days,page,limit:20}),signal),
  intelligenceSkills:(pathId:string,subjectId:string,source:IntelligenceSourceSummary['source'],days:number,page:number,signal?:AbortSignal)=>request<IntelligenceSkillsPage>('/api/v1/reports/intelligence/skills'+qs({pathId,subjectId,source,days,page,limit:50}),signal),
  intelligenceOverview:(pathId:string,subjectId:string,days:number,signal?:AbortSignal)=>request<IntelligenceOverview>('/api/v1/reports/intelligence/overview'+qs({pathId,subjectId,days}),signal),
  contentQuality:(pathId:string,subjectId:string,page=1,signal?:AbortSignal)=>request<ContentQualityPage>('/api/v1/reports/content-quality'+qs({pathId,subjectId,page,limit:50}),signal),
  overview:(query:ReportingQuery={},signal?:AbortSignal)=>request<ReportingOverview>('/api/v1/reports/overview'+qs(query),signal),
  async trainerOverview(signal?:AbortSignal):Promise<TrainerOverview>{
    const raw=await request<Record<string,unknown>>('/api/v1/reports/trainer-overview',signal);
    const rawCourses=(raw?.courses??{}) as Record<string,unknown>;
    const rawRevenue=(raw?.revenue??null) as Record<string,unknown>|null;
    const enrolled=Number(raw?.enrolledStudents??raw?.activeStudents??raw?.enrollments??0);
    const attempts=Number(raw?.quizAttempts??raw?.attemptCount??0);
    const avgRaw=raw?.averageQuizScore??raw?.avgScore??null;
    const compRaw=raw?.completionRate??null;
    return {
      trainerId:String(raw?.trainerId??''),
      courses:{
        total:Number(rawCourses.total??0),
        published:Number(rawCourses.approved??rawCourses.published??0),
        draft:Number(rawCourses.draft??0),
        pendingReview:Number(rawCourses.pendingReview??0),
      },
      enrollments:Number(raw?.enrollments??enrolled),
      activeStudents:Number(raw?.activeStudents??enrolled),
      completionRate:compRaw===null||compRaw===undefined?null:Number(compRaw),
      completedLessons:Number(raw?.completedLessons??0),
      avgScore:avgRaw===null||avgRaw===undefined?null:Number(avgRaw),
      attemptCount:attempts,
      skills:Array.isArray(raw?.skills)?raw.skills:[],
      revenue:rawRevenue
        ? {
            available:Boolean(rawRevenue.available),
            amountMinor:rawRevenue.amountMinor===null||rawRevenue.amountMinor===undefined?null:Number(rawRevenue.amountMinor),
            currency:typeof rawRevenue.currency==='string'?rawRevenue.currency:undefined,
            reason:String(rawRevenue.reason??''),
          }
        : {available:false,amountMinor:null,reason:'مستحقات المدربين غير مفعلة لهذا الحساب.'},
    };
  },
  results:(query:ReportingQuery={},page=1,limit=20,signal?:AbortSignal)=>request<ReportingResultPage>('/api/v1/reports/results'+qs({...query,page,limit}),signal),
  exportCsv:(query:ReportingQuery={},signal?:AbortSignal)=>exportReport('csv',query,signal),
  exportXlsx:(query:ReportingQuery={},signal?:AbortSignal)=>exportReport('xlsx',query,signal),
};
