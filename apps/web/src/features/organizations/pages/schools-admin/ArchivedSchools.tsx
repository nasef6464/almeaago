import { useEffect,useRef,useState } from 'react';
import { organizationsClient,type SchoolSummary } from '../../api/organizations-client';
import { useAuth } from '../../../auth/state/AuthProvider';

function ReopenSchoolDialog({school,onSaved,onClose}:{school:SchoolSummary;onSaved:()=>void;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const pending=useRef(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const {getCsrfToken}=useAuth();
 useEffect(()=>{const current=dialog.current;current?.showModal();return()=>{if(current?.open)current.close();};},[]);
 async function reopen(){
  if(pending.current)return;
  pending.current=true;setBusy(true);setError('');
  try{
   const csrf=await getCsrfToken();
   const result=await organizationsClient.updateSchool(school.id,{status:'active'},csrf);
   if(result.school.id!==school.id||result.school.status!=='active')throw new Error('تعذّر تأكيد إعادة فتح المدرسة.');
   onSaved();
  }catch(cause){setError(cause instanceof Error?cause.message:'تعذّر إعادة فتح المدرسة.');}
  finally{pending.current=false;setBusy(false);}
 }
 return <dialog ref={dialog} aria-label="إعادة فتح المدرسة" dir="rtl" className="m-auto w-[min(94vw,460px)] max-h-[90dvh] overflow-auto rounded-2xl bg-white p-5 shadow-xl backdrop:bg-black/50" onCancel={event=>{event.preventDefault();if(!pending.current)onClose();}}>
  <h3 className="text-lg font-black mb-3">إعادة فتح المدرسة</h3>
  <p className="text-sm leading-6">سيُعاد فتح المدرسة «{school.name}» مع حفظ سجلاتها السابقة. لن تُعاد عضويات الطلاب والمعلمين أو صلاحيات المشرفين أو الفصول المؤرشفة تلقائياً؛ راجع العقد وأعد التسكين المطلوب.</p>
  {error&&<p role="alert" className="text-sm text-rose-700 mt-3">{error}</p>}
  <div className="flex justify-end gap-2 mt-4">
   <button type="button" disabled={busy} onClick={onClose} className="min-h-10 rounded-lg border px-4">إلغاء</button>
   <button type="button" disabled={busy} onClick={()=>void reopen()} className="min-h-10 rounded-lg bg-indigo-600 px-4 text-white disabled:opacity-50">{busy?'جارٍ الفتح...':'تأكيد'}</button>
  </div>
 </dialog>;
}

export function ArchivedSchools({search,onReopened}:{search:string;onReopened:()=>void}){
 const [schools,setSchools]=useState<SchoolSummary[]>([]);
 const [page,setPage]=useState(1);
 const [totalPages,setTotalPages]=useState(1);
 const [error,setError]=useState('');
 const [loading,setLoading]=useState(true);
 const [revision,setRevision]=useState(0);
 const [target,setTarget]=useState<SchoolSummary|null>(null);

 useEffect(()=>{
  const abort=new AbortController();setLoading(true);setError('');setSchools([]);
  const timer=window.setTimeout(()=>{
   void organizationsClient.archivedSchools(search,page,abort.signal).then(result=>{
    if(abort.signal.aborted)return;
    const {totalPages,page:receivedPage}=result.pagination;
    if(receivedPage!==page||!Number.isSafeInteger(totalPages)||totalPages<0||!Array.isArray(result.schools)){
     throw new Error('Invalid archive page');
    }
    // A concurrent reopen may have removed the last page. Fetch the new last page.
    const lastPage=Math.max(1,totalPages);
    if(page>lastPage){setPage(lastPage);return;}
    setSchools(result.schools);setTotalPages(lastPage);setLoading(false);
   }).catch(()=>{if(!abort.signal.aborted){setLoading(false);setError('تعذّر تحميل المدارس المؤرشفة.');}});
  },200);
  return()=>{clearTimeout(timer);abort.abort();};
 },[search,page,revision]);
 return <section aria-label="المدارس المؤرشفة" className="rounded-2xl bg-white border p-5 space-y-3">
  <h2 className="font-black text-lg">المدارس المؤرشفة</h2>
  {loading?<p role="status">جارٍ التحميل...</p>:error?<p role="alert">{error} <button type="button" className="underline" onClick={()=>setRevision(value=>value+1)}>أعد المحاولة</button></p>:!schools.length?<p className="text-sm text-gray-500">لا توجد مدارس مؤرشفة مطابقة.</p>:schools.map(school=><div key={school.id} className="flex flex-wrap justify-between items-center gap-2 border rounded-xl p-3"><div><p className="font-bold">{school.name}</p><p className="text-xs text-gray-500">{school.code}</p></div><button type="button" onClick={()=>setTarget(school)} className="min-h-10 rounded-lg border px-3 text-xs">إعادة فتح المدرسة</button></div>)}
  {!loading&&!error&&totalPages>1&&<div className="flex justify-between"><button disabled={loading||page===1} type="button" onClick={()=>setPage(page-1)}>السابق</button><span>{page}/{totalPages}</span><button disabled={loading||page>=totalPages} type="button" onClick={()=>setPage(page+1)}>التالي</button></div>}
  {target&&<ReopenSchoolDialog school={target} onClose={()=>setTarget(null)} onSaved={()=>{setTarget(null);onReopened();}}/>}
 </section>;
}
