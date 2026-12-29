import { apiFetch } from '../../../../shared/api/http';
import { useEffect, useState } from 'react';
import { mapAssessmentSummary, type AssessmentSummaryPayload } from '../supervisorTestsManagerLogic';
import type { SupervisorTestsScope } from './supervisorTestsTypes';
import type { SupervisorUiState } from './useSupervisorUiState';
import type { SupervisorComposeState } from './useSupervisorComposeState';
import type { AssessmentItem } from './supervisorTestsTypes';

export type SupervisorTestsTabFilter = 'all' | 'drill' | 'test' | 'mock';
export type SupervisorTestsStatusFilter = 'all'|'approved'|'rejected'|'draft'|'pending_review'|'archived';
export type SupervisorTestsDataState = ReturnType<typeof useSupervisorTestsDataState>;
export function useSupervisorTestsDataState(scope: SupervisorTestsScope, ui: SupervisorUiState, _compose: SupervisorComposeState) {
 const {schoolId,roleMode}=scope;
 const {reloadTick}=ui;
 const [tabFilter,setTabFilter]=useState<SupervisorTestsTabFilter>('all');
 const [pathFilter,setPathFilter]=useState('all');
 const [subjectFilter,setSubjectFilter]=useState('all');
 const [classFilter,setClassFilter]=useState('all');
 const [statusFilter,setStatusFilter]=useState<SupervisorTestsStatusFilter>('all');
 const [searchQuery,setSearchQuery]=useState('');
 const [search,setSearch]=useState('');
 const [viewMode,setViewMode]=useState<'cards'|'table'>('cards');
 const [retry,setRetry]=useState(0);
 useEffect(()=>{const timer=setTimeout(()=>setSearch(searchQuery.trim()),300);return()=>clearTimeout(timer);},[searchQuery]);
 const key=JSON.stringify([schoolId,roleMode,tabFilter,pathFilter,subjectFilter,classFilter,statusFilter,search,reloadTick,retry]);
 const [pageState,setPageState]=useState({key:'',page:1});
 const page=pageState.key===key?pageState.page:1;
 const [data,setData]=useState<{key:string;page:number;items:AssessmentItem[];hasMore:boolean;error:string}>();
 const current=data?.key===key&&data.page===page?data:undefined;
 const assessments=current?.items??[];
 const loading=Boolean(schoolId)&&!current;
 const error=current?.error??'';
 useEffect(()=>{
  if(!schoolId)return;
  const controller=new AbortController();
  const params=new URLSearchParams({page:String(page),limit:'25',schoolId});
  if(tabFilter==='mock')params.set('kind','mock');
  if(tabFilter==='test'||tabFilter==='drill'){params.set('kind','normal');params.set('normalMode',tabFilter==='drill'?'practice':'exam');}
  if(pathFilter!=='all')params.set('pathId',pathFilter);
  if(subjectFilter!=='all')params.set('subjectId',subjectFilter);
  if(classFilter!=='all')params.set('classId',classFilter);
  if(statusFilter!=='all')params.set('workflowStatus',statusFilter);
  if(search)params.set('search',search);
  apiFetch('/api/v1/assessments?'+params,{credentials:'include',headers:{Accept:'application/json'},signal:controller.signal})
   .then(async res=>{if(!res.ok)throw new Error('تعذر تحميل قائمة الاختبارات');return res.json() as Promise<{items?:AssessmentSummaryPayload[];hasMore?:boolean}>;})
   .then(res=>{if(!controller.signal.aborted)setData({key,page,items:(res.items??[]).map(mapAssessmentSummary),hasMore:res.hasMore===true,error:''});})
   .catch(err=>{if(!controller.signal.aborted)setData({key,page,items:[],hasMore:false,error:err instanceof Error?err.message:'تعذر تحميل الاختبارات'});});
  return()=>controller.abort();
 },[key,page,schoolId,tabFilter,pathFilter,subjectFilter,classFilter,statusFilter,search]);
 const resetFilters=()=>{setTabFilter('all');setPathFilter('all');setSubjectFilter('all');setClassFilter('all');setStatusFilter('all');setSearchQuery('');};
 const hasActiveFilters=tabFilter!=='all'||pathFilter!=='all'||subjectFilter!=='all'||classFilter!=='all'||statusFilter!=='all'||Boolean(searchQuery.trim());
 return {assessments,filtered:assessments,loading,error,tabFilter,setTabFilter,pathFilter,setPathFilter,subjectFilter,setSubjectFilter,classFilter,setClassFilter,statusFilter,setStatusFilter,searchQuery,setSearchQuery,viewMode,setViewMode,resetFilters,hasActiveFilters,page,hasMore:current?.hasMore??false,setPage:(next:number)=>setPageState({key,page:next}),retryList:()=>setRetry(v=>v+1)};
}
