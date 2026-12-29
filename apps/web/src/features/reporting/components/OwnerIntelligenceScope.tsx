import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyCore } from '../../content/api/content-types';

export function useOwnerIntelligenceScope(actorId:string){
 const [params,setParams]=useSearchParams();const path=params.get('pathId')||'';const subject=params.get('subjectId')||'';
 const [taxonomy,setTaxonomy]=useState<TaxonomyCore|null>(null);const [taxonomyError,setTaxonomyError]=useState(false);const [retry,setRetry]=useState(0);
 const subjects=taxonomy?.subjects.filter(s=>s.pathId===path)??[];
 const valid=Boolean(taxonomy?.paths.some(p=>p.id===path)&&subjects.some(s=>s.id===subject));
 useEffect(()=>{const controller=new AbortController();setTaxonomyError(false);contentClient.taxonomyCore(controller.signal).then(out=>{if(!controller.signal.aborted)setTaxonomy(out)}).catch(()=>{if(!controller.signal.aborted)setTaxonomyError(true)});return()=>controller.abort()},[actorId,retry]);
 function choose(nextPath:string,nextSubject:string){const p=new URLSearchParams(params);if(nextPath)p.set('pathId',nextPath);else p.delete('pathId');if(nextSubject)p.set('subjectId',nextSubject);else p.delete('subjectId');setParams(p)}
 return {path,subject,subjects,taxonomy,taxonomyError,valid,choose,retryTaxonomy:()=>setRetry(n=>n+1)};
}
export function OwnerIntelligenceScopeFilters({scope,label}:{scope:ReturnType<typeof useOwnerIntelligenceScope>;label:string}){
 const {path,subject,subjects,taxonomy,taxonomyError,choose,retryTaxonomy}=scope;
 return <section aria-label={`نطاق ${label}`} className="grid gap-4 rounded-2xl border bg-white p-4 dark:bg-slate-900 sm:grid-cols-2">
   <label className="text-sm font-bold">المسار<select aria-label={`مسار ${label}`} value={taxonomy?.paths.some(p=>p.id===path)?path:''} onChange={e=>choose(e.target.value,'')} className="mt-2 min-h-11 w-full rounded-xl border p-2"><option value="">اختر المسار</option>{taxonomy?.paths.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   <label className="text-sm font-bold">المادة<select aria-label={`مادة ${label}`} value={subjects.some(s=>s.id===subject)?subject:''} disabled={!path} onChange={e=>choose(path,e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border p-2 disabled:opacity-50"><option value="">اختر المادة</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   {taxonomyError&&<div role="alert" className="text-rose-800 sm:col-span-2">تعذر تحميل المسارات والمواد. <button type="button" onClick={retryTaxonomy} className="font-bold underline">إعادة المحاولة</button></div>}
 </section>;
}
