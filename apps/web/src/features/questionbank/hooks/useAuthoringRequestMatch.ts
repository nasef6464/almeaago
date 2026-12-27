import { useEffect, useRef, useState } from 'react';
import { parseAuthoringRequestMatch, matchAuthoringPackage, matchAuthoringManifest, type AuthoringMatch } from '../utils/factoryAuthoringMatch';
import type { FactoryTaxonomyScope } from '../utils/factoryContract';
type Bank={id:string;name:string};
type State={kind:'none'|'loading'} | {kind:'invalid';message:string} | {kind:'ready';expected:AuthoringMatch};

export function useAuthoringRequestMatch() {
  const revision=useRef(0);
  const current=useRef<State>({kind:'none'});
  const [state,setState]=useState<State>(current.current);
  const publish=(next:State)=>{current.current=next;setState(next);};
  useEffect(()=>()=>{revision.current++;},[]);
  function clear(){revision.current++;publish({kind:'none'});}
  async function load(file:File,loadContext:()=>Promise<{scope:FactoryTaxonomyScope;bank?:Bank}>) {
    const token=++revision.current;publish({kind:'loading'});
    try{
      if(file.size>256*1024)throw new Error('ملف الطلب أكبر من الحد المسموح.');
      const raw:unknown=JSON.parse(await file.text());
      const {scope,bank}=await loadContext();
      if(revision.current!==token)return;
      publish({kind:'ready',expected:parseAuthoringRequestMatch(raw,scope,bank)});
    }catch(cause){
      if(revision.current!==token)return;
      publish({kind:'invalid',message:cause instanceof SyntaxError?'ملف طلب التأليف ليس JSON صالحًا.':cause instanceof Error?cause.message:'تعذر قراءة طلب التأليف.'});
    }
  }
  function verify(action:(expected:AuthoringMatch)=>void){
    if(current.current.kind==='none')return;
    if(current.current.kind!=='ready')throw new Error('أرفق طلب تأليف صالحًا أو أزله صراحةً للعودة للاستيراد المعتاد.');
    action(current.current.expected);
  }
  return {state,clear,load,active:()=>current.current.kind!=='none',capture:()=>revision.current,isCurrent:(token:number)=>revision.current===token,
    verifyPackage:(pkg:unknown,scope:FactoryTaxonomyScope,bank?:Bank)=>verify(expected=>matchAuthoringPackage(expected,pkg,scope,bank)),
    verifyManifest:(text:string,pathId:string,subjectId:string,snapshot:string,bank?:Bank)=>verify(expected=>matchAuthoringManifest(expected,JSON.parse(text),pathId,subjectId,snapshot,bank))};
}
