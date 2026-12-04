import type{IndependentGoalMeasurement,PublishedGoalSupplyPage,ReportingOverview,ReportingQuery,ReportingResultPage,SchoolMeasurementOverview,TrainerOverview}from'./reporting-types';

const BASE=(import.meta.env.VITE_API_BASE_URL??'').replace(/\/$/,'');
function qs(query:ReportingQuery&{page?:number;limit?:number}={}){
  const params=new URLSearchParams();
  Object.entries(query).forEach(([key,value])=>{if(value!==undefined&&value!==null&&value!=='')params.set(key,String(value))});
  const raw=params.toString();return raw?'?'+raw:'';
}
async function request<T>(path:string,signal?:AbortSignal,missing?:T):Promise<T>{
  const response=await fetch(BASE+path,{credentials:'include',headers:{Accept:'application/json'},signal});
  if(response.status===404&&missing!==undefined)return missing;
  if(!response.ok){const body=await response.json().catch(()=>({message:'تعذر تحميل التقرير'}));throw new Error(body.message||'تعذر تحميل التقرير')}
  return response.json() as Promise<T>;
}
export const reportingClient={
  publishedGoalSupply: (page: number, signal?: AbortSignal) =>
    request<PublishedGoalSupplyPage | null>('/api/v1/reports/published-goal-supply'+qs({page}), signal, null),
  independentGoalMeasurement: (signal?: AbortSignal) =>
    request<IndependentGoalMeasurement>('/api/v1/reports/independent-goal-measurement', signal, {status: 'disabled'}),
  schoolMeasurement: (signal?: AbortSignal) =>
    request<SchoolMeasurementOverview>('/api/v1/reports/school-measurement', signal, {status: 'disabled'}),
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
  async exportCsv(query:ReportingQuery={}){
    const response=await fetch(BASE+'/api/v1/reports/results.csv'+qs(query),{credentials:'include',headers:{Accept:'text/csv'}});
    if(!response.ok){const body=await response.json().catch(()=>({message:'تعذر تصدير التقرير'}));throw new Error(body.message||'تعذر تصدير التقرير')}
    return response.blob();
  },
};
