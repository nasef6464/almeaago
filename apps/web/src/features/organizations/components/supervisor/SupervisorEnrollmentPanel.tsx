import { useEffect, useRef, useState } from 'react';
import { organizationsClient, type SchoolClass } from '../../api/organizations-client';
import { useAuth } from '../../../auth/state/AuthProvider';

type Quota = Awaited<ReturnType<typeof organizationsClient.supervisorEnrollmentQuota>>;
export function SupervisorEnrollmentPanel({schoolId,classes,onAdded}:{schoolId:string;classes:SchoolClass[];onAdded:()=>void}){
 const {getCsrfToken}=useAuth();
 const [quota,setQuota]=useState<Quota>();
 const [retry,setRetry]=useState(0);
 const [error,setError]=useState('');
 const [success,setSuccess]=useState('');
 const [open,setOpen]=useState(false);
 const [name,setName]=useState('');
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [classId,setClassId]=useState('');
 const pending=useRef(false);
 const [busy,setBusy]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  if(!schoolId)return;
  const ctrl=new AbortController();setQuota(undefined);
  organizationsClient.supervisorEnrollmentQuota(schoolId,ctrl.signal)
    .then(data=>{if(!ctrl.signal.aborted)setQuota(data);})
    .catch(()=>{if(!ctrl.signal.aborted)setQuota(undefined);});
  return()=>ctrl.abort();
 },[schoolId,retry]);
 useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal();},[open]);
 async function save(){
  if(pending.current||!classes.some(c=>c.id===classId&&c.status==='active'))return;
  pending.current=true;setBusy(true);setError('');setSuccess('');
  try{
   const csrf=await getCsrfToken();
   await organizationsClient.supervisorAddStudent(schoolId,{name,email,password,classId},csrf);
   setOpen(false);setName('');setEmail('');setPassword('');setClassId('');
   setSuccess('تم تسجيل الطالب في الفصل المحدد.');setRetry(v=>v+1);onAdded();
  }catch(err){setError(err instanceof Error?err.message:'تعذر تسجيل الطالب.');}
  finally{pending.current=false;setBusy(false);}
 }
 if(!quota?.allowed)return null;
 return <section className="rounded-xl border border-indigo-100 bg-indigo-50 p-3" aria-label="تفويض إضافة الطلاب">
  <div className="flex flex-wrap justify-between gap-3">
   <div><p className="font-black text-sm">إضافة الطلاب المفوضة</p><p className="text-xs">المستخدم {quota.used} من {quota.limit} · المتبقي {quota.remaining}</p></div>
   <button type="button" onClick={()=>{setError('');setOpen(true);}} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-bold text-white">إضافة طالب</button>
  </div>
  {success&&<p role="status" className="mt-2 text-emerald-800">{success}</p>}
  {open&&<dialog ref={dialog} aria-label="إضافة طالب بإشرافك" onCancel={e=>{e.preventDefault();if(!busy)setOpen(false);}} dir="rtl" className="m-auto w-[94%] max-w-md rounded-2xl bg-white p-5 text-sm shadow-xl backdrop:bg-black/50">
   <h3 className="mb-2 font-black text-lg">إضافة طالب بإشرافك</h3>
   {quota.remaining===0&&<p className="text-amber-800">تم استهلاك التفويض. يمكنك إعادة محاولة تسجيل الطالب نفسه عند انقطاع الاتصال، ولن يسمح النظام لطالب جديد بتجاوز الحد.</p>}
   <form className="space-y-3" onSubmit={e=>{e.preventDefault();void save();}}>
    <label className="block">اسم الطالب<input required minLength={2} maxLength={120} value={name} onChange={e=>setName(e.target.value)} className="block w-full rounded-lg border p-2"/></label>
    <label className="block">البريد الإلكتروني<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} className="block w-full rounded-lg border p-2"/></label>
    <label className="block">كلمة المرور الأولية<input required type="password" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} className="block w-full rounded-lg border p-2"/></label>
    <label className="block">الفصل<select aria-label="الفصل" required value={classId} onChange={e=>setClassId(e.target.value)} className="block w-full rounded-lg border p-2"><option value="">اختر الفصل</option>{classes.filter(c=>c.status==='active').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    {error&&<p role="alert" className="text-rose-700">{error}</p>}
    <div className="flex gap-2"><button disabled={busy} type="button" onClick={()=>setOpen(false)} className="rounded-lg border px-4 py-2">إلغاء</button><button disabled={busy||!classId} type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-white disabled:opacity-50">حفظ الطالب</button></div>
   </form>
  </dialog>}
 </section>;
}
