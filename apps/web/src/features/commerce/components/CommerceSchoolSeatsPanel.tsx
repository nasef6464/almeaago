import {ShieldCheck} from 'lucide-react';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {useAuth} from '../../auth/state/AuthProvider';
import {organizationsClient,type SchoolClass} from '../../organizations/api/organizations-client';
import {useScopedStudentPage,type TeacherRosterStudent} from '../../organizations/hooks/useScopedStudentPage';
import {ScopedRosterControls} from '../../organizations/components/ScopedRosterControls';
import {commerceClient} from '../api/commerce-client';
import {CommerceSchoolGrantDirectory} from './CommerceSchoolGrantDirectory';
import type {CommerceEntitlement,CommerceSchoolSeat} from '../api/commerce-types';

type Props={
 actorId:string;entitlements:CommerceEntitlement[];loading:boolean;error:string;onRetry:()=>void;refreshKey:string;
 onChanged:()=>void;schoolNameById:Map<string,string>;productNameById:Map<string,string>;
};

export function CommerceSchoolSeatsPanel({actorId,entitlements,loading,error,onRetry,onChanged,schoolNameById,productNameById,refreshKey}:Props){
 const[entitlementId,setEntitlementId]=useState('');
 const[scoped,setScoped]=useState(false);
 const options=entitlements.filter(x=>x.subjectType==='school'&&x.status==='active'&&x.schoolId);
 const selected=options.find(x=>x.id===entitlementId);
 return <section aria-label="مقاعد المدارس المحدودة" className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm">
  <div className="flex items-center gap-2 font-black"><ShieldCheck size={18}/>مقاعد المدارس المحدودة</div>
  <p className="text-xs font-bold leading-6 text-gray-500">اختر منحة حديثة أو ابحث في منح مدرسة محددة، ثم الفصل والطالب من العضوية النشطة. يعيد الخادم التحقق من العضوية والسعة؛ لا يُغيّر ذلك عضوية المدرسة.</p>
  <button type="button" onClick={()=>{setEntitlementId('');setScoped(v=>!v)}} className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-black text-indigo-800">{scoped?'العودة إلى المنح الحديثة':'البحث في منح مدرسة محددة'}</button>
  {scoped?<CommerceSchoolGrantDirectory actorId={actorId} refreshKey={refreshKey} globalLoading={loading} productNameById={productNameById} renderSeats={(grant,grantLoading)=><ScopedSchoolSeats key={JSON.stringify([actorId,grant.id,grant.schoolId])} actorId={actorId} entitlement={grant} grantLoading={grantLoading} onChanged={onChanged}/>}/>:<>
  <p className="text-xs text-gray-600">هذه الخيارات من آخر 50 منحة عامة فقط، وليست جميع منح المدارس.</p>
  {error?<div role="alert" className="text-sm font-bold text-rose-700">{error} <button type="button" className="underline" onClick={onRetry}>إعادة تحميل المنح</button></div>:null}
  {loading?<p role="status" className="text-sm">جارٍ تحديث المنح…</p>:null}
  <select aria-label="منحة المدرسة للمقاعد" value={selected?selected.id:''} disabled={loading||Boolean(error)} onChange={e=>setEntitlementId(e.target.value)} className="w-full rounded-xl border p-2.5 disabled:opacity-50">
   <option value="">اختر منحة مدرسة</option>{options.map(x=><option key={x.id} value={x.id}>{schoolNameById.get(x.schoolId)||'مدرسة غير مسماة في القائمة'} · {productNameById.get(x.productId)||'باقة غير مسماة في القائمة'}</option>)}
  </select>
  {!error&&!loading&&entitlementId&&!selected&&<p role="status" className="text-sm">المنحة المختارة غير متاحة الآن في صفحة المنح الحالية. اختر منحة أخرى.</p>}
  {!error&&selected&&<ScopedSchoolSeats key={JSON.stringify([actorId,selected.id,selected.schoolId])} actorId={actorId} entitlement={selected} grantLoading={loading} onChanged={onChanged}/>}
  </>}
 </section>
}

function ScopedSchoolSeats({actorId,entitlement,grantLoading,onChanged}:{actorId:string;entitlement:CommerceEntitlement;grantLoading:boolean;onChanged:()=>void}){
 const{getCsrfToken}=useAuth();
 const schoolId=entitlement.schoolId,entitlementId=entitlement.id;
 const[classes,setClasses]=useState<SchoolClass[]>([]);const[classId,setClassId]=useState('');
 const[classLoading,setClassLoading]=useState(true);const[classError,setClassError]=useState('');const[classRetry,setClassRetry]=useState(0);
 const[student,setStudent]=useState<TeacherRosterStudent>();
 const[seats,setSeats]=useState<CommerceSchoolSeat[]>([]);const[page,setPage]=useState(1);const[hasMore,setHasMore]=useState(false);
 const[loading,setLoading]=useState(true);const[listError,setListError]=useState('');const[reload,setReload]=useState(0);
 const[saving,setSaving]=useState('');const[error,setError]=useState('');const[notice,setNotice]=useState('');
 const mounted=useRef(false),ticket=useRef<{grantGeneration:number}|undefined>(undefined);
 const grantGeneration=useRef(0),locked=useRef(grantLoading);locked.current=grantLoading;
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;ticket.current=undefined}},[]);
 useLayoutEffect(()=>{if(grantLoading)grantGeneration.current++},[grantLoading]);
 useEffect(()=>{
  const controller=new AbortController();setClassLoading(true);setClassError('');setClasses([]);setClassId('');setStudent(undefined);
  organizationsClient.allActiveClasses(schoolId,controller.signal).then(result=>{
   if(controller.signal.aborted)return;
   if(!Array.isArray(result.classes)||result.classes.some(c=>!c||!c.id||typeof c.name!=='string'||!c.name.trim()||c.schoolId!==schoolId||c.status!=='active')||new Set(result.classes.map(c=>c.id)).size!==result.classes.length)throw new Error('تعذر التحقق من فصول المدرسة.');
   setClasses(result.classes);
  }).catch(e=>{if(!controller.signal.aborted)setClassError(e instanceof Error?e.message:'تعذر تحميل الفصول.')})
   .finally(()=>{if(!controller.signal.aborted)setClassLoading(false)});
  return()=>controller.abort();
 },[schoolId,classRetry]);
 const fixedClass=classes.find(c=>c.id===classId);
 const roster=useScopedStudentPage({actorId,schoolId,classes:fixedClass?[{id:fixedClass.id,name:fixedClass.name}]:[]});
 const chosen=student&&fixedClass?student:undefined;
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setListError('');setSeats([]);setHasMore(false);
  commerceClient.schoolSeats(entitlementId,page,50,controller.signal).then(r=>{
   if(controller.signal.aborted)return;
   if(!Array.isArray(r.items)||r.page!==page||r.limit!==50||typeof r.hasMore!=='boolean'||r.items.length>50||(r.hasMore&&r.items.length!==50)||r.items.some(row=>!row||typeof row.id!=='string'||!row.id||row.schoolEntitlementId!==entitlementId||typeof row.userId!=='string'||!row.userId||typeof row.userEntitlementId!=='string'||!row.userEntitlementId||!['active','revoked'].includes(row.status)||!Number.isSafeInteger(row.revision)||row.revision<1||(row.userName!==undefined&&typeof row.userName!=='string')||typeof row.createdAt!=='string'||!Number.isFinite(Date.parse(row.createdAt)))||new Set(r.items.map(row=>row.id)).size!==r.items.length)throw new Error('تعذر التحقق من قائمة المقاعد للمنحة المختارة.');
   setSeats(r.items);setHasMore(r.hasMore);
  }).catch(e=>{if(!controller.signal.aborted)setListError(e instanceof Error?e.message:'تعذر تحميل المقاعد.')}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
  return()=>controller.abort();
 },[entitlementId,page,reload]);
 const begin=(key:string)=>{if(ticket.current||locked.current)return;const token={grantGeneration:grantGeneration.current};ticket.current=token;setSaving(key);setError('');setNotice('');return token};
 const current=(token:object)=>mounted.current&&ticket.current===token;
 const canDispatch=(token:{grantGeneration:number})=>current(token)&&!locked.current&&token.grantGeneration===grantGeneration.current;
 const verifyDispatch=(token:{grantGeneration:number})=>{
  if(canDispatch(token))return true;
  if(current(token))setNotice('تغيّرت قائمة المنح أثناء التحقق. راجع المنحة المختارة ثم حاول مرة أخرى.');
  return false;
 };
 const finish=(token:object)=>{if(current(token)){ticket.current=undefined;setSaving('')}};
 const reloadLatest=()=>{setPage(1);setReload(x=>x+1);onChanged()};
 const changePage=(n:number)=>{if(loading||saving||n<1||n>10000||n===page)return;setLoading(true);setListError('');setSeats([]);setHasMore(false);setPage(n)};
 const uncertain=(e:unknown)=>{const status=(e as {status?:number}|null)?.status;return !status||status>=500||status===408};

 async function assign(){
  if(!fixedClass||!chosen)return;const token=begin('seat');if(!token)return;
  let dispatched=false;
  try{
   const csrf=await getCsrfToken();if(!verifyDispatch(token))return;
   dispatched=true;await commerceClient.assignSchoolSeat(entitlementId,chosen.id,csrf);
   if(!current(token))return;setStudent(undefined);setNotice('تم تخصيص المقعد وربط منحة مستخدم قابلة للتدقيق.');reloadLatest();
  }catch(e){if(current(token)){
   if(dispatched&&uncertain(e)){setStudent(undefined);setNotice('تعذر التأكد من تخصيص المقعد. راجع أحدث قائمة قبل المحاولة مرة أخرى.');reloadLatest()}
   else setError(e instanceof Error?e.message:'تعذر تخصيص المقعد');
  }}finally{finish(token)}
 }
 async function revoke(row:CommerceSchoolSeat){
  if(row.schoolEntitlementId!==entitlementId||row.status!=='active'||!seats.some(seat=>seat.id===row.id&&seat.revision===row.revision))return;
  const token=begin(row.id);if(!token)return;let dispatched=false;
  try{
   const csrf=await getCsrfToken();if(!verifyDispatch(token))return;
   dispatched=true;await commerceClient.revokeSchoolSeat(row,'إلغاء مقعد من الإدارة',csrf);
   if(!current(token))return;setNotice('تم إلغاء المقعد والمنحة المرتبطة.');setReload(x=>x+1);onChanged();
  }catch(e){if(current(token)){
   if(dispatched&&uncertain(e)){setNotice('تعذر التأكد من إلغاء المقعد. راجع أحدث قائمة.');setReload(x=>x+1);onChanged()}
   else setError(e instanceof Error?e.message:'تعذر إلغاء المقعد');
  }}finally{finish(token)}
 }

 return <div className="space-y-3">
  {error&&<p role="alert" className="rounded-lg bg-rose-50 p-2 text-sm font-bold text-rose-700">{error}</p>}
  {notice&&<p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm font-bold text-emerald-800">{notice}</p>}
  {classError&&<p role="alert" className="text-sm font-bold text-rose-700">{classError} <button type="button" disabled={Boolean(saving)} className="underline" onClick={()=>setClassRetry(x=>x+1)}>إعادة تحميل الفصول</button></p>}
  {classLoading&&<p role="status" className="text-sm">جارٍ تحميل فصول المدرسة…</p>}
  {!classLoading&&!classError&&!classes.length&&<p role="status" className="text-sm">لا توجد فصول نشطة في هذه المدرسة.</p>}
  <fieldset disabled={Boolean(saving)||grantLoading} className="space-y-3">
   <label className="block text-xs font-bold">فصل المقعد<select aria-label="فصل المقعد" value={classId} disabled={classLoading||Boolean(classError)||!classes.length} onChange={e=>{setStudent(undefined);setClassId(e.target.value)}} className="mt-1 w-full rounded-xl border p-2.5 disabled:opacity-50"><option value="">اختر الفصل</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   {fixedClass&&<ScopedRosterControls roster={roster} classLabel="فصل المقعد" searchLabel="بحث عن طالب للمقعد" hideClassSelector/>}
   {roster.loading&&<p role="status" className="text-sm">جارٍ تحميل الطلاب…</p>}
   {roster.error&&<p role="alert" className="text-sm text-rose-700">تعذر تحميل الطلاب. <button type="button" onClick={roster.retry} className="underline">إعادة المحاولة</button></p>}
   {!roster.loading&&!roster.error&&roster.total===0&&<p role="status" className="text-sm">لا يوجد طلاب مطابقون في هذا الفصل.</p>}
   <label className="block text-xs font-bold">طالب المقعد<select aria-label="طالب المقعد" value={roster.students.some(s=>s.id===chosen?.id)?chosen!.id:''} disabled={!fixedClass||roster.loading||roster.error} onChange={e=>setStudent(roster.students.find(s=>s.id===e.target.value))} className="mt-1 w-full rounded-xl border p-2.5 disabled:opacity-50"><option value="">اختر الطالب</option>{roster.students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   {chosen&&<p className="rounded-lg bg-indigo-50 p-2 text-sm font-bold">الطالب المحدد: {chosen.name} <button type="button" className="underline" onClick={()=>setStudent(undefined)}>إزالة الاختيار</button></p>}
   <button type="button" disabled={Boolean(saving)||grantLoading||!chosen||!fixedClass} onClick={()=>void assign()} className="rounded-xl bg-emerald-600 px-4 py-2.5 font-black text-white disabled:opacity-40">تخصيص مقعد</button>
  </fieldset>
  <section aria-label="المقاعد المخصصة" className="rounded-xl border">
   <div className="flex items-center justify-between p-3 border-b"><strong>المقاعد المخصصة لهذه المنحة</strong><button type="button" aria-label="تحديث المقاعد" disabled={loading||Boolean(saving)} onClick={()=>setReload(x=>x+1)} className="text-sm underline">تحديث</button></div>
   {loading?<p role="status" className="p-3 text-sm">جارٍ تحميل المقاعد…</p>:listError?<div role="alert" className="p-3 text-sm text-rose-700">{listError} <button type="button" className="underline" onClick={()=>setReload(x=>x+1)}>إعادة المحاولة</button></div>:!seats.length?<p className="p-3 text-sm text-gray-500">{page===1?'لا توجد مقاعد مخصصة لهذه المنحة.':'لا توجد مقاعد في هذه الصفحة.'}</p>:<div className="max-h-80 overflow-y-auto divide-y px-3">
    {seats.map(row=><div key={row.id} className="flex items-center justify-between gap-2 py-2 text-sm"><div><strong>{row.userName?.trim()||'اسم الطالب غير متاح'}</strong><p className="text-xs text-gray-500">{row.status==='active'?'نشط':'ملغى'} · {new Date(row.createdAt).toLocaleDateString('ar-SA')}</p></div>{row.status==='active'&&<button type="button" aria-label={'إلغاء مقعد '+(row.userName?.trim()||'طالب غير مسمى')} disabled={Boolean(saving)||grantLoading||!row.userName?.trim()} onClick={()=>void revoke(row)} className="rounded-lg border border-rose-200 px-2 py-1 text-xs font-black text-rose-700 disabled:opacity-50">إلغاء</button>}</div>)}
   </div>}
   <div className="flex items-center justify-between gap-2 border-t p-3 text-sm"><button type="button" aria-label="الصفحة السابقة للمقاعد" disabled={page<=1||loading||Boolean(saving)} onClick={()=>changePage(page-1)} className="rounded-lg border px-2 py-1 disabled:opacity-50">السابق</button><span>صفحة {page} · حتى 50 مقعدًا</span><button type="button" aria-label="الصفحة التالية للمقاعد" disabled={!hasMore||page>=10000||loading||Boolean(saving)} onClick={()=>changePage(page+1)} className="rounded-lg border px-2 py-1 disabled:opacity-50">التالي</button></div>
  </section>
 </div>
}
