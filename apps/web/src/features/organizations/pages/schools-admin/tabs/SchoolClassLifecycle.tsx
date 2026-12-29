import { useEffect,useState,useRef } from 'react';
import { useAuth } from '../../../../auth/state/AuthProvider';
import { organizationsClient,type SchoolClass } from '../../../api/organizations-client';

type Action='edit'|'archive'|'restore';
function ClassDialog({schoolId,item,action,onClose,onSaved}:{
 schoolId:string;item:SchoolClass;action:Action;onClose:()=>void;onSaved:()=>void;
}){
 const ref=useRef<HTMLDialogElement>(null);
 const pending=useRef(false);
 const [name,setName]=useState(item.name);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const {getCsrfToken}=useAuth();
 const title=action==='edit'?'تعديل الفصل':action==='archive'?'أرشفة الفصل':'إعادة فتح الفصل';
 useEffect(()=>{const current=ref.current;current?.showModal();return()=>{if(current?.open)current.close();};},[]);
 async function save(){
  if(pending.current)return;
  pending.current=true;setBusy(true);setError('');
  try{
   const csrf=await getCsrfToken();
   if(action==='archive'){
    const result=await organizationsClient.archiveClass(schoolId,item.id,csrf);
    if(result.class.id!==item.id||result.class.schoolId!==schoolId||result.class.status!=='archived')throw new Error('تعذّر تأكيد الأرشفة.');
   }else{
    const result=await organizationsClient.updateClass(schoolId,item.id,action==='edit'?{name:name.trim()}:{status:'active'},csrf);
    if(result.class.id!==item.id||result.class.schoolId!==schoolId||(action==='edit'?result.class.name!==name.trim():result.class.status!=='active'))throw new Error('تعذّر تأكيد تحديث الفصل.');
   }
   onSaved();
  }catch(cause){setError(cause instanceof Error?cause.message:'تعذّر تحديث الفصل.');}
  finally{pending.current=false;setBusy(false);}
 }
 return <dialog ref={ref} aria-label={title} dir="rtl" className="m-auto w-[min(94vw,440px)] max-h-[90dvh] overflow-auto rounded-2xl bg-white p-5 shadow-xl backdrop:bg-black/50" onCancel={event=>{event.preventDefault();if(!pending.current)onClose();}}>
  <h3 className="text-lg font-black mb-4">{title}</h3>
  <form onSubmit={event=>{event.preventDefault();void save();}} className="space-y-4">
   {action==='edit'?<label className="block text-sm">اسم الفصل<input required maxLength={160} value={name} onChange={event=>setName(event.target.value)} disabled={busy} className="w-full rounded-lg border p-2"/></label>:<p className="text-sm leading-6">{action==='archive'?<>سيُؤرشف الفصل «{item.name}» وتُلغى تسكيناته وإسنادات المعلمين والمشرفين فيه. تبقى حسابات الطلاب ودرجاتهم وسجلات المدرسة محفوظة.</>:<>سيُعاد فتح الفصل «{item.name}» دون إعادة تكليف المعلمين والمشرفين أو تسكين الطلاب السابقين تلقائياً. تُحسب سعته ضمن العقد الحالي.</>}</p>}
   {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
   <div className="flex justify-end gap-2">
    <button type="button" disabled={busy} onClick={onClose} className="min-h-10 rounded-lg border px-4">إلغاء</button>
    <button type="submit" disabled={busy||(action==='edit'&&(!name.trim()||name.trim()===item.name))} className="min-h-10 rounded-lg bg-indigo-600 px-4 text-white disabled:opacity-50">{busy?'جارٍ الحفظ...':action==='edit'?'حفظ':'تأكيد'}</button>
   </div>
  </form>
 </dialog>;
}
export function SchoolClassLifecycle({schoolId,selected,onSaved}:{schoolId:string;selected?:SchoolClass;onSaved:()=>void}){
 const [showArchived,setShowArchived]=useState(false);
 const [archived,setArchived]=useState<SchoolClass[]>([]);
 const [total,setTotal]=useState(0);
 const [page,setPage]=useState(1);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [choice,setChoice]=useState<{item:SchoolClass;action:Action}|null>(null);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  if(!showArchived)return;
  const abort=new AbortController();setLoading(true);setError('');
  void organizationsClient.archivedClasses(schoolId,page,abort.signal).then(result=>{if(!abort.signal.aborted){setArchived(result.classes);setTotal(result.pagination.total);setLoading(false);}}).catch(()=>{if(!abort.signal.aborted){setError('تعذر تحميل الفصول المؤرشفة.');setLoading(false);}});
  return()=>abort.abort();
 },[schoolId,showArchived,page,revision]);
 const button='min-h-10 rounded-lg border px-3 text-xs font-bold';
 return <div className="space-y-3">
  <div className="flex flex-wrap gap-2">
   {selected&&<>
    <button type="button" className={button} onClick={()=>setChoice({item:selected,action:'edit'})}>تعديل الفصل</button>
    <button type="button" className={button+' text-rose-700'} onClick={()=>setChoice({item:selected,action:'archive'})}>أرشفة الفصل</button>
   </>}
   <button type="button" aria-expanded={showArchived} onClick={()=>setShowArchived(value=>!value)} className={button}>الفصول المؤرشفة</button>
  </div>
  {showArchived&&<section aria-label="الفصول المؤرشفة" className="rounded-xl border p-3 space-y-2">
   {loading?<p role="status">جارٍ التحميل...</p>:error?<p role="alert">{error} <button type="button" className="underline" onClick={()=>setRevision(value=>value+1)}>إعادة المحاولة</button></p>:archived.length?archived.map(item=><div key={item.id} className="flex items-center justify-between gap-2"><span>{item.name}</span><button type="button" onClick={()=>setChoice({item,action:'restore'})} className={button}>إعادة فتح الفصل</button></div>):<p className="text-sm">لا توجد فصول مؤرشفة.</p>}
   {total>50&&<div className="flex justify-between text-sm"><button disabled={page===1||loading} type="button" onClick={()=>setPage(page-1)}>السابق</button><span>{page}/{Math.ceil(total/50)}</span><button disabled={page*50>=total||loading} type="button" onClick={()=>setPage(page+1)}>التالي</button></div>}
  </section>}
  {choice&&<ClassDialog schoolId={schoolId} item={choice.item} action={choice.action} onClose={()=>setChoice(null)} onSaved={()=>{setChoice(null);onSaved();}}/>}
 </div>;
}
