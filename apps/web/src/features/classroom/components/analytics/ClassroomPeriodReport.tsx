import { useEffect, useState } from 'react';
import { classroomClient } from '../../api/classroom-client';
import type { ClassroomPeriod } from '../../api/classroom-types';

export function ClassroomPeriodReport({schoolId,classes=[],subjects=[]}:{
  schoolId:string;classes?:Array<{id:string;name:string}>;subjects?:Array<{id:string;name:string}>;
}) {
  const [days,setDays]=useState<30|60>(30);
  const [classId,setClassId]=useState('');
  const [subjectId,setSubjectId]=useState('');
  const [page,setPage]=useState(1);
  const [open,setOpen]=useState(false);
  const [result,setResult]=useState<{key:string;data?:ClassroomPeriod;error?:boolean}|null>(null);
  const key=[schoolId,days,classId,subjectId,page].join(':');
  useEffect(()=>{
    if(!open||!schoolId)return;
    const controller=new AbortController();
    classroomClient.periodReport({schoolId,classId,subjectId,reportDays:days,page},controller.signal)
      .then(({period})=>{if(!controller.signal.aborted)setResult({key,data:period});})
      .catch(()=>{if(!controller.signal.aborted)setResult({key,error:true});});
    return ()=>controller.abort();
  },[open,schoolId,days,classId,subjectId,page,key]);
  const current=result?.key===key?result:null;
  return <section className="rounded-3xl border bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
    <button type="button" onClick={()=>setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between font-black">
      <span>متابعة أداء الطلاب خلال شهر أو شهرين</span><span>{open?'إخفاء':'عرض'}</span>
    </button>
    {open&&<div className="mt-4 space-y-3">
      <p className="text-xs text-slate-500">تقارير الحصص المغلقة فقط. الدقة الخام لا تعادل درجة قياس، والتقارير القديمة دون إجابات فردية لا تدخل في حساب الدقة.</p>
      <div className="flex flex-wrap gap-2">
        <label className="text-xs font-bold">الفترة<select className="block rounded-lg border p-2" value={days} onChange={e=>{setDays(e.target.value==='60'?60:30);setPage(1);}}><option value={30}>آخر 30 يومًا</option><option value={60}>آخر 60 يومًا</option></select></label>
        {classes.length>0&&<label className="text-xs font-bold">الفصل<select className="block rounded-lg border p-2" value={classId} onChange={e=>{setClassId(e.target.value);setPage(1);}}><option value="">كل الفصول المخولة</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        {subjects.length>0&&<label className="text-xs font-bold">المادة<select className="block rounded-lg border p-2" value={subjectId} onChange={e=>{setSubjectId(e.target.value);setPage(1);}}><option value="">كل المواد المخولة</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      </div>
      {!current?<p role="status">جارٍ تحميل الفترة…</p>:current.error?<p role="alert">تعذر تحميل التقرير.</p>:!current.data?.rows?.length?<p className="text-sm text-slate-500">لا توجد تقارير حصص منتهية ضمن هذه الفترة والصلاحيات.</p>:<>
        <div className="overflow-x-auto"><table className="w-full text-right text-xs"><thead><tr className="border-b">{['الطالب','الفصل / المادة','المعلم','الانضمام / الحصص','أجاب','صحيح','متروك','الدقة'].map(label=><th key={label} className="p-2">{label}</th>)}</tr></thead>
        <tbody>{current.data.rows.map(row=><tr className="border-b" key={[row.studentId,row.classId,row.subjectId,row.teacherId].join(':')}><th className="p-2">{row.studentName||'طالب'}</th><td>{row.className} / {row.subjectName}</td><td>{row.teacherName}</td><td>{row.joined}/{row.sessions}</td><td>{row.evidenceSessions?row.answered:'—'}</td><td>{row.evidenceSessions?row.correct:'—'}</td><td>{row.evidenceSessions?row.unanswered:'—'}</td><td>{row.answered?Math.round(row.correct/row.answered*100)+'%':'—'}{row.evidenceSessions<row.sessions&&<small className="block text-slate-500">تغطية {row.evidenceSessions}/{row.sessions}</small>}</td></tr>)}</tbody></table></div>
        <div className="flex justify-between text-sm"><button type="button" disabled={page===1} onClick={()=>setPage(p=>p-1)} className="rounded-lg border p-2 disabled:opacity-40">السابق</button><span>صفحة {page}</span><button type="button" disabled={!current.data.hasMore} onClick={()=>setPage(p=>p+1)} className="rounded-lg border p-2 disabled:opacity-40">التالي</button></div>
      </>}
    </div>}
  </section>;
}
