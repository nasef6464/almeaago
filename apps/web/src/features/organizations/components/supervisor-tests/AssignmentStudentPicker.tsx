import { useEffect,useState } from 'react';
import { organizationsClient,type RosterMember } from '../../api/organizations-client';

export function AssignmentStudentPicker({schoolId,allowedClassIds,selected,onChange,busy}:{
 schoolId:string;allowedClassIds?:string[];selected:string[];onChange:(id:string,enabled:boolean)=>void;busy:boolean;
}){
 const [query,setQuery]=useState('');
 const [search,setSearch]=useState('');
 const [page,setPage]=useState(1);
 const [retry,setRetry]=useState(0);
 const [result,setResult]=useState<{schoolId:string;search:string;page:number;members:RosterMember[];hasMore:boolean;error:boolean}>();
 useEffect(()=>{const timer=setTimeout(()=>{setSearch(query.trim());setPage(1);},300);return()=>clearTimeout(timer);},[query]);
 useEffect(()=>{
  if(!schoolId)return;
  const ctrl=new AbortController();setResult(undefined);
  organizationsClient.supervisorRoster(schoolId,search,page,ctrl.signal)
    .then(data=>{if(!ctrl.signal.aborted)setResult({schoolId,search,page,members:data.members.filter(m=>m.roles.includes('student')),hasMore:page<data.pagination.totalPages,error:false});})
    .catch(()=>{if(!ctrl.signal.aborted)setResult({schoolId,search,page,members:[],hasMore:false,error:true});});
  return()=>ctrl.abort();
 },[schoolId,search,page,retry]);
 const current=result?.schoolId===schoolId&&result.search===search&&result.page===page?result:undefined;
 const visible=current?.members.filter(m=>!allowedClassIds||m.classIds?.some(id=>allowedClassIds.includes(id)))??[];
 return <fieldset disabled={busy} className="space-y-2 rounded-xl border p-3">
  <legend className="text-xs font-black">طلاب محددون (اختياري)</legend>
  <p className="text-xs text-slate-600">اختر طالبًا أو أكثر من نطاقك، أو حدد فصولًا كاملة أعلاه. المحددون: {selected.length}.</p>
  <input type="search" aria-label="بحث عن طالب للتكليف" placeholder="اسم الطالب أو بريده" value={query} onChange={e=>setQuery(e.target.value)} className="w-full rounded-lg border p-2 text-sm"/>
  {!current?<p role="status" className="text-xs">جارٍ تحميل الطلاب…</p>:current.error?<p role="alert" className="text-xs text-rose-700">تعذر تحميل الطلاب. <button onClick={()=>setRetry(v=>v+1)} className="underline" type="button">أعد المحاولة</button></p>:visible.length===0?<p className="text-xs text-slate-500">لا يوجد طلاب متاحون في هذه الصفحة.</p>:<div className="max-h-40 space-y-1 overflow-y-auto">{visible.map(m=><label key={m.userId} className="flex gap-2 rounded-lg border p-2 text-sm"><input type="checkbox" checked={selected.includes(m.userId)} onChange={e=>onChange(m.userId,e.target.checked)}/><span>{m.name}</span></label>)}</div>}
  {current&&(page>1||current.hasMore)&&<nav className="flex gap-2" aria-label="صفحات اختيار الطلاب"><button type="button" disabled={page===1} onClick={()=>setPage(v=>v-1)} className="rounded-lg border px-2 py-1 text-xs disabled:opacity-40">السابق</button><button type="button" disabled={!current.hasMore} onClick={()=>setPage(v=>v+1)} className="rounded-lg border px-2 py-1 text-xs disabled:opacity-40">التالي</button></nav>}
 </fieldset>;
}
