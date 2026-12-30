import { useEffect, useRef, useState } from 'react';
import { rewardsClient, type RedemptionReview, type RedemptionReviewStatus,type RedemptionReviewCursor } from '../api/rewards-client';

const labels:Record<RedemptionReviewStatus,string>={reserved:'محجوزة',fulfilled:'مكتملة',released:'محررة',failed:'فاشلة'};

export function RedemptionReviewPanel({accountId}:{accountId:string}){
 const [open,setOpen]=useState(false);
 const [status,setStatus]=useState<RedemptionReviewStatus>('reserved');
 const [trail,setTrail]=useState<Array<RedemptionReviewCursor|null>>([null]);
 const [data,setData]=useState<RedemptionReview|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const request=useRef<AbortController|null>(null);
 useEffect(()=>()=>request.current?.abort(),[]);
 async function load(next:RedemptionReviewStatus,nextTrail:Array<RedemptionReviewCursor|null>){
  request.current?.abort();
  const controller=new AbortController();
  request.current=controller;
  setStatus(next);setTrail(nextTrail);setData(null);setError('');setBusy(true);
  try{
   const review=await rewardsClient.redemptionReview(accountId,next,controller.signal,nextTrail.at(-1)??null);
   if(!controller.signal.aborted&&request.current===controller)setData(review);
  }catch{
   if(!controller.signal.aborted&&request.current===controller)setError('تعذر تحميل سجل الاستبدال. لم تُغيّر أي عملية.');
  }finally{
   if(request.current===controller&&!controller.signal.aborted){request.current=null;setBusy(false)}
  }
 }
 function toggle(){
  if(open){request.current?.abort();request.current=null;setOpen(false);setData(null);setTrail([null]);setError('');setBusy(false)}
  else{setOpen(true);void load('reserved',[null])}
 }
 return <div className="mt-2">
  <button type="button" aria-expanded={open} className="rounded-lg border px-3 py-2 font-bold text-indigo-700" onClick={toggle}>{open?'إغلاق مراجعة الاستبدال':'مراجعة عمليات الاستبدال'}</button>
  {open&&<section aria-label="مراجعة عمليات الاستبدال" className="mt-2 space-y-3 rounded-xl border bg-slate-50 p-3">
   <p className="font-bold">20 عملية لكل صفحة حسب الحالة المسجلة.</p>
   <p className="text-xs">للقراءة فقط. لا ينفذ العرض استبدالًا، أو يحرر حجزًا، أو يمنح نقاطًا، ولا يثبت أهلية الصرف. قد تتغير السجلات بين القراءات.</p>
   <label className="block text-sm font-bold">حالة عملية الاستبدال<select aria-label="حالة عملية الاستبدال" value={status} onChange={event=>void load(event.target.value as RedemptionReviewStatus,[null])} className="mt-1 w-full rounded-lg border bg-white p-2">{Object.entries(labels).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>
   {busy?<p role="status">جارٍ تحميل العمليات…</p>:error?<p role="alert" className="font-bold text-rose-700">{error} <button type="button" className="underline" onClick={()=>void load(status,trail)}>إعادة المحاولة</button></p>:data?.items.length?<ul className="space-y-2">{data.items.map(item=><li className="space-y-1 rounded-lg border bg-white p-3" key={item.id}>
    <div className="flex flex-wrap justify-between gap-2"><strong>{labels[item.status]}</strong><bdi dir="ltr">{item.apAmount} AP</bdi></div>
    <p className="break-all text-xs">العملية <bdi dir="ltr">{item.id}</bdi></p>
    <p className="text-xs text-slate-600">الإنشاء: {new Date(item.createdAt).toLocaleString('ar-SA',{calendar:'gregory',timeZone:'Asia/Riyadh'})}</p>
    <p className="text-xs text-slate-600">آخر تحديث: {new Date(item.updatedAt).toLocaleString('ar-SA',{calendar:'gregory',timeZone:'Asia/Riyadh'})}</p>
   </li>)}</ul>:data?<p role="status">{trail.length===1?`لا توجد عمليات ${labels[status]} مسجلة لهذا الحساب.`:'لا توجد عمليات أقدم في هذه الصفحة.'}</p>:null}
   {data?.hasMore&&<p className="text-sm text-slate-600">توجد سجلات أقدم لهذه الحالة؛ انتقل للصفحة التالية.</p>}
   {(data||trail.length>1)&&<nav aria-label="صفحات سجل الاستبدال" className="flex flex-wrap items-center justify-between gap-2 text-xs">
    <button type="button" disabled={busy||trail.length<=1} onClick={()=>{if(!request.current&&trail.length>1)void load(status,trail.slice(0,-1))}} className="rounded border px-3 py-2 disabled:opacity-50">الصفحة السابقة</button>
    <span>الصفحة {trail.length}</span>
    <button type="button" disabled={busy||!data?.nextCursor} onClick={()=>{if(!request.current&&data?.nextCursor)void load(status,[...trail,data.nextCursor])}} className="rounded border px-3 py-2 disabled:opacity-50">الصفحة التالية</button>
   </nav>}

  </section>}
 </div>
}
