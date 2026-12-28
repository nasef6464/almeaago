import { useState,useEffect,useRef } from 'react';
import { authClient } from '../../../../auth/api/auth-client';
import type { AdminUser } from '../../../../auth/api/auth-types';
import { useAuth } from '../../../../auth/state/AuthProvider';
import { organizationsClient,type SupervisorPlacement,type SchoolClass } from '../../../api/organizations-client';

function PlacementDialog({schoolId,classes,initial,onClose,onSaved}:{
 schoolId:string;classes:SchoolClass[];initial?:SupervisorPlacement;onClose:()=>void;onSaved:()=>void;
}){
 const ref=useRef<HTMLDialogElement>(null);
 const pending=useRef(false);
 const {getCsrfToken}=useAuth();
 const [search,setSearch]=useState('');
 const [users,setUsers]=useState<AdminUser[]>([]);
 const [userId,setUserId]=useState(initial?.userId||'');
 const [scope,setScope]=useState<SupervisorPlacement['scope']>(initial?.scope||'classes');
 const [classIds,setClassIds]=useState(initial?.classIds||[]);
 const [enrollmentLimit,setEnrollmentLimit]=useState(initial?.enrollmentLimit??0);
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{const current=ref.current;current?.showModal();return()=>{if(current?.open)current.close();};},[]);
 useEffect(()=>{
  if(initial)return;
  const abort=new AbortController();
  setUsers([]);setUserId('');setLoading(true);
  const timer=window.setTimeout(()=>{
   void authClient.adminListUsers({role:'supervisor',isActive:true,search,limit:30},abort.signal).then(result=>{
    if(!abort.signal.aborted){setUsers(result.users);setLoading(false);setError('');}
   }).catch(()=>{if(!abort.signal.aborted){setError('تعذّر البحث عن المشرفين.');setLoading(false);}});
  },250);
  return()=>{clearTimeout(timer);abort.abort();};
 },[search,initial]);
 const validClasses=classes.filter(item=>item.status==='active');
 async function save(){
  if(pending.current)return;
  pending.current=true;setBusy(true);setError('');
  try{
   const csrf=await getCsrfToken();
   const selected=scope==='classes'?[...classIds].sort():[];
   const result=await organizationsClient.setSupervisorPlacement(schoolId,userId,{scope,classIds:selected,enrollmentLimit:scope==='none'?0:enrollmentLimit},csrf);
   if(result.supervisor.userId!==userId||result.supervisor.scope!==scope||JSON.stringify([...result.supervisor.classIds].sort())!==JSON.stringify(selected))throw new Error('unconfirmed');
   onSaved();
  }catch(err){setError(err instanceof Error?err.message:'تعذّر تأكيد التسكين. تحقق من الحساب والفصول ثم أعد المحاولة.');}
  finally{pending.current=false;setBusy(false);}
 }
 return <dialog ref={ref} aria-label="تسكين مشرف" dir="rtl" className="m-auto w-[min(94vw,500px)] max-h-[90dvh] overflow-auto rounded-2xl bg-white p-5 shadow-xl backdrop:bg-black/50" onCancel={event=>{event.preventDefault();if(!pending.current)onClose();}}>
  <h3 className="text-lg font-black mb-4">تسكين مشرف</h3>
  <form onSubmit={event=>{event.preventDefault();void save();}} className="space-y-3">
   {initial?<p className="font-bold break-all">{initial.name} ({initial.email})</p>:<>
    <input type="search" aria-label="بحث عن مشرف" value={search} onChange={event=>setSearch(event.target.value)} disabled={busy} placeholder="اسم المشرف أو بريده الإلكتروني" className="w-full rounded-lg border p-2"/>
    <div className="max-h-44 overflow-auto space-y-2">
     {users.map(item=><button type="button" key={item.id} aria-pressed={userId===item.id} onClick={()=>setUserId(item.id)} disabled={busy} className={'w-full rounded-lg border p-2 text-right '+(userId===item.id?'bg-indigo-50 border-indigo-600':'')}><span className="block font-bold">{item.name}</span><span className="block break-all text-xs">{item.email}</span></button>)}
     {!loading&&!users.length&&<p className="text-sm">لا توجد حسابات مطابقة.</p>}
    </div>
   </>}
   <fieldset className="space-y-2 rounded-lg border p-3" disabled={busy}>
    <legend className="font-bold">نطاق الإشراف داخل المدرسة</legend>
    <label className="flex items-center gap-2"><input type="radio" name="scope" checked={scope==='classes'} onChange={()=>setScope('classes')}/> فصول محددة</label>
    {scope==='classes'&&<div className="max-h-48 overflow-auto space-y-2">{validClasses.map(item=><label key={item.id} className="flex items-center gap-2"><input type="checkbox" checked={classIds.includes(item.id)} onChange={event=>setClassIds(current=>event.target.checked?[...current,item.id]:current.filter(id=>id!==item.id))}/>{item.name}</label>)}</div>}
    <label className="flex items-center gap-2"><input type="radio" name="scope" checked={scope==='school'} onChange={()=>setScope('school')}/> المدرسة كاملة</label>
    {initial&&<label className="flex items-center gap-2 text-rose-700"><input type="radio" name="scope" checked={scope==='none'} onChange={()=>setScope('none')}/> إلغاء الإشراف في هذه المدرسة فقط</label>}
   </fieldset>
   <p className="text-xs text-gray-500">يُطبّق التغيير على هذه المدرسة فقط، دون تعديل صلاحيات المشرف في المدارس الأخرى.</p>
   {scope!=='none'&&<label className="block text-sm font-bold">الحد التراكمي لإضافة الطلاب
    <input aria-label="الحد التراكمي لإضافة الطلاب" type="number" min={0} max={100000} value={enrollmentLimit} disabled={busy} onChange={e=>setEnrollmentLimit(Number(e.target.value))} className="mt-1 w-full rounded-lg border p-2"/>
    <small className="block mt-1 text-slate-500">صفر = لا يسمح بالإضافة. المستهلك سابقًا: {initial?.enrollmentUsed??0}. لا تعيد الإزالة أو النقل المقاعد المستهلكة للمشرف.</small>
   </label>}
   {loading&&<p role="status" className="text-sm">جارٍ التحميل...</p>}
   {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
   <div className="flex justify-end gap-2">
    <button type="button" disabled={busy} onClick={onClose} className="min-h-10 rounded-lg border px-4">إلغاء</button>
    <button type="submit" disabled={busy||loading||!userId||(scope==='classes'&&(!classIds.length||classIds.some(id=>!validClasses.some(item=>item.id===id))))} className="min-h-10 rounded-lg bg-indigo-600 px-4 text-white disabled:opacity-50">{busy?'جارٍ الحفظ...':'حفظ التسكين'}</button>
   </div>
  </form>
 </dialog>;
}

export function SchoolSupervisorPlacement({schoolId,classes}:{schoolId:string;classes:SchoolClass[]}){
 const [items,setItems]=useState<SupervisorPlacement[]>([]);
 const [page,setPage]=useState(1);
 const [total,setTotal]=useState(0);
 const [revision,setRevision]=useState(0);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [open,setOpen]=useState<{initial?:SupervisorPlacement}|null>(null);
 useEffect(()=>{
  const abort=new AbortController();
  setLoading(true);setError('');setItems([]);
  void organizationsClient.supervisorPlacements(schoolId,page,abort.signal).then(result=>{
   if(!abort.signal.aborted){setItems(result.supervisors);setTotal(result.total);setLoading(false);if(page>1&&(page-1)*50>=result.total)setPage(Math.max(1,Math.ceil(result.total/50)));}
  }).catch(()=>{if(!abort.signal.aborted){setLoading(false);setError('تعذر تحميل تكليفات المشرفين.');}});
  return()=>abort.abort();
 },[schoolId,page,revision]);
 return <div className="rounded-2xl border border-gray-100 bg-gray-50 p-4 space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-black text-gray-800">المشرفون ونطاق الإشراف</h3><button type="button" onClick={()=>setOpen({})} className="min-h-10 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white">تسكين مشرف</button></div>
  {loading?<p role="status" className="text-sm">جارٍ التحميل...</p>:error?<p role="alert" className="text-sm text-rose-700">{error} <button type="button" onClick={()=>setRevision(value=>value+1)} className="underline">أعد المحاولة</button></p>:!items.length?<p className="text-xs text-gray-500">لم يتم تسكين مشرف بعد.</p>:items.map(item=><div key={item.userId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3 border">
   <div className="min-w-0"><p className="text-sm font-bold">{item.name}</p><p className="break-all text-xs text-gray-600">{item.email}</p><p className="text-xs">إضافة الطلاب: {item.enrollmentLimit? `${item.enrollmentUsed??0}/${item.enrollmentLimit}` : "غير مفوض"}</p><p className="text-xs">{item.scope==='school'?'المدرسة كاملة':item.scope==='none'?'لا يوجد نطاق مفوض':item.classIds.map(id=>classes.find(cls=>cls.id===id)?.name||'فصل غير متاح').join('، ')}</p></div>
   <button type="button" onClick={()=>setOpen({initial:item})} className="min-h-10 rounded-lg border px-3 text-xs">تعديل التسكين</button>
  </div>)}
  {total>50&&<div className="flex justify-between"><button disabled={loading||page===1} onClick={()=>setPage(page-1)} type="button">السابق</button><span>{page} / {Math.ceil(total/50)}</span><button disabled={loading||page*50>=total} onClick={()=>setPage(page+1)} type="button">التالي</button></div>}
  {open&&<PlacementDialog schoolId={schoolId} classes={classes} initial={open.initial} onClose={()=>setOpen(null)} onSaved={()=>{setOpen(null);setRevision(value=>value+1);}}/>}
 </div>;
}
