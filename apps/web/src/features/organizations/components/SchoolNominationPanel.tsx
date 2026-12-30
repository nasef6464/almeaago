import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { nominationsClient, type Nomination } from '../../rewards/api/nominations-client';
import { organizationsClient, type TeacherWorkspaceAssignment } from '../api/organizations-client';

const label = 'flex flex-col gap-1 text-sm font-bold';
const control = 'w-full rounded-xl border border-slate-300 p-2 text-sm';
const action = 'rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50';
interface Props { schoolId: string; review?: boolean; assignments?: TeacherWorkspaceAssignment[] }
export function SchoolNominationPanel({schoolId,review=false,assignments=[]}:Props) {
  const {user}=useAuth();
  const [open,setOpen]=useState(false);
  if (!user?.roles.includes(review?'supervisor':'teacher') || !schoolId) return null;
  return <section aria-label="ترشيحات التميز للمراجعة" className="rounded-2xl border bg-white p-4" dir="rtl">
    <button type="button" className="font-bold text-indigo-700" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>ترشيحات التميز للمراجعة {open?'−':'+'}</button>
    <p className="mt-1 text-xs text-slate-600">مراجعة تربوية فقط؛ لا تتضمن درجات أو نقاطًا أو جوائز أو استحقاقًا ماليًا.</p>
    {open && <NominationContents key={JSON.stringify([user.id,schoolId,review])} schoolId={schoolId} review={review} assignments={assignments}/>}
  </section>;
}
function NominationContents({schoolId,review,assignments}:Required<Props>) {
  const {getCsrfToken}=useAuth();
  const [items,setItems]=useState<Nomination[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [more,setMore]=useState(false);
  const [assignmentId,setAssignmentId]=useState('');
  const [studentId,setStudentId]=useState('');
  const [reason,setReason]=useState('');
  const [students,setStudents]=useState<{userId:string;name:string}[]>([]);
  const [studentPage,setStudentPage]=useState(1);
  const [studentPages,setStudentPages]=useState(1);
  const [rosterBusy,setRosterBusy]=useState(false);
  const [rosterError,setRosterError]=useState('');
  const requestId=useRef('');
  const active=useRef(true);
  const controller=useRef<AbortController|null>(null);
  const chosen=assignments.find(a=>a.assignmentId===assignmentId);
  const load=useCallback(async (before='')=>{
    controller.current?.abort();
    const ctrl=new AbortController();controller.current=ctrl;
    setBusy(true);setError('');
    try{
      const next=await nominationsClient.list(review,schoolId,before,ctrl.signal);
      if(!ctrl.signal.aborted){setItems(old=>before?[...old,...next]:next);setMore(next.length===30);}
    }catch{if(!ctrl.signal.aborted)setError('تعذر تحميل الترشيحات. أعد المحاولة.');}
    finally{if(!ctrl.signal.aborted)setBusy(false);}
  },[review,schoolId]);
  useEffect(()=>{active.current=true;void load();return ()=>{active.current=false;controller.current?.abort();};},[load]);
  const classId=chosen?.classId;
  useEffect(()=>{
    const ctrl=new AbortController();
    setStudents([]);setStudentId('');setRosterError('');
    if(!classId)return ()=>ctrl.abort();
    setRosterBusy(true);
    organizationsClient.roster(schoolId,{classId,role:'student',isActive:true,page:studentPage,limit:50},ctrl.signal).then(data=>{
      if(!ctrl.signal.aborted){setStudents(data.members);setStudentPages(data.pagination.totalPages);}
    }).catch(()=>{if(!ctrl.signal.aborted)setRosterError('تعذر تحميل طلاب هذا الفصل.');}).finally(()=>{if(!ctrl.signal.aborted)setRosterBusy(false);});
    return ()=>ctrl.abort();
  },[classId,schoolId,studentPage]);
  async function submit(){
    if(busy||!chosen||!studentId||!reason.trim())return;
    if(!requestId.current)requestId.current=crypto.randomUUID();
    setBusy(true);setError('');
    try{const token=await getCsrfToken();if(!active.current)return;
      await nominationsClient.submit({schoolId,classId:chosen.classId,subjectId:chosen.subjectId,studentId,reason:reason.trim(),requestId:requestId.current},token);
      if(active.current){setReason('');setStudentId('');requestId.current='';await load();}
    }catch{if(active.current)setError('لم يُحفظ الترشيح. تحقق من نطاقك أو وجود طلب سابق وأعد المحاولة.');}
    finally{if(active.current)setBusy(false);}
  }
  async function finish(id:string){
    if(busy)return;setBusy(true);setError('');
    try{const token=await getCsrfToken();if(!active.current)return;
      await nominationsClient.finish(id,review,token);
      if(active.current)await load();
    }catch{if(active.current)setError('تعذر تحديث حالة الترشيح. أعد المحاولة.');}
    finally{if(active.current)setBusy(false);}
  }
  const statuses={submitted:'بانتظار المراجعة',reviewed:'تمت المراجعة دون منح',withdrawn:'تم السحب'};
  const dateLabel=(value:string)=>new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{timeZone:'Asia/Riyadh',dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
  return <div className="mt-4 space-y-3">
    {!review && <form className="grid gap-3" onSubmit={event=>{event.preventDefault();void submit();}}>
      <label className={label}>الفصل والمادة<select className={control} value={assignmentId} disabled={busy} onChange={e=>{setAssignmentId(e.target.value);setStudentPage(1);setStudentId('');requestId.current='';}}><option value="">اختر تكليفًا قائمًا</option>{assignments.map(a=><option key={a.assignmentId} value={a.assignmentId}>{a.className} — {a.subjectName||'مادة'}</option>)}</select></label>
      <label className={label}>الطالب<select className={control} value={studentId} disabled={busy||rosterBusy||!chosen} onChange={e=>{setStudentId(e.target.value);requestId.current='';}}><option value="">اختر طالبًا</option>{students.map(st=><option key={st.userId} value={st.userId}>{st.name}</option>)}</select></label>
      {rosterBusy&&<p role="status">جارٍ تحميل طلاب الفصل…</p>}
      {rosterError&&<p role="alert">{rosterError}</p>}
      {studentPages>1&&<div className="flex gap-3"><button disabled={busy||rosterBusy||studentPage<=1} type="button" onClick={()=>setStudentPage(v=>v-1)}>السابق</button><span>{studentPage}/{studentPages}</span><button disabled={busy||rosterBusy||studentPage>=studentPages} type="button" onClick={()=>setStudentPage(v=>v+1)}>التالي</button></div>}
      <label className={label}>سبب الترشيح (دون درجات أو بيانات حساسة)<textarea className={control} maxLength={500} value={reason} disabled={busy} onChange={e=>{setReason(e.target.value);requestId.current='';}}/></label>
      <button className={action} disabled={busy||!chosen||!studentId||!reason.trim()} type="submit">حفظ ترشيح للمراجعة</button>
    </form>}
    {error&&<p role="alert" className="text-rose-700">{error}</p>}
    {busy&&<p role="status">جارٍ التحميل…</p>}
    {!busy&&items.length===0&&!error&&<p>لا توجد ترشيحات ضمن نطاقك الحالي.</p>}
    <ul className="space-y-2">{items.map(item=><li key={item.id} className="break-words rounded-xl border p-3">
      <p className="font-bold">{item.studentName||'طالب'} — {item.className||'فصل'} / {item.subjectName||'مادة'}</p>
      <p>{item.reason}</p><p className="text-sm">{statuses[item.status]}</p>
      <p className="text-xs text-slate-600">تاريخ الترشيح (الرياض): <time dateTime={item.createdAt} data-testid="nomination-created-at">{dateLabel(item.createdAt)}</time></p>
      {item.status!=='submitted'&&<p className="text-xs text-slate-600">{item.status==='reviewed'?'وقت تسجيل المراجعة':'وقت تسجيل السحب'} (الرياض): {item.finishedAt?<time dateTime={item.finishedAt} data-testid="nomination-finished-at">{dateLabel(item.finishedAt)}</time>:'غير متاح'}</p>}

      {item.status==='submitted'&&<button type="button" className={action} disabled={busy} onClick={()=>void finish(item.id)}>{review?'تسجيل المراجعة دون منح':'سحب الترشيح'}</button>}
    </li>)}</ul>
    {more&&items.length>0&&<button type="button" className="font-bold text-indigo-700" disabled={busy} onClick={()=>void load(items[items.length-1].id)}>تحميل المزيد</button>}
    <button type="button" disabled={busy} className="block text-sm text-indigo-700" onClick={()=>void load()}>تحديث القائمة</button>
  </div>;
}
