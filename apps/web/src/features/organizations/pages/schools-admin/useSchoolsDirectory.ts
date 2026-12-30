import { useEffect, useState } from 'react';
import { schoolPortfolioClient, type PortfolioReadiness, type SchoolPortfolioPage, type SchoolPortfolioSummary } from '../../api/school-portfolio-client';
import {validatePortfolioPage,validatePortfolioSummary} from './schoolPortfolioValidation';

export type SchoolsDirectoryState = ReturnType<typeof useSchoolsDirectory>;
type Read<T>={revision:number;data:T|null;error:boolean};

export function useSchoolsDirectory() {
  const [query,setQuery]=useState({search:'',readiness:'all' as PortfolioReadiness,page:1,revision:0,delay:0});
  const [showArchived,setShowArchivedState]=useState(false);
  const [pageResult,setPageResult]=useState<Read<SchoolPortfolioPage>|null>(null);
  const [summaryRevision,setSummaryRevision]=useState(0);
  const [summaryResult,setSummaryResult]=useState<Read<SchoolPortfolioSummary>|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [notice,setNotice]=useState<string|null>(null);

  const searchTooLong=new TextEncoder().encode(query.search.trim()).length>120;
  useEffect(()=>{
    if(showArchived||searchTooLong)return;
    const ctrl=new AbortController();
    const timer=setTimeout(()=>{
      if(ctrl.signal.aborted)return;
      void schoolPortfolioClient.schoolPortfolio(query.search,query.readiness,query.page,ctrl.signal).then(value=>{
        if(!ctrl.signal.aborted)setPageResult({revision:query.revision,data:validatePortfolioPage(value,query.page,query.readiness),error:false});
      }).catch(()=>{if(!ctrl.signal.aborted)setPageResult({revision:query.revision,data:null,error:true})});
    },query.delay);
    return()=>{clearTimeout(timer);ctrl.abort()};
  },[query,showArchived,searchTooLong]);

  useEffect(()=>{
    const ctrl=new AbortController();
    queueMicrotask(()=>{
      if(ctrl.signal.aborted)return;
      void schoolPortfolioClient.schoolPortfolioSummary(ctrl.signal).then(value=>{
        if(!ctrl.signal.aborted)setSummaryResult({revision:summaryRevision,data:validatePortfolioSummary(value),error:false});
      }).catch(()=>{if(!ctrl.signal.aborted)setSummaryResult({revision:summaryRevision,data:null,error:true})});
    });
    return()=>ctrl.abort();
  },[summaryRevision]);

  // Request-generation keys prevent A→B→A from displaying an older A response.
  const currentPage=pageResult?.revision===query.revision?pageResult:null;
  const currentSummary=summaryResult?.revision===summaryRevision?summaryResult:null;
  const loading=!showArchived&&!searchTooLong&&!currentPage;
  const summaryLoading=!currentSummary;
  const pageError=searchTooLong||Boolean(currentPage?.error);
  const summaryError=Boolean(currentSummary?.error);
  const filteredSchools=currentPage?.data?.schools??[];
  const portfolioSummary=currentSummary?.data??null;

  function setSearch(search:string){setQuery(prev=>({...prev,search,page:1,revision:prev.revision+1,delay:300}))}
  function setStatusFilter(readiness:PortfolioReadiness){setQuery(prev=>({...prev,readiness,page:1,revision:prev.revision+1,delay:0}))}
  function setShowArchived(value:boolean){setShowArchivedState(value);setQuery(prev=>({...prev,page:1,revision:prev.revision+1,delay:0}))}
  function retryPage(){setQuery(prev=>({...prev,revision:prev.revision+1,delay:0}))}
  function retrySummary(){setSummaryRevision(prev=>prev+1)}
  function refreshPortfolio(){retryPage();retrySummary()}
  function loadSchools(){setQuery(prev=>({...prev,page:1,revision:prev.revision+1,delay:0}));retrySummary()}
  function nextPage(){if(currentPage?.data?.hasMore)setQuery(prev=>prev.revision===query.revision?({...prev,page:prev.page+1,revision:prev.revision+1,delay:0}):prev)}
  function previousPage(){if(query.page>1)setQuery(prev=>prev.revision===query.revision?({...prev,page:Math.max(1,prev.page-1),revision:prev.revision+1,delay:0}):prev)}

  return {loading,error,setError,notice,setNotice,search:query.search,setSearch,statusFilter:query.readiness,setStatusFilter,
    loadSchools,refreshPortfolio,filteredSchools,portfolioSummary,summaryLoading,summaryError,retrySummary,pageError,searchTooLong,retryPage,
    page:query.page,hasMore:currentPage?.data?.hasMore??false,nextPage,previousPage,showArchived,setShowArchived};
}
