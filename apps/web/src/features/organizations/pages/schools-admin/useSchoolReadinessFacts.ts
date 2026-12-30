import {useEffect,useState} from 'react';
import {organizationsClient} from '../../api/organizations-client';
import {parseSchoolFacts,type ConfirmedSchoolFacts} from './schoolReadinessFacts';

export function useSchoolReadinessFacts(schoolId:string,workspaceGeneration:number){
 const [revision,setRevision]=useState(0);
 const [result,setResult]=useState<{key:string;facts:ConfirmedSchoolFacts|null}|null>(null);
 const key=JSON.stringify([schoolId,workspaceGeneration,revision]);
 const current=result?.key===key?result:null;
 useEffect(()=>{
  if(!schoolId)return;
  const ctrl=new AbortController();
  queueMicrotask(()=>{
   if(ctrl.signal.aborted)return;
   void organizationsClient.school(schoolId,ctrl.signal).then(value=>{
    if(!ctrl.signal.aborted)setResult({key,facts:parseSchoolFacts(schoolId,value)});
   }).catch(()=>{if(!ctrl.signal.aborted)setResult({key,facts:null})});
  });
  return()=>ctrl.abort();
 },[schoolId,key]);
 return {facts:current?.facts??null,factsLoading:Boolean(schoolId&&!current),factsError:Boolean(current&&!current.facts),refreshSchoolFacts:()=>setRevision(n=>n+1)};
}
