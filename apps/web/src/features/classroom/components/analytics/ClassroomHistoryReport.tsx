import { useEffect,useRef,useState } from 'react';
import { classroomClient } from '../../api/classroom-client';
import type { ClassroomReport,ClassroomSession } from '../../api/classroom-types';
import { ClassroomStudentEvidence } from './ClassroomStudentEvidence';
import { studentEvidence } from './studentReportEvidence';
import { contentClient } from '../../../content/api/content-client';

type Option={id:string;name:string};
type Days=0|1|7|30|60;
function csvCell(value:unknown){
 const text=String(value??'');
 const safe=/^[\s]*[=+\-@]|^[\t\r]/.test(text)?"'"+text:text;
 return '"'+safe.replaceAll('"','""')+'"';
}
function exportReport(session:ClassroomSession,report:ClassroomReport,className:string){
 const evidence=studentEvidence(report);
 const rows:unknown[][]=[['معرف الحصة','الفصل','التاريخ','الأسئلة المنشورة','الحاضرون','المتأخرون','الغائبون','الإجابات'],
 [session.id,className,session.endedAt,session.totalQuestions,report.roster.present,report.roster.late,report.roster.absent,report.totals.responses],[]];
 if(evidence===null)rows.push(['لا يتضمن التقرير القديم إجابات فردية محفوظة']);
 else{rows.push(['الطالب','أجاب','صحيح','خطأ','متروك','الدقة الخام']);for(const row of evidence)rows.push([row.attendance.studentName||row.attendance.studentId,row.answered,row.correct,row.wrong,row.unanswered,row.answered?Math.round(row.correct/row.answered*100)+'%':'—']);}
 const blob=new Blob(['\ufeff',rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='classroom-report-'+session.id+'.csv';a.click();URL.revokeObjectURL(url);
}

function HistoryReportDialog({session,className,subjectName,onClose,canExport}:{session:ClassroomSession;className:string;subjectName:string;onClose:()=>void;canExport:boolean}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [result,setResult]=useState<ClassroomReport>();
 const [error,setError]=useState(false);
 const [retry,setRetry]=useState(0);
 const [names,setNames]=useState<Record<string,string>>({});
 useEffect(()=>{dialog.current?.showModal();},[]);
 useEffect(()=>{
  const ctrl=new AbortController();setResult(undefined);setError(false);
  classroomClient.report(session.id,ctrl.signal).then(data=>{if(!ctrl.signal.aborted)setResult(data.report);}).catch(()=>{if(!ctrl.signal.aborted)setError(true);});
  return()=>ctrl.abort();
 },[session.id,retry]);
 useEffect(()=>{
  const ctrl=new AbortController();
  contentClient.taxonomyFull(ctrl.signal).then(data=>{if(!ctrl.signal.aborted)setNames(Object.fromEntries((data.skills??[]).map(s=>[s.id,s.name])));}).catch(()=>{});
  return()=>ctrl.abort();
 },[]);
 return <dialog ref={dialog} dir="rtl" aria-labelledby="archived-classroom-report-title" onCancel={e=>{e.preventDefault();onClose();}} className="m-auto w-[94%] max-w-4xl max-h-[90vh] overflow-auto rounded-2xl bg-white p-5 text-right shadow-xl backdrop:bg-black/50">
  <header className="mb-4 flex flex-wrap justify-between gap-2"><div><h3 id="archived-classroom-report-title" className="text-lg font-black">تقرير الحصة: {className}</h3><p className="text-sm text-slate-500">{subjectName} · {session.day} · الحصة {session.period??'—'}</p></div><button onClick={onClose} className="rounded-lg border px-3 py-2 text-sm font-bold">إغلاق</button></header>
  {error?<p role="alert" className="text-rose-800">تعذر تحميل التقرير النهائي. <button className="underline" onClick={()=>setRetry(v=>v+1)}>أعد المحاولة</button></p>:!result?<p role="status">جارٍ تحميل التقرير…</p>:<>
   <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
    {[['حاضر',result.roster.present],['متأخر',result.roster.late],['غائب',result.roster.absent],['إجابات',result.totals.responses]].map(([label,value])=><div key={label} className="rounded-xl bg-slate-50 p-3"><p className="text-xs">{label}</p><p className="text-lg font-black">{value}</p></div>)}
   </div>
   <ClassroomStudentEvidence students={studentEvidence(result)} questions={result.questions} names={names}/>
   {canExport&&<button className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white" onClick={()=>exportReport(session,result,className)}>تصدير CSV للنتائج</button>}
  </>}
 </dialog>;
}

export function ClassroomHistoryReport({schoolId,classes,subjects=[],canExport=false,initialClassId}:{
 schoolId:string;classes:Option[];subjects?:Option[];canExport?:boolean;initialClassId?:string;
}){
 const [classId,setClassId]=useState(initialClassId||'');
 const [subjectId,setSubjectId]=useState('');
 const [days,setDays]=useState<Days>(0);
 const [retry,setRetry]=useState(0);
 const [selected,setSelected]=useState<ClassroomSession>();
 const key=JSON.stringify([schoolId,classId,subjectId,days,retry]);
 const [paging,setPaging]=useState({key:'',page:1});
 const page=paging.key===key?paging.page:1;
 const [data,setData]=useState<{key:string;page:number;sessions:ClassroomSession[];hasMore:boolean;error:boolean}>();
 const current=data?.key===key&&data.page===page?data:undefined;
 useEffect(()=>{
  if(!schoolId)return;
  const ctrl=new AbortController();
  classroomClient.history({schoolId,classId,subjectId,historyDays:days||undefined,page},ctrl.signal)
   .then(res=>{if(!ctrl.signal.aborted)setData({key,page,sessions:res.sessions.filter(s=>s.schoolId===schoolId),hasMore:res.hasMore,error:false});})
   .catch(()=>{if(!ctrl.signal.aborted)setData({key,page,sessions:[],hasMore:false,error:true});});
  return()=>ctrl.abort();
 },[key,page,schoolId,classId,subjectId,days]);
 const nameFor=(id:string,options:Option[],fallback:string)=>options.find(x=>x.id===id)?.name||fallback;
 return <section aria-label="أرشيف الحصص وتقاريرها" className="rounded-2xl border bg-white p-4 space-y-3">
  <div className="flex flex-wrap justify-between gap-2"><div><h2 className="text-lg font-black">الحصص الماضية وتقاريرها</h2><p className="text-sm text-slate-600">كل الحصص المنتهية في نطاقك. اختر الحصة لعرض تقريرها المحفوظ.</p></div><button onClick={()=>setRetry(v=>v+1)} className="rounded-xl border px-3 py-2 text-sm">تحديث</button></div>
  <div className="grid gap-2 sm:grid-cols-3">
   <label className="text-xs font-bold">الفصل<select className="mt-1 w-full rounded-lg border p-2" value={classId} onChange={e=>setClassId(e.target.value)}><option value="">كل الفصول</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   {subjects.length>0&&<label className="text-xs font-bold">المادة<select className="mt-1 w-full rounded-lg border p-2" value={subjectId} onChange={e=>setSubjectId(e.target.value)}><option value="">كل المواد</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
   <label className="text-xs font-bold">الفترة<select className="mt-1 w-full rounded-lg border p-2" value={days} onChange={e=>setDays(Number(e.target.value) as Days)}><option value={0}>كل الفترات</option><option value={1}>اليوم</option><option value={7}>آخر أسبوع</option><option value={30}>آخر 30 يومًا</option><option value={60}>آخر 60 يومًا</option></select></label>
  </div>
  {!current?<p role="status">جارٍ تحميل الأرشيف…</p>:current.error?<p role="alert" className="text-rose-800">تعذر تحميل الأرشيف. <button onClick={()=>setRetry(v=>v+1)} className="underline">إعادة المحاولة</button></p>:!current.sessions.length?<p className="py-5 text-center text-slate-500">لا توجد حصص منتهية في هذه الصفحة.</p>:<ul className="divide-y">{current.sessions.map(session=><li key={session.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
   <div><p className="font-bold">{nameFor(session.classId,classes,'الفصل')} · {nameFor(session.subjectId,subjects,'مادة الحصة')}</p><p className="text-xs text-slate-600">{session.day} · الحصة {session.period??'—'} · {session.totalQuestions} سؤال منشور · انتهت {session.endedAt?new Date(session.endedAt).toLocaleTimeString('ar-SA'):'—'}</p></div>
   <button onClick={()=>setSelected(session)} className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-bold text-indigo-800">عرض التقرير</button>
  </li>)}</ul>}
  {current&&(page>1||current.hasMore)&&<nav className="flex justify-end gap-2" aria-label="صفحات الحصص الماضية"><button disabled={page===1} onClick={()=>setPaging({key,page:page-1})} className="rounded-lg border px-3 py-2 disabled:opacity-40">السابق</button><span className="self-center">{page}</span><button disabled={!current.hasMore} onClick={()=>setPaging({key,page:page+1})} className="rounded-lg border px-3 py-2 disabled:opacity-40">التالي</button></nav>}
  {selected?.schoolId===schoolId&&<HistoryReportDialog key={selected.id} session={selected} className={nameFor(selected.classId,classes,'الفصل')} subjectName={nameFor(selected.subjectId,subjects,'مادة الحصة')} onClose={()=>setSelected(undefined)} canExport={canExport}/>}
 </section>;
}
