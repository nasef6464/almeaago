import { useEffect,useRef,useState } from 'react';
import { classroomClient } from '../../api/classroom-client';
import type { ClassroomReport,ClassroomSession } from '../../api/classroom-types';
import { ClassroomStudentEvidence } from './ClassroomStudentEvidence';
import { studentEvidence } from './studentReportEvidence';
import { professionalEvidence } from './classroomProfessionalEvidenceModel';
import { ClassroomProfessionalEvidence } from './ClassroomProfessionalEvidence';
import { contentClient } from '../../../content/api/content-client';

type Option={id:string;name:string};
type Days=0|1|7|30|60;
function csvCell(value:unknown){
 const text=String(value??'');
 const safe=/^[\s]*[=+\-@]|^[\t\r]/.test(text)?"'"+text:text;
 return '"'+safe.replaceAll('"','""')+'"';
}
function exportReport(session:ClassroomSession,report:ClassroomReport,className:string){
 const evidence=report.individualEvidenceRestricted===true?null:studentEvidence(report);
 const rows:unknown[][]=[['معرف الحصة','الفصل','التاريخ','الأسئلة المنشورة','الحاضرون','المتأخرون','الغائبون','الإجابات'],
 [session.id,className,session.endedAt,session.totalQuestions,report.roster.present,report.roster.late,report.roster.absent,report.totals.responses],[]];
 if(evidence===null)rows.push(['لا يتضمن التقرير القديم إجابات فردية محفوظة']);
 else{rows.push(['الطالب','أجاب','صحيح','خطأ','متروك','الدقة الخام']);for(const row of evidence)rows.push([row.attendance.studentName||row.attendance.studentId,row.answered,row.correct,row.wrong,row.unanswered,row.answered?Math.round(row.correct/row.answered*100)+'%':'—']);}
 const blob=new Blob(['\ufeff',rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='classroom-report-'+session.id+'.csv';a.click();URL.revokeObjectURL(url);
}

function HistoryReportDialog({session,className,subjectName,onClose,canExport,initialEvidence}:{session:ClassroomSession;className:string;subjectName:string;onClose:()=>void;canExport:boolean;initialEvidence:boolean}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [envelope,setEnvelope]=useState<{report:ClassroomReport;finalizedAt:string}>();
 const [showEvidence,setShowEvidence]=useState(initialEvidence);
 const result=envelope?.report;
 const readableDetails=Boolean(result?.roster&&result.totals&&[result.roster.present,result.roster.late,result.roster.absent,result.totals.responses].every(n=>Number.isSafeInteger(n)&&n>=0));
 const evidence=envelope?professionalEvidence(session,envelope.report,envelope.finalizedAt):null;
 const [error,setError]=useState(false);
 const [retry,setRetry]=useState(0);
 const [names,setNames]=useState<Record<string,string>>({});
 const [namesLoaded,setNamesLoaded]=useState(false);
 useEffect(()=>{dialog.current?.showModal();},[]);
 useEffect(()=>{
  const ctrl=new AbortController();setEnvelope(undefined);setError(false);setShowEvidence(initialEvidence);
  queueMicrotask(()=>{
   if(ctrl.signal.aborted)return;
   classroomClient.report(session.id,ctrl.signal).then(data=>{
    if(ctrl.signal.aborted)return;
    if(!data.report||typeof data.report!=='object')throw new Error('report unavailable');
    // Older saved snapshots may lack provenance fields; they can never pass
    // the professional-evidence validator. Reject any explicit scope mismatch.
    const fields=['sessionId','schoolId','classId','subjectId','teacherId'] as const;
    if(fields.some(field=>data.report[field]&&data.report[field]!== (field==='sessionId'?session.id:session[field])))throw new Error('report scope changed');
    setEnvelope(data);
   }).catch(()=>{if(!ctrl.signal.aborted)setError(true);});
  });
  return()=>ctrl.abort();
 },[session,retry,initialEvidence]);
 useEffect(()=>{
  if(!readableDetails||showEvidence||namesLoaded)return;
  const ctrl=new AbortController();
  contentClient.taxonomyFull(ctrl.signal).then(data=>{if(!ctrl.signal.aborted){setNames(Object.fromEntries((data.skills??[]).map(s=>[s.id,s.name])));setNamesLoaded(true);}}).catch(()=>{});
  return()=>ctrl.abort();
 },[result,readableDetails,showEvidence,namesLoaded]);
 return <dialog ref={dialog} dir="rtl" aria-labelledby="archived-classroom-report-title" onCancel={e=>{e.preventDefault();onClose();}} className="m-auto w-[94%] max-w-4xl max-h-[90vh] overflow-auto rounded-2xl bg-white p-5 text-right shadow-xl backdrop:bg-black/50">
  <header className="mb-4 flex flex-wrap justify-between gap-2"><div><h3 id="archived-classroom-report-title" className="text-lg font-black">تقرير الحصة: {className}</h3><p className="text-sm text-slate-500">{subjectName} · {session.day} · الحصة {session.period??'—'}</p></div><button onClick={onClose} className="rounded-lg border px-3 py-2 text-sm font-bold">إغلاق</button></header>
  {error?<p role="alert" className="text-rose-800">تعذر تحميل التقرير النهائي. <button className="underline" onClick={()=>setRetry(v=>v+1)}>أعد المحاولة</button></p>:!result?<p role="status">جارٍ تحميل التقرير…</p>:showEvidence?(evidence?<ClassroomProfessionalEvidence evidence={evidence} className={className} subjectName={subjectName} canExport={canExport} onBack={()=>setShowEvidence(false)}/>:<div><p role="alert">لا تتوفر بيانات شاهد مهني مستوفية من هذا التقرير النهائي المحفوظ؛ قد يكون مصدرًا قديمًا أو ناقصًا.</p>{readableDetails&&<button type="button" className="mt-3 rounded-lg border px-3 py-2 text-sm font-bold" onClick={()=>setShowEvidence(false)}>عرض تفاصيل التقرير</button>}</div>):!readableDetails?<p role="alert">التقرير النهائي القديم محفوظ، لكن تفاصيله غير مكتملة للعرض.</p>:<>
   <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
    {[['حاضر',result.roster.present],['متأخر',result.roster.late],['غائب',result.roster.absent],['إجابات',result.totals.responses]].map(([label,value])=><div key={label} className="rounded-xl bg-slate-50 p-3"><p className="text-xs">{label}</p><p className="text-lg font-black">{value}</p></div>)}
   </div>
   {evidence&&<button type="button" className="mb-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-bold text-indigo-800" onClick={()=>setShowEvidence(true)}>شاهد مهني للحصة</button>}
   <ClassroomStudentEvidence students={studentEvidence(result)} restricted={result.individualEvidenceRestricted===true} questions={Array.isArray(result.questions)?result.questions:[]} names={names}/>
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
 const [evidenceOnly,setEvidenceOnly]=useState(false);
 const [selected,setSelected]=useState<{session:ClassroomSession;key:string;page:number}>();
 const key=JSON.stringify([schoolId,classId,subjectId,days,evidenceOnly,retry]);
 const [paging,setPaging]=useState({key:'',page:1});
 const page=paging.key===key?paging.page:1;
 const [data,setData]=useState<{key:string;page:number;sessions:ClassroomSession[];hasMore:boolean;error:boolean}>();
 const current=data?.key===key&&data.page===page?data:undefined;
 useEffect(()=>{
  if(!schoolId)return;
  const ctrl=new AbortController();
  queueMicrotask(()=>{
   if(ctrl.signal.aborted)return;
   classroomClient.history({schoolId,classId,subjectId,historyDays:days||undefined,page,evidenceOnly},ctrl.signal)
    .then(res=>{
     if(ctrl.signal.aborted)return;
     if(res.page!==page||typeof res.hasMore!=='boolean'||!Array.isArray(res.sessions)||res.sessions.length>25||
        res.sessions.some(s=>!s.id||s.schoolId!==schoolId||(classId&&s.classId!==classId)||(subjectId&&s.subjectId!==subjectId)||!['ended','archived'].includes(s.status))||
        new Set(res.sessions.map(s=>s.id)).size!==res.sessions.length)throw new Error('invalid archive scope');
     setData({key,page,sessions:res.sessions,hasMore:res.hasMore,error:false});
    })
    .catch(()=>{if(!ctrl.signal.aborted)setData({key,page,sessions:[],hasMore:false,error:true});});
  });
  return()=>ctrl.abort();
 },[key,page,schoolId,classId,subjectId,days,evidenceOnly]);
 useEffect(()=>{setSelected(value=>value?.key===key&&value.page===page?value:undefined)},[key,page]);
 const selectedSession=selected?.key===key&&selected.page===page&&current?.sessions.some(s=>s.id===selected.session.id)?selected.session:undefined;
 const nameFor=(id:string,options:Option[],fallback:string)=>options.find(x=>x.id===id)?.name||fallback;
 return <section aria-label="أرشيف الحصص وتقاريرها" className="rounded-2xl border bg-white p-4 space-y-3">
  <div className="flex flex-wrap justify-between gap-2"><div><h2 className="text-lg font-black">الحصص الماضية وتقاريرها</h2><p className="text-sm text-slate-600">كل الحصص المنتهية في نطاقك. يمكنك الاقتصار على التقارير النهائية المحفوظة لمعاينة الشواهد المهنية.</p></div><button onClick={()=>setRetry(v=>v+1)} className="rounded-xl border px-3 py-2 text-sm">تحديث</button></div>
  <div className="grid gap-2 sm:grid-cols-3">
   <label className="text-xs font-bold">الفصل<select className="mt-1 w-full rounded-lg border p-2" value={classId} onChange={e=>setClassId(e.target.value)}><option value="">كل الفصول</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   {subjects.length>0&&<label className="text-xs font-bold">المادة<select className="mt-1 w-full rounded-lg border p-2" value={subjectId} onChange={e=>setSubjectId(e.target.value)}><option value="">كل المواد</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
   <label className="text-xs font-bold">الفترة<select className="mt-1 w-full rounded-lg border p-2" value={days} onChange={e=>setDays(Number(e.target.value) as Days)}><option value={0}>كل الفترات</option><option value={1}>اليوم</option><option value={7}>آخر أسبوع</option><option value={30}>آخر 30 يومًا</option><option value={60}>آخر 60 يومًا</option></select></label>
  </div>
  <label className="flex items-center gap-2 rounded-lg border border-indigo-100 bg-indigo-50 p-3 text-sm font-bold"><input type="checkbox" checked={evidenceOnly} onChange={e=>setEvidenceOnly(e.target.checked)}/>حصص لها تقرير نهائي محفوظ</label>
  {evidenceOnly&&<p className="text-xs text-slate-600">فهرس مصادر الشواهد المهنية؛ وجود تقرير محفوظ لا يعني أن بيانات الشاهد مكتملة أو معتمدة. لا يظهر الشاهد إلا بعد التحقق من مصدره.</p>}
  {!current?<p role="status">جارٍ تحميل الأرشيف…</p>:current.error?<p role="alert" className="text-rose-800">تعذر تحميل الأرشيف. <button onClick={()=>setRetry(v=>v+1)} className="underline">إعادة المحاولة</button></p>:!current.sessions.length?<p className="py-5 text-center text-slate-500">{evidenceOnly?'لا توجد تقارير نهائية محفوظة في هذه الصفحة.':'لا توجد حصص منتهية في هذه الصفحة.'}</p>:<ul className="divide-y">{current.sessions.map(session=><li key={session.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
   <div><p className="font-bold">{nameFor(session.classId,classes,'الفصل')} · {nameFor(session.subjectId,subjects,'مادة الحصة')}</p><p className="text-xs text-slate-600">{session.day} · الحصة {session.period??'—'} · {session.totalQuestions} سؤال منشور · انتهت {session.endedAt?new Date(session.endedAt).toLocaleTimeString('ar-SA'):'—'}</p></div>
   <button onClick={()=>setSelected({session,key,page})} className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-bold text-indigo-800">{evidenceOnly?'معاينة الشاهد':'عرض التقرير'}</button>
  </li>)}</ul>}
  {current&&(page>1||current.hasMore)&&<nav className="flex justify-end gap-2" aria-label="صفحات الحصص الماضية"><button disabled={page===1} onClick={()=>setPaging({key,page:page-1})} className="rounded-lg border px-3 py-2 disabled:opacity-40">السابق</button><span className="self-center">{page}</span><button disabled={!current.hasMore} onClick={()=>setPaging({key,page:page+1})} className="rounded-lg border px-3 py-2 disabled:opacity-40">التالي</button></nav>}
  {selectedSession&&<HistoryReportDialog key={selectedSession.id} session={selectedSession} className={nameFor(selectedSession.classId,classes,'الفصل')} subjectName={nameFor(selectedSession.subjectId,subjects,'مادة الحصة')} onClose={()=>setSelected(undefined)} canExport={canExport} initialEvidence={evidenceOnly}/>}
 </section>;
}
