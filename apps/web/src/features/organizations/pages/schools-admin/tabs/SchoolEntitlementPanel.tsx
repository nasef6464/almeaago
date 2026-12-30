import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {commerceClient} from '../../../../commerce/api/commerce-client';
import type {CommerceEntitlement,CommerceProduct} from '../../../../commerce/api/commerce-types';
import {useAuth} from '../../../../auth/state/AuthProvider';
import {useSchoolsAdmin} from '../SchoolsAdminContext';
import {describeGrantPeriod,validGrantPeriod,grantDateLabel} from '../schoolGrantStatus';

async function readSchoolGrantRecord(schoolId:string,productId:string,signal?:AbortSignal):Promise<boolean>{
 const result=await commerceClient.schoolGrantRecord(schoolId,productId,signal);
 if(!result||result.schoolId!==schoolId||result.productId!==productId||typeof result.hasCurrentStoredGrant!=='boolean')throw new Error('تعذّر التحقق من سجل الباقة.');
 return result.hasCurrentStoredGrant;
}

function GrantDialog({schoolId,products,onClose,onSaved,onUncertain}:{
 schoolId:string;products:CommerceProduct[];onClose:()=>void;onSaved:()=>void;onUncertain:()=>void;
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
 const mounted=useRef(false);
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const [checkRevision,setCheckRevision]=useState(0);
 const [record,setRecord]=useState<{key:string;exists:boolean;error:string}|null>(null);
 const recordKey=JSON.stringify([schoolId,productId,checkRevision]);
 const currentRecord=record?.key===recordKey?record:null;
 const verified=Boolean(currentRecord&&!currentRecord.exists&&!currentRecord.error);
 useEffect(()=>{
  if(!productId)return;
  const ctrl=new AbortController();
  queueMicrotask(()=>{
   if(ctrl.signal.aborted)return;
   void readSchoolGrantRecord(schoolId,productId,ctrl.signal).then(exists=>{
    if(ctrl.signal.aborted)return;
    setRecord({key:recordKey,exists,error:''});
   }).catch(e=>{if(!ctrl.signal.aborted)setRecord({key:recordKey,exists:false,error:e instanceof Error?e.message:'تعذّر التحقق من سجل الباقة.'})});
  });
  return()=>ctrl.abort();
 },[recordKey,schoolId,productId]);
 useEffect(()=>{const element=ref.current;element?.showModal();return()=>{if(element?.open)element.close();};},[]);
 async function save(){
  if(pending.current||!product||!product.package||!Number.isInteger(days)||days<1||days>3650||(!retry.current&&!verified))return;
  pending.current=true;setBusy(true);setError('');
  let dispatched=false;
  try{
   const csrf=await getCsrfToken();
   if(!mounted.current)return;
   if(!retry.current){
    let nowExists:boolean;
    try{nowExists=await readSchoolGrantRecord(schoolId,productId);}
    catch(cause){
     if(mounted.current)setRecord({key:recordKey,exists:false,error:cause instanceof Error?cause.message:'تعذّر التحقق من سجل الباقة.'});
     return;
    }
    if(!mounted.current)return;
    if(nowExists){setRecord({key:recordKey,exists:true,error:''});return;}
   }
   retry.current??={subjectType:'school',userId:'',schoolId,productId:product.id,expiresAt:new Date(Date.now()+days*86400000).toISOString(),idempotencyKey:'school-grant:'+crypto.randomUUID()};
   const input=retry.current;
   dispatched=true;
   const response=await commerceClient.grant(input,csrf);
   if(!mounted.current)return;
   const grant=response.entitlement;
   if(!grant||grant.schoolId!==schoolId||grant.subjectType!=='school'||grant.productId!==input.productId||grant.status!=='active')throw new Error('تعذّر تأكيد المنحة. حدّث سجل المدرسة.');
   onSaved();
  }catch(cause){if(mounted.current){if(dispatched)onUncertain();setError(cause instanceof Error?cause.message:'تعذّر حفظ المنحة. أعد المحاولة بنفس البيانات أو راجع سجل المنح.');}}
  finally{pending.current=false;if(mounted.current)setBusy(false);}
 }
 return <dialog ref={ref} aria-label="منح باقة للمدرسة" dir="rtl" className="m-auto w-[min(94vw,500px)] max-h-[90dvh] overflow-auto rounded-2xl bg-white p-5 shadow-xl backdrop:bg-black/50" onCancel={event=>{event.preventDefault();if(!pending.current)onClose();}}>
  <h3 className="text-lg font-black mb-3">منح باقة للمدرسة</h3>
  <form className="space-y-3" onSubmit={event=>{event.preventDefault();void save();}}>
   <label className="block text-sm">الباقة<select aria-label="الباقة" required value={productId} onChange={event=>{setProductId(event.target.value);setCheckRevision(v=>v+1);setError('')}} disabled={busy||Boolean(retry.current)} className="w-full rounded-lg border p-2">
    <option value="">اختر الباقة</option>{products.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
   </select></label>
   <label className="block text-sm">مدة المنحة بالأيام<input aria-label="مدة المنحة بالأيام" type="number" min={1} max={3650} step={1} required value={days} onChange={event=>setDays(Number(event.target.value))} disabled={busy||Boolean(retry.current)} className="w-full rounded-lg border p-2"/></label>
   {product?.package&&<p className="rounded-lg bg-indigo-50 p-3 text-sm">{product.package.seatCapacity===null?'وصول تلقائي لكل طلاب المدرسة ذوي العضوية النشطة، وفق محتوى الباقة والعقد، بما في ذلك الطلاب الجدد ضمن سعة المدرسة.':`هذه الباقة محددة بـ ${product.package.seatCapacity} مقعد. يلزم تخصيص المقاعد للطلاب من إدارة التجارة.`}</p>}
   {productId&&!retry.current?currentRecord?currentRecord.error?<p role="alert" className="text-xs text-rose-700">{currentRecord.error} <button type="button" className="underline" disabled={busy} onClick={()=>setCheckRevision(v=>v+1)}>أعد فحص سجل الباقة</button></p>:currentRecord.exists?<p role="status" className="text-sm font-bold text-amber-800">توجد منحة نشطة محفوظة لهذه الباقة ولم تنته بعد. قد تكون مجدولة في المستقبل.</p>:<p className="text-xs text-gray-600">لا توجد منحة نشطة محفوظة لهذه الباقة وفق الفحص الحالي؛ هذا الفحص لا يحجز منحة أو يضمن الوصول.</p>:<p role="status" className="text-xs">جارٍ فحص سجل الباقة…</p>:null}
   <p className="text-xs text-gray-600">هذا اعتماد إداري للوصول بعد اتفاق المدرسة؛ لا يسجل دفعة مالية ولا يخصم أي مبلغ.</p>
   {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
   <div className="flex justify-end gap-2">
    <button type="button" disabled={busy} onClick={onClose} className="min-h-10 rounded-lg border px-4">إلغاء</button>
    <button type="submit" disabled={busy||!product?.package||!Number.isInteger(days)||days<1||days>3650||(!retry.current&&!verified)} className="min-h-10 rounded-lg bg-indigo-600 px-4 text-white disabled:opacity-50">{busy?'جارٍ الاعتماد...':'اعتماد المنحة'}</button>
   </div>
  </form>
 </dialog>;
}

function RevokeDialog({grant,onClose,onSaved,onUncertain}:{grant:CommerceEntitlement;onClose:()=>void;onSaved:()=>void;onUncertain:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const pending=useRef(false);
 const {getCsrfToken}=useAuth();
 const mounted=useRef(false);
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const [reason,setReason]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{const element=ref.current;element?.showModal();return()=>{if(element?.open)element.close();};},[]);
 async function revoke(){
  if(pending.current||!reason.trim())return;
  pending.current=true;setBusy(true);setError('');
  let dispatched=false;
  try{
   const csrf=await getCsrfToken();if(!mounted.current)return;
   dispatched=true;
   const response=await commerceClient.revoke(grant,reason.trim(),csrf);if(!mounted.current)return;
   if(response.entitlement.id!==grant.id||response.entitlement.status!=='revoked')throw new Error('تعذّر التحقق من إلغاء المنحة.');
   onSaved();
  }catch(cause){if(mounted.current){if(dispatched)onUncertain();setError(cause instanceof Error?cause.message:'تعذّر إلغاء المنحة.');}}
  finally{pending.current=false;if(mounted.current)setBusy(false);}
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
 const {selectedSchool}=useSchoolsAdmin();
 const {user}=useAuth();
 const schoolId=selectedSchool?.id||'';
 return schoolId&&user?.id?<ScopedSchoolEntitlements key={JSON.stringify([user.id,schoolId])} schoolId={schoolId}/>:null;
}

function ScopedSchoolEntitlements({schoolId}:{schoolId:string}){
 const {packageProducts,paidPackageProducts,loadSchools,refreshSchoolFacts,codeActionBusy,packageProductsLoading,packageProductsError}=useSchoolsAdmin();
 const [page,setPage]=useState(1);
 const [revision,setRevision]=useState(0);
 const [dialog,setDialog]=useState<'grant'|CommerceEntitlement|null>(null);
 const [result,setResult]=useState<{key:string;grants:CommerceEntitlement[];hasMore:boolean;error:string}|null>(null);
 const key=JSON.stringify([schoolId,page,revision]);
 const current=result?.key===key?result:null;
 const loading=!current, error=current?.error||'',grants=current?.grants||[];
 useEffect(()=>{
  const ctrl=new AbortController();
  queueMicrotask(()=>{
   if(ctrl.signal.aborted)return;
   void commerceClient.schoolEntitlements(schoolId,page,20,ctrl.signal).then(response=>{
    if(ctrl.signal.aborted)return;
    if(!Array.isArray(response.items)||response.page!==page||response.limit!==20||typeof response.hasMore!=='boolean'||
      response.items.length>20||(response.hasMore&&response.items.length!==20)||
      response.items.some(item=>!item||typeof item.id!=='string'||!item.id||item.schoolId!==schoolId||item.subjectType!=='school'||
       typeof item.productId!=='string'||!item.productId||!['active','revoked','expired'].includes(item.status)||!Number.isInteger(item.revision)||item.revision<1||
       !validGrantPeriod(item))||
       new Set(response.items.map(item=>item.id)).size!==response.items.length)throw new Error('تعذّر التحقق من صفحة منح المدرسة.');
    setResult({key,grants:response.items,hasMore:response.hasMore,error:''});
   }).catch(e=>{if(!ctrl.signal.aborted)setResult({key,grants:[],hasMore:false,error:e instanceof Error?e.message:'تعذّر تحميل منح المدرسة.'})});
  });
  return()=>ctrl.abort();
 },[schoolId,key,page]);
 const now=Date.now();
 const eligible=paidPackageProducts.filter(product=>product.package);
 function move(next:number){setPage(next);setRevision(value=>value+1)}
 function saved(){refreshSchoolFacts();setDialog(null);setRevision(value=>value+1);setPage(1);void loadSchools();}
 return <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm space-y-4" aria-label="منح الاشتراك المدرسي">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <div><h2 className="text-lg font-black">اشتراك المدرسة المباشر</h2><p className="text-xs text-gray-500">خيار بديل عن توزيع الأكواد: اعتماد باقة للمدرسة وفق عقدها. حالة السريان حسب وقت العرض، والتواريخ بتوقيت الرياض؛ الخادم يحدد الوصول الفعلي.</p></div>
   <button type="button" disabled={loading||Boolean(error)||codeActionBusy||packageProductsLoading||Boolean(packageProductsError)||!eligible.length} onClick={()=>setDialog('grant')} className="min-h-10 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white disabled:opacity-50">منح باقة للمدرسة</button>
  </div>
  {loading?<p role="status" className="text-sm">جارٍ تحميل المنح...</p>:error?<p role="alert" className="text-sm text-rose-700">{error} <button type="button" className="underline" onClick={()=>setRevision(value=>value+1)}>أعد المحاولة</button></p>:!grants.length?<p className="text-sm text-gray-500">{page===1?'لم تُعتمد منحة اشتراك مباشرة لهذه المدرسة بعد.':'لا توجد منح في هذه الصفحة.'}</p>:grants.map(grant=>{
   const product=packageProducts.find(item=>item.id===grant.productId);
   const period=describeGrantPeriod(grant,now);
   return <div key={grant.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
    <div><p className="font-bold">{product?.name||(packageProductsLoading||packageProductsError?'اسم الباقة غير متاح حاليًا':'باقة سابقة')}</p><p className="text-xs text-gray-600">{period.label} · البداية {grantDateLabel(grant.startsAt)} · {grant.expiresAt?'الانتهاء '+grantDateLabel(grant.expiresAt):'دون تاريخ انتهاء'} · {product?.package?.seatCapacity===null?'وصول تلقائي':product?.package?.seatCapacity?`سعة ${product.package.seatCapacity} مقعد`:'راجع تفاصيل الباقة'}</p></div>
    {period.canRevoke&&<button type="button" disabled={codeActionBusy} onClick={()=>setDialog(grant)} className="min-h-10 rounded-lg border border-rose-200 px-3 text-xs text-rose-700">إلغاء منحة المدرسة</button>}
   </div>;
  })}
  <div className="flex justify-between text-xs"><button disabled={loading||page===1||Boolean(dialog)} type="button" onClick={()=>move(page-1)}>السابق</button><span>صفحة المنح {page}</span><button disabled={loading||!current?.hasMore||Boolean(dialog)} type="button" onClick={()=>move(page+1)}>التالي</button></div>
  {dialog==='grant'&&<GrantDialog schoolId={schoolId} products={eligible} onClose={()=>setDialog(null)} onSaved={saved} onUncertain={refreshSchoolFacts}/>}
  {dialog&&dialog!=='grant'&&<RevokeDialog grant={dialog} onClose={()=>setDialog(null)} onSaved={saved} onUncertain={refreshSchoolFacts}/>}
 </section>;
}
