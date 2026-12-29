import { useEffect,useState } from 'react';
import { classroomClient } from '../../api/classroom-client';

export function ClassroomPrivateStudentResponses({sessionId,studentId,studentName,onClose}:{
 sessionId:string;studentId:string;studentName:string;onClose:()=>void;
}){
 const [refresh,setRefresh]=useState(0);
 const [result,setResult]=useState<{key:string;responses?:Array<{ordinal:number;selectedOptionIndex:number;correct:boolean}>;failed?:boolean}|null>(null);
 const key=sessionId+':'+studentId+':'+refresh;
 useEffect(()=>{
   const c=new AbortController();
   classroomClient.studentResponseDetail(sessionId,studentId,c.signal)
     .then(data=>{if(!c.signal.aborted)setResult({key,responses:data.responses});})
     .catch(()=>{if(!c.signal.aborted)setResult({key,failed:true});});
   return ()=>c.abort();
 },[key,sessionId,studentId]);
 const current=result?.key===key?result:null;
 return <section aria-label={'الإجابات الخاصة '+studentName} className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-2">
    <h3 className="font-black">إجابات {studentName} (خاصة بالمعلم)</h3>
    <div className="flex gap-2"><button type="button" onClick={()=>setRefresh(x=>x+1)} className="rounded-lg border bg-white p-2 text-xs">تحديث</button><button type="button" onClick={onClose} className="rounded-lg border bg-white p-2 text-xs">إغلاق التفاصيل</button></div>
  </div>
  {!current?<p role="status" className="text-sm">جارٍ تحميل الإجابات المسجلة…</p>:current.failed?<p role="alert" className="text-sm text-rose-700">تعذر تحميل الإجابات أو انتهت صلاحية عرضها.</p>:!current.responses?.length?<p className="text-sm">لم يسجل الطالب إجابات بعد.</p>:<div className="grid gap-2 sm:grid-cols-2">
    {current.responses.map(row=><div key={row.ordinal} className="rounded-lg border bg-white p-2 text-sm"><strong>السؤال {row.ordinal+1}:</strong> الخيار رقم {row.selectedOptionIndex+1} · <span className={row.correct?'text-emerald-700':'text-rose-700'}>{row.correct?'صحيح':'خطأ'}</span></div>)}
  </div>}
 </section>;
}
