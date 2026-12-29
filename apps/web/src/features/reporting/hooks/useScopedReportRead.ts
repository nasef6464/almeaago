import {useEffect,useState} from 'react';
import {reportingClient} from '../api/reporting-client';
import type {ReportingOverview,ReportingQuery,ReportingResultPage} from '../api/reporting-types';

type ReportRead = {
 key:string;
 overview:ReportingOverview|null;
 results:ReportingResultPage|null;
 detailUnavailable:boolean;
 busy:boolean;
 error:string;
};

// Fetch only data granted by the server's exact current scope.
export function useScopedReportRead(reportKey:string,query:ReportingQuery,setError:(value:string)=>void){
 const[reportRead,setReportRead]=useState<ReportRead>({key:'',overview:null,results:null,detailUnavailable:false,busy:false,error:''});
 useEffect(()=>{
  if(!reportKey)return;
  const controller=new AbortController();
  setError('');
  setReportRead({key:reportKey,overview:null,results:null,detailUnavailable:false,busy:true,error:''});
  reportingClient.overview(query,controller.signal)
   .then(async o=>{
    if(controller.signal.aborted)return;
    // Render the permitted summary first. Never ask for detail without scope permission.
    const read={key:reportKey,overview:o,results:null,detailUnavailable:false,busy:false,error:''};
    setReportRead(read);
    if(!o.scope.canDetail)return;
    try{
     const r=await reportingClient.results(query,1,20,controller.signal);
     if(!controller.signal.aborted)setReportRead({...read,results:r});
    }catch{
     // Detail remains independently authorized by the server; a failed read must not erase the summary.
     if(!controller.signal.aborted)setReportRead({...read,detailUnavailable:true});
    }
   })
   .catch(e=>{if(!controller.signal.aborted)setReportRead({key:reportKey,overview:null,results:null,detailUnavailable:false,busy:false,error:e instanceof Error?e.message:'تعذر تحميل التقارير'})});
  return()=>controller.abort();
 },[query,reportKey,setError]);
 return reportRead.key===reportKey&&reportKey?reportRead:null;
}
