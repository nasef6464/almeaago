import { questionBankClient, type CollectionLabel } from '../../../questionbank/api/questionbank-client';
import { useEffect, useMemo, useState } from 'react';
import { assessmentClient } from '../../../assessment/api/assessment-client';
import type { QuestionSummary } from '../../../assessment/api/assessment-types';

interface Scope {
  open:boolean; valid:boolean; pathId:string; subjectId:string; schoolId?:string;
  ownSchoolId?:string; surface: "tests" | "training" | "mocks"; difficulty:string; count:number; onError:(message:string)=>void;
}
export function useSchoolAssessmentPicker(scope:Scope) {
  const {open,valid,pathId,subjectId,schoolId,ownSchoolId,surface,difficulty,count,onError}=scope;
  const [skillSelection,setSkillSelection]=useState<{subjectId:string;ids:string[]}>({subjectId:'',ids:[]});
  const skillIds=useMemo(()=>skillSelection.subjectId===subjectId?skillSelection.ids:[],[skillSelection,subjectId]);
  const bankKey=JSON.stringify([pathId,subjectId,surface]);
  const [bankSelection,setBankSelection]=useState({key:'',id:''});
  const collectionId=bankSelection.key===bankKey?bankSelection.id:'';
  const [bankCatalog,setBankCatalog]=useState<{key:string;items:CollectionLabel[];error:boolean}>();
  const banks=bankCatalog?.key===bankKey?bankCatalog.items:[];
  const bankError=bankCatalog?.key===bankKey&&bankCatalog.error;
  useEffect(()=>{
    if(!open||!valid||!pathId||!subjectId)return;
    const ctrl=new AbortController();
    questionBankClient.collectionCatalog(pathId,subjectId,surface,ctrl.signal)
      .then(res=>{if(!ctrl.signal.aborted)setBankCatalog({key:bankKey,items:res.items||[],error:false});})
      .catch(()=>{if(!ctrl.signal.aborted)setBankCatalog({key:bankKey,items:[],error:true});});
    return()=>ctrl.abort();
  },[open,valid,bankKey,pathId,subjectId,surface]);
  const [search,setSearch]=useState('');
  const [debouncedSearch,setDebouncedSearch]=useState('');
  useEffect(()=>{const id=setTimeout(()=>setDebouncedSearch(search.trim()),300);return()=>clearTimeout(id);},[search]);
  const filterKey=JSON.stringify([open,valid,pathId,subjectId,schoolId,ownSchoolId,surface,collectionId,difficulty,count,skillIds,debouncedSearch]);
  const [pageState,setPageState]=useState({key:'',page:1});
  const page=pageState.key===filterKey?pageState.page:1;
  const [selection,setSelection]=useState<{key:string;items:QuestionSummary[]}>({key:'',items:[]});
  const [loaded,setLoaded]=useState<{key:string;page:number;items:QuestionSummary[];hasMore:boolean}|null>(null);
  const current=loaded?.key===filterKey&&loaded.page===page?loaded:null;
  const [failure,setFailure]=useState('');
  const pendingSearch=search.trim()!==debouncedSearch;
  const selected=!pendingSearch&&selection.key===filterKey?selection.items:[];
  const items=pendingSearch?[]:current?.items||[];
  const loading=open&&valid&&Boolean(pathId)&&Boolean(subjectId)&&(pendingSearch||(!current&&failure!==filterKey+':'+page));
  useEffect(()=>{
    if(!open||!valid||!pathId||!subjectId) return;
    const controller=new AbortController();
    onError('');
    setFailure('');
    assessmentClient.questions(pathId,subjectId,debouncedSearch,difficulty==='all'?undefined:difficulty,50,controller.signal,page,collectionId||undefined,schoolId,skillIds,surface)
      .then(result=>{
        if(controller.signal.aborted)return;
        const rows=(result.items||[]).filter(q=>!ownSchoolId||q.ownerType!=='school'||q.ownerId===ownSchoolId);
        setLoaded({key:filterKey,page,items:rows,hasMore:result.hasMore});
        // Automatically select the target on the first result only. Later pages
        // preserve the explicit selection; filters start a fresh, coherent set.
        setSelection(prev=>prev.key===filterKey?prev:{key:filterKey,items:rows.slice(0,count)});
      }).catch(err=>{
        if(controller.signal.aborted)return;
        setFailure(filterKey+':'+page);
        onError(err instanceof Error?err.message:'تعذر تحميل الأسئلة المعتمدة.');
      });
    return()=>controller.abort();
  },[filterKey,page,open,valid,pathId,subjectId,schoolId,ownSchoolId,surface,collectionId,difficulty,count,debouncedSearch,skillIds,onError]);
  function toggleSkill(id:string) {
    setSkillSelection(prev=>{
      const ids=prev.subjectId===subjectId?prev.ids:[];
      return {subjectId,ids:ids.includes(id)?ids.filter(x=>x!==id):ids.length<20?[...ids,id]:ids};
    });
  }
  function toggleQuestion(q:QuestionSummary) {
    setSelection(prev=>{
      const rows=prev.key===filterKey?prev.items:[];
      return {key:filterKey,items:rows.some(x=>x.id===q.id)?rows.filter(x=>x.id!==q.id):[...rows,q]};
    });
  }
  return {skillIds,toggleSkill,setSkillSelection,banks,bankError,collectionId,setCollectionId:(id:string)=>setBankSelection({key:bankKey,id}),search,setSearch,page,hasMore:current?.hasMore||false,
    setPage:(p:number)=>setPageState({key:filterKey,page:p}),items,selected,toggleQuestion,
    clearSelection:()=>setSelection({key:filterKey,items:[]}),loading};
}
