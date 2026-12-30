import {useEffect,useRef,useState} from 'react';
import {reportingClient} from '../api/reporting-client';
import type {ReportingQuery} from '../api/reporting-types';

type ReportFormat='csv'|'xlsx';
function download(blob:Blob,name:string){
 const url=URL.createObjectURL(blob);
 const anchor=document.createElement('a');anchor.href=url;anchor.download=name;
 document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
}

/** One in-flight export, deliberately fenced to the currently visible scope. */
export function useReportExport(reportKey:string,query:ReportingQuery,canExport:boolean,setError:(error:string)=>void){
 const [state,setState]=useState<{key:string;format:ReportFormat}|null>(null);
 const controller=useRef<AbortController|null>(null);
 const exporting=state!==null&&state.key===reportKey;
 useEffect(()=>()=>{
  const pending=controller.current;
  pending?.abort();controller.current=null;
  if(pending)setState(value=>value?.key===reportKey?null:value);
 },[reportKey]);
 async function exportResults(format:ReportFormat){
  if(!reportKey||!canExport||controller.current)return;
  const ctrl=new AbortController();controller.current=ctrl;
  setState({key:reportKey,format});setError('');
  try{
   const blob=await(format==='csv'?reportingClient.exportCsv(query,ctrl.signal):reportingClient.exportXlsx(query,ctrl.signal));
   if(!ctrl.signal.aborted)download(blob,(query.schoolId?'school-assessment-results':'assessment-results')+'.'+format);
  }catch(error){if(!ctrl.signal.aborted)setError(error instanceof Error?error.message:'تعذر تصدير التقرير')}
  finally{if(controller.current===ctrl){controller.current=null;setState(null)}}
 }
 return {exporting,exportFormat:exporting?state?.format:undefined,exportResults};
}
