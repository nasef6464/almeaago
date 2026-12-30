import { useEffect, useState, type ReactNode } from 'react';
import { organizationsClient, type SchoolSummary } from '../../organizations/api/organizations-client';
import { commerceClient } from '../api/commerce-client';
import type { CommerceEntitlement } from '../api/commerce-types';

const PAGE_SIZE=20;
type SelectionProps={
  actorId:string;
  refreshKey:string;
  globalLoading:boolean;
  productNameById:Map<string,string>;
  renderSeats:(grant:CommerceEntitlement,loading:boolean)=>ReactNode;
};

export function CommerceSchoolGrantDirectory(props:SelectionProps){
  const [input,setInput]=useState('');
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(1);
  const [retry,setRetry]=useState(0);
  const [searchError,setSearchError]=useState('');
  const [school,setSchool]=useState<SchoolSummary|null>(null);
  const [snapshot,setSnapshot]=useState<{key:string;schools:SchoolSummary[];totalPages:number;error:string}|null>(null);
  const key=JSON.stringify([props.actorId,query,page,retry]);
  const current=snapshot?.key===key?snapshot:null;
  const loading=!current;
  useEffect(()=>{
    const c=new AbortController();
    queueMicrotask(()=>{
      if(c.signal.aborted)return;
      void organizationsClient.activeSchoolDirectory(query,page,c.signal).then(result=>{
      if(c.signal.aborted)return;
      const p=result.pagination,rows=result.schools;
      if(!p||p.page!==page||p.limit!==PAGE_SIZE||!Number.isSafeInteger(p.total)||p.total<0||
        p.totalPages!==Math.ceil(p.total/PAGE_SIZE)||!Array.isArray(rows)||rows.length>Math.max(0,Math.min(PAGE_SIZE,p.total-(page-1)*PAGE_SIZE))||
        rows.some(row=>!row||typeof row.id!=='string'||!row.id||typeof row.name!=='string'||!row.name.trim()||typeof row.code!=='string'||row.status!=='active')||
        new Set(rows.map(row=>row.id)).size!==rows.length)throw new Error('تعذر التحقق من دليل المدارس.');
      setSnapshot({key,schools:rows,totalPages:p.totalPages,error:''});
    }).catch(e=>{if(!c.signal.aborted)setSnapshot({key,schools:[],totalPages:0,error:e instanceof Error?e.message:'تعذر تحميل المدارس.'})});
    });
    return()=>c.abort();
  },[key,page,query]);
  function search(){
    const next=input.trim();
    if(new TextEncoder().encode(next).length>120){setSearchError('اختصر عبارة البحث.');return}
    setSearchError('');setSchool(null);setQuery(next);setPage(1);setRetry(x=>x+1);
  }
  function move(next:number){setSchool(null);setPage(next);setRetry(x=>x+1)}
  return <div className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/30 p-3">
    <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();search()}}>
      <input aria-label="بحث المدرسة الممنوحة" value={input} maxLength={120} onChange={e=>setInput(e.target.value)} placeholder="اسم المدرسة أو رمزها" className="min-w-0 flex-1 rounded-xl border bg-white p-2 text-sm"/>
      <button type="submit" className="rounded-xl border bg-white px-3 py-2 text-xs font-black">بحث المدارس الممنوحة</button>
    </form>
    {searchError&&<p role="alert" className="text-xs font-bold text-rose-700">{searchError}</p>}
    {loading?<p role="status" className="text-xs">جارٍ تحميل دليل المدارس…</p>:current.error?<p role="alert" className="text-xs text-rose-700">{current.error} <button type="button" onClick={()=>setRetry(x=>x+1)} className="underline">إعادة تحميل المدارس</button></p>:<>
      {current.schools.length===0?<p className="text-xs">لا توجد مدارس مطابقة في هذه الصفحة.</p>:<div className="flex flex-wrap gap-2">{current.schools.map(row=><button type="button" key={row.id} aria-pressed={school?.id===row.id} onClick={()=>setSchool(row)} className="rounded-xl border bg-white px-3 py-2 text-xs font-bold aria-pressed:border-indigo-600 aria-pressed:text-indigo-800">{row.name} ({row.code})</button>)}</div>}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button type="button" disabled={page<=1} onClick={()=>move(page-1)} className="rounded-lg border bg-white px-2 py-1 disabled:opacity-40">الصفحة السابقة للمدارس</button>
        <span>صفحة المدارس {page}{current.totalPages>0?' من '+current.totalPages:''}</span>
        <button type="button" disabled={page>=current.totalPages} onClick={()=>move(page+1)} className="rounded-lg border bg-white px-2 py-1 disabled:opacity-40">الصفحة التالية للمدارس</button>
      </div>
    </>}
    {school&&current&&!current.error&&<SelectedSchoolGrants key={school.id} school={school} {...props}/>}
  </div>
}

function SelectedSchoolGrants({school,actorId,refreshKey,globalLoading,productNameById,renderSeats}:SelectionProps&{school:SchoolSummary}){
  const [page,setPage]=useState(1);
  const [retry,setRetry]=useState(0);
  const [grantId,setGrantId]=useState('');
  const [snapshot,setSnapshot]=useState<{key:string;page:number;items:CommerceEntitlement[];hasMore:boolean;error:string}|null>(null);
  const key=JSON.stringify([actorId,school.id,page,refreshKey,retry]);
  const current=snapshot?.key===key?snapshot:null;
  const samePage=snapshot?.page===page&&!snapshot.error?snapshot:null;
  const loading=!current||globalLoading;
  // Keep only the previous same-page selection while refreshing; its mutation
  // controls are locked until the current response confirms the exact grant.
  const now=Date.now();
  const options=(samePage?.items||[]).filter(row=>row.status==='active'&&Date.parse(row.startsAt)<=now&&(!row.expiresAt||Date.parse(row.expiresAt)>now));
  const selected=options.find(row=>row.id===grantId);
  useEffect(()=>{
    const c=new AbortController();
    queueMicrotask(()=>{
      if(c.signal.aborted)return;
      void commerceClient.schoolEntitlements(school.id,page,PAGE_SIZE,c.signal).then(result=>{
      if(c.signal.aborted)return;
      if(result.page!==page||result.limit!==PAGE_SIZE||typeof result.hasMore!=='boolean'||!Array.isArray(result.items)||
        result.items.length>PAGE_SIZE||(result.hasMore&&result.items.length!==PAGE_SIZE)||result.items.some(row=>!row||typeof row.id!=='string'||!row.id||row.subjectType!=='school'||row.schoolId!==school.id||
          typeof row.productId!=='string'||!row.productId||!['active','revoked','expired'].includes(row.status)||!Number.isSafeInteger(row.revision)||row.revision<1||typeof row.startsAt!=='string'||!Number.isFinite(Date.parse(row.startsAt))||
          (row.expiresAt!==null&&(typeof row.expiresAt!=='string'||!Number.isFinite(Date.parse(row.expiresAt)))))||
        new Set(result.items.map(row=>row.id)).size!==result.items.length)throw new Error('تعذر التحقق من منح المدرسة.');
      setSnapshot({key,page,items:result.items,hasMore:result.hasMore,error:''});
    }).catch(e=>{if(!c.signal.aborted)setSnapshot({key,page,items:[],hasMore:false,error:e instanceof Error?e.message:'تعذر تحميل منح المدرسة.'})});
    });
    return()=>c.abort();
  },[key,page,school.id]);
  function move(next:number){setGrantId('');setPage(next);setRetry(x=>x+1)}
  return <div className="space-y-2 border-t border-indigo-100 pt-3">
    <p className="text-xs font-black">منح {school.name} · الصفحة {page}</p>
    {loading?<p role="status" className="text-xs">جارٍ تحديث منح المدرسة…</p>:current?.error?<p role="alert" className="text-xs font-bold text-rose-700">{current.error} <button type="button" className="underline" onClick={()=>setRetry(x=>x+1)}>إعادة تحميل منح المدرسة</button></p>:null}
    {!loading&&!current?.error&&options.length===0&&<p className="text-xs">لا توجد منح نشطة في هذه الصفحة.</p>}
    <div className="flex gap-2 text-xs">
      <button type="button" disabled={loading||page<=1} onClick={()=>move(page-1)} className="rounded-lg border bg-white px-2 py-1 disabled:opacity-40">الصفحة السابقة للمنح</button>
      <button type="button" disabled={loading||!current?.hasMore||Boolean(current?.error)} onClick={()=>move(page+1)} className="rounded-lg border bg-white px-2 py-1 disabled:opacity-40">الصفحة التالية للمنح</button>
    </div>
    <select aria-label="منحة المدرسة للمقاعد" value={selected?.id||''} disabled={loading||Boolean(current?.error)} onChange={e=>setGrantId(e.target.value)} className="w-full rounded-xl border bg-white p-2.5 disabled:opacity-50">
      <option value="">اختر منحة مدرسة</option>
      {options.map(row=><option key={row.id} value={row.id}>{productNameById.get(row.productId)||'باقة غير مسماة في القائمة'} · {row.id}</option>)}
    </select>
    {!loading&&grantId&&!selected&&!current?.error&&<p role="status" className="text-xs">المنحة المختارة لم تعد متاحة في هذه الصفحة.</p>}
    {selected&&!current?.error&&renderSeats(selected,loading)}
  </div>
}
