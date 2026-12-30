import { useEffect, useMemo, useState } from 'react';
import { organizationsClient } from '../api/organizations-client';

export type TeacherRosterClass = {id:string;name:string};
export type TeacherRosterStudent = {id:string;name:string;className:string};
type Filters = {scope:string;classId:string;query:string;search:string;page:number;retry:number};
type Result = {key:string;students:TeacherRosterStudent[];total:number;hasMore:boolean;error:boolean};
const EMPTY:TeacherRosterStudent[]=[];
const LIMIT=20;

/** Read one explicit authorized class, one server page, never a school-wide roster. */
export function useScopedStudentPage({actorId,schoolId,classes,requireClassChoice=false}:{
  actorId:string;schoolId:string;classes:TeacherRosterClass[];requireClassChoice?:boolean;
}){
  const scope=JSON.stringify([actorId,schoolId,classes.map(c=>[c.id,c.name]),requireClassChoice]);
  const defaultClassId=requireClassChoice&&classes.length!==1?'':classes[0]?.id||'';
  const defaults=useMemo<Filters>(()=>({scope,classId:defaultClassId,query:'',search:'',page:1,retry:0}),[scope,defaultClassId]);
  const [saved,setSaved]=useState<Filters>(defaults);
  const filters=saved.scope===scope?saved:defaults;
  useEffect(()=>{if(saved.scope!==scope)setSaved(defaults)},[scope,saved.scope,defaults]);
  const update=(fn:(prev:Filters)=>Filters)=>setSaved(prev=>fn(prev.scope===scope?prev:defaults));
  const selectedClass=classes.find(c=>c.id===filters.classId);
  const selectedId=selectedClass?.id||'',selectedName=selectedClass?.name||'';
  const raw=filters.query.trim();
  const tooLong=new TextEncoder().encode(raw).length>120;
  const waiting=raw!==filters.search;
  useEffect(()=>{
    if(!selectedId||tooLong||!waiting)return;
    const timer=setTimeout(()=>{setSaved(prev=>prev.scope===scope&&prev.classId===selectedId&&prev.query.trim()===raw?{...prev,search:raw,page:1,retry:prev.retry+1}:prev)},300);
    return()=>clearTimeout(timer);
  },[scope,selectedId,raw,tooLong,waiting]);
  const enabled=Boolean(actorId&&schoolId&&selectedClass&&!tooLong&&!waiting);
  const key=JSON.stringify([scope,filters.classId,filters.search,filters.page,filters.retry]);
  const [result,setResult]=useState<Result>();
  const current=enabled&&result?.key===key?result:undefined;
  useEffect(()=>{
    if(!enabled||!selectedId)return;
    const ctrl=new AbortController();
    queueMicrotask(()=>{
      if(ctrl.signal.aborted)return;
      void organizationsClient.roster(schoolId,{role:'student',isActive:true,classId:selectedId,search:filters.search,page:filters.page,limit:LIMIT},ctrl.signal)
      .then(({members,pagination})=>{
        if(ctrl.signal.aborted)return;
        // A malformed or out-of-class response must not offer a selectable recipient.
        if(!Array.isArray(members)||members.length>LIMIT||pagination?.page!==filters.page||pagination.limit!==LIMIT||!Number.isSafeInteger(pagination.total)||pagination.total<0||!Number.isSafeInteger(pagination.totalPages)||pagination.totalPages!==Math.ceil(pagination.total/LIMIT)||members.length>Math.max(0,Math.min(LIMIT,pagination.total-(filters.page-1)*LIMIT))||members.some(m=>!m||typeof m.userId!=='string'||!m.userId||typeof m.name!=='string'||!m.name.trim()||m.status!=='active'||!Array.isArray(m.roles)||!m.roles.includes('student')||!Array.isArray(m.classIds)||!m.classIds.includes(selectedId))||new Set(members.map(m=>m.userId)).size!==members.length){
          setResult({key,students:[],total:0,hasMore:false,error:true});return;
        }
        setResult({key,students:members.map(m=>({id:m.userId,name:m.name,className:selectedName})),total:pagination.total,hasMore:filters.page<pagination.totalPages,error:false});
      }).catch(()=>{if(!ctrl.signal.aborted)setResult({key,students:[],total:0,hasMore:false,error:true})});
    });
    return()=>ctrl.abort();
  },[enabled,key,schoolId,selectedId,selectedName,filters.search,filters.page]);
  return {classes,selectedClass,classId:filters.classId,query:filters.query,page:filters.page,students:current?.students??EMPTY,
    total:current&&!current.error?current.total:undefined,hasMore:current?.hasMore??false,
    loading:Boolean(actorId&&schoolId&&selectedClass&&!tooLong&&(waiting||!current)),error:Boolean(current?.error),tooLong,
    selectClass:(id:string)=>update(prev=>prev.classId===id?prev:{...prev,classId:classes.some(c=>c.id===id)?id:'',query:'',search:'',page:1,retry:prev.retry+1}),
    search:(query:string)=>update(prev=>query.trim()===prev.query.trim()?{...prev,query}:{...prev,query,page:1,retry:prev.retry+1}),
    next:()=>{if(current?.hasMore)update(prev=>({...prev,page:prev.page+1,retry:prev.retry+1}))},
    previous:()=>{if(current&&filters.page>1)update(prev=>({...prev,page:prev.page-1,retry:prev.retry+1}))},
    retry:()=>update(prev=>({...prev,retry:prev.retry+1})),
  };
}
export type ScopedStudentPage=ReturnType<typeof useScopedStudentPage>;
