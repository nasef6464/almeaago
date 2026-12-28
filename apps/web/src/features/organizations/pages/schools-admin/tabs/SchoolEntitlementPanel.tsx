import {useEffect,useRef,useState} from 'react';
import {commerceClient} from '../../../../commerce/api/commerce-client';
import type {CommerceEntitlement,CommerceProduct} from '../../../../commerce/api/commerce-types';
import {useAuth} from '../../../../auth/state/AuthProvider';
import {useSchoolsAdmin} from '../SchoolsAdminContext';

function GrantDialog({schoolId,products,onClose,onSaved}:{
 schoolId:string;products:CommerceProduct[];onClose:()=>void;onSaved:()=>void;
}){
 const ref=useRef<HTMLDialogElement>(null);
 const pending=useRef(false);
 const retry=useRef<Parameters<typeof commerceClient.grant>[0]|null>(null);
 const {getCsrfToken}=useAuth();
 const [productId,setProductId]=useState('');
 const [days,setDays]=useState(365);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const product=products.find(item=>item.id===productId);
 useEffect(()=>{const element=ref.current;element?.showModal();return()=>{if(element?.open)element.close();};},[]);
 async function save(){
  if(pending.current||!product||!product.package||!Number.isInteger(days)||days<1||days>3650)return;
  pending.current=true;setBusy(true);setError('');
  try{
   const csrf=await getCsrfToken();
   retry.current??={subjectType:'school',userId:'',schoolId,productId:product.id,expiresAt:new Date(Date.now()+days*86400000).toISOString(),idempotencyKey:'school-grant:'+crypto.randomUUID()};
   const input=retry.current;
   const response=await commerceClient.grant(input,csrf);
   const grant=response.entitlement;
   if(!grant||grant.schoolId!==schoolId||grant.subjectType!=='school'||grant.productId!==input.productId||grant.status!=='active')throw new Error('تعذّر تأكيد المنحة. حدّث سجل المدرسة.');
   onSaved();
  }catch(cause){setError(cause instanceof Error?cause.message:'تعذّر حفظ المنحة. أعد المحاولة بنفس البيانات أو راجع سجل المنح.');}
  finally{pending.current=false;setBusy(false);}
 }
 return <dialog ref={ref} aria-label="منح باقة للمدرسة" dir="rtl" className="m-auto w-[min(94vw,500px)] max-h-[90dvh] overflow-auto rounded-2xl bg-white p-5 shadow-xl backdrop:bg-black/50" onCancel={event=>{event.preventDefault();if(!pending.current)onClose();}}>
  <h3 className="text-lg font-black mb-3">منح باقة للمدرسة</h3>
  <form className="space-y-3" onSubmit={event=>{event.preventDefault();void save();}}>
   <label className="block text-sm">الباقة<select aria-label="الباقة" required value={productId} onChange={event=>setProductId(event.target.value)} disabled={busy||Boolean(retry.current)} className="w-full rounded-lg border p-2">
    <option value="">اختر الباقة</option>{products.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
   </select></label>
   <label className="block text-sm">مدة المنحة بالأيام<input aria-label="مدة المنحة بالأيام" type="number" min={1} max={3650} step={1} required value={days} onChange={event=>setDays(Number(event.target.value))} disabled={busy||Boolean(retry.current)} className="w-full rounded-lg border p-2"/></label>
   {product?.package&&<p className="rounded-lg bg-indigo-50 p-3 text-sm">{product.package.seatCapacity===null?'وصول تلقائي لكل طلاب المدرسة ذوي العضوية النشطة، وفق محتوى الباقة والعقد، بما في ذلك الطلاب الجدد ضمن سعة المدرسة.':`هذه الباقة محددة بـ ${product.package.seatCapacity} مقعد. يلزم تخصيص المقاعد للطلاب من إدارة التجارة.`}</p>}
   <p className="text-xs text-gray-600">هذا اعتماد إداري للوصول بعد اتفاق المدرسة؛ لا يسجل دفعة مالية ولا يخصم أي مبلغ.</p>
   {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
   <div className="flex justify-end gap-2">
    <button type="button" disabled={busy} onClick={onClose} className="min-h-10 rounded-lg border px-4">إلغاء</button>
    <button type="submit" disabled={busy||!product?.package||!Number.isInteger(days)||days<1||days>3650} className="min-h-10 rounded-lg bg-indigo-600 px-4 text-white disabled:opacity-50">{busy?'جارٍ الاعتماد...':'اعتماد المنحة'}</button>
   </div>
  </form>
 </dialog>;
}

function RevokeDialog({grant,onClose,onSaved}:{grant:CommerceEntitlement;onClose:()=>void;onSaved:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const pending=useRef(false);
 const {getCsrfToken}=useAuth();
 const [reason,setReason]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{const element=ref.current;element?.showModal();return()=>{if(element?.open)element.close();};},[]);
 async function revoke(){
  if(pending.current||!reason.trim())return;
  pending.current=true;setBusy(true);setError('');
  try{
   const response=await commerceClient.revoke(grant,reason.trim(),await getCsrfToken());
   if(response.entitlement.id!==grant.id||response.entitlement.status!=='revoked')throw new Error('تعذّر التحقق من إلغاء المنحة.');
   onSaved();
  }catch(cause){setError(cause instanceof Error?cause.message:'تعذّر إلغاء المنحة.');}
  finally{pending.current=false;setBusy(false);}
 }
 return <dialog ref={ref} aria-label="إلغاء منحة المدرسة" dir="rtl" className="m-auto w-[min(94vw,460px)] rounded-2xl bg-white p-5 shadow-xl backdrop:bg-black/50" onCancel={event=>{event.preventDefault();if(!pending.current)onClose();}}>
  <h3 className="text-lg font-black mb-3">إلغاء منحة المدرسة</h3>
  <p className="text-sm text-gray-600 mb-3">يوقف الوصول الناتج عن هذه المنحة فقط، ولا يلغي المشتريات الفردية للطلاب أو سجلاتهم الدراسية.</p>
  <form className="space-y-3" onSubmit={event=>{event.preventDefault();void revoke();}}>
   <label className="block text-sm">سبب الإلغاء<textarea aria-label="سبب الإلغاء" required maxLength={1000} value={reason} onChange={event=>setReason(event.target.value)} disabled={busy} className="w-full rounded-lg border p-2"/></label>
   {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
   <div className="flex justify-end gap-2">
    <button type="button" disabled={busy} onClick={onClose} className="min-h-10 rounded-lg border px-4">تراجع</button>
    <button type="submit" disabled={busy||!reason.trim()} className="min-h-10 rounded-lg bg-rose-600 px-4 text-white disabled:opacity-50">{busy?'جارٍ الإلغاء...':'تأكيد'}</button>
   </div>
  </form>
 </dialog>;
}

export function SchoolEntitlementPanel(){
 const {selectedSchool,packageProducts,paidPackageProducts,loadSchools}=useSchoolsAdmin();
 const schoolId=selectedSchool?.id||'';
 const [grants,setGrants]=useState<CommerceEntitlement[]>([]);
 const [page,setPage]=useState(1);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [revision,setRevision]=useState(0);
 const [dialog,setDialog]=useState<'grant'|CommerceEntitlement|null>(null);
 useEffect(()=>{
  if(!schoolId)return;
  const abort=new AbortController();
  setLoading(true);setError('');setGrants([]);
  void(async()=>{
   const result:CommerceEntitlement[]=[];const ids=new Set<string>();
   for(let page=1;;page++){
    const response=await commerceClient.schoolEntitlements(schoolId,page,50,abort.signal);
    if(response.items.some(item=>item.schoolId!==schoolId||item.subjectType!=='school'||ids.has(item.id)))throw new Error('تغير سجل المنح أثناء التحميل.');
    for(const item of response.items){ids.add(item.id);result.push(item);}
    if(!response.hasMore)break;
    if(!response.items.length)throw new Error('تعذر تحميل جميع المنح.');
   }
   if(!abort.signal.aborted){setGrants(result);setLoading(false);}
  })().catch(()=>{if(!abort.signal.aborted){setLoading(false);setError('تعذّر تحميل منح المدرسة.');}});
  return()=>abort.abort();
 },[schoolId,revision]);
 const live=(item:CommerceEntitlement)=>item.status==='active'&&(!item.expiresAt||Date.parse(item.expiresAt)>Date.now());
 const eligible=paidPackageProducts.filter(product=>product.package&&!grants.some(grant=>grant.productId===product.id&&live(grant)));
 function saved(){setDialog(null);setRevision(value=>value+1);setPage(1);void loadSchools();}
 return <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm space-y-4" aria-label="منح الاشتراك المدرسي">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <div><h2 className="text-lg font-black">اشتراك المدرسة المباشر</h2><p className="text-xs text-gray-500">خيار بديل عن توزيع الأكواد: اعتماد باقة للمدرسة وفق عقدها.</p></div>
   <button type="button" disabled={loading||Boolean(error)||!eligible.length} onClick={()=>setDialog('grant')} className="min-h-10 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white disabled:opacity-50">منح باقة للمدرسة</button>
  </div>
  {loading?<p role="status" className="text-sm">جارٍ تحميل المنح...</p>:error?<p role="alert" className="text-sm text-rose-700">{error} <button type="button" className="underline" onClick={()=>setRevision(value=>value+1)}>أعد المحاولة</button></p>:!grants.length?<p className="text-sm text-gray-500">لم تُعتمد منحة اشتراك مباشرة لهذه المدرسة بعد.</p>:grants.slice((page-1)*20,page*20).map(grant=>{
   const product=packageProducts.find(item=>item.id===grant.productId);
   return <div key={grant.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
    <div><p className="font-bold">{product?.name||'باقة سابقة'}</p><p className="text-xs text-gray-600">{live(grant)?'نشطة':grant.status==='revoked'?'ملغاة':'منتهية'} · {grant.expiresAt?.slice(0,10)||'دون تاريخ انتهاء'} · {product?.package?.seatCapacity===null?'وصول تلقائي':product?.package?.seatCapacity?`سعة ${product.package.seatCapacity} مقعد`:'راجع تفاصيل الباقة'}</p></div>
    {live(grant)&&<button type="button" onClick={()=>setDialog(grant)} className="min-h-10 rounded-lg border border-rose-200 px-3 text-xs text-rose-700">إلغاء منحة المدرسة</button>}
   </div>;
  })}
  {grants.length>20&&<div className="flex justify-between text-xs"><button disabled={page===1} type="button" onClick={()=>setPage(page-1)}>السابق</button><span>{page}/{Math.ceil(grants.length/20)}</span><button disabled={page*20>=grants.length} type="button" onClick={()=>setPage(page+1)}>التالي</button></div>}
  {dialog==='grant'&&<GrantDialog schoolId={schoolId} products={eligible} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog&&dialog!=='grant'&&<RevokeDialog grant={dialog} onClose={()=>setDialog(null)} onSaved={saved}/>}
 </section>;
}
