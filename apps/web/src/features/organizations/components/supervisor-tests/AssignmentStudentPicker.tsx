import { useEffect,useState } from 'react';
import { organizationsClient,type RosterMember } from '../../api/organizations-client';
import {useScopedStudentPage,type TeacherRosterClass,type TeacherRosterStudent} from '../../hooks/useScopedStudentPage';
import {ScopedRosterControls} from '../ScopedRosterControls';

type CommonProps={schoolId:string;selected:string[];onChange:(id:string,enabled:boolean)=>void;busy:boolean};

export function AssignmentStudentPicker(props:CommonProps&{actorId:string;allowedClasses?:TeacherRosterClass[]}){
 return props.allowedClasses!==undefined?<TeacherClassStudentPicker {...props} classes={props.allowedClasses}/>:<SchoolStudentPicker {...props}/>;
}

function TeacherClassStudentPicker({schoolId,actorId,classes,selected,onChange,busy}:CommonProps&{actorId:string;classes:TeacherRosterClass[]}){
 const roster=useScopedStudentPage({schoolId,actorId,classes});
 const [known,setKnown]=useState<Record<string,TeacherRosterStudent&{classId:string}>>({});
 const allowedKey=JSON.stringify(classes.map(c=>c.id));
 // Keep intentional choices across search/pages, but never retain a choice
 // from a class that is no longer eligible for this exact assessment subject.
 useEffect(()=>{
  const allowedIds=new Set<string>(JSON.parse(allowedKey));
  for(const id of selected) if(known[id]&&!allowedIds.has(known[id].classId))onChange(id,false);
 },[selected,known,allowedKey,onChange]);
 const toggle=(student:TeacherRosterStudent,enabled:boolean)=>{
  if(enabled&&roster.selectedClass)setKnown(prev=>({...prev,[student.id]:{...student,classId:roster.selectedClass!.id}}));
  onChange(student.id,enabled);
 };
 return <fieldset disabled={busy} className="space-y-2 rounded-xl border p-3">
  <legend className="text-xs font-black">طلاب محددون (اختياري)</legend>
  <p className="text-xs text-slate-600">الفصل هنا للبحث فقط، ولا يعني تكليف الفصل كاملًا. تبقى اختياراتك بين الصفحات؛ يعاد التحقق من أهلية الطلاب عند الحفظ.</p>
  <p className="text-xs font-bold text-slate-700">المحددون: {selected.length}.</p>
  {selected.length>0&&<ul aria-label="الطلاب المحددون للتكليف" className="flex flex-wrap gap-1">{selected.map(id=><li key={id} className="flex max-w-full items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 p-1.5 text-xs"><span className="break-all">{known[id]?.name||'طالب محدد'}{known[id]?.className?' · '+known[id].className:''}</span><button aria-label={'إزالة '+(known[id]?.name||'الطالب المحدد')} type="button" onClick={()=>onChange(id,false)} className="rounded border bg-white px-2 py-1 font-bold">×</button></li>)}</ul>}
  <ScopedRosterControls roster={roster} classLabel="الفصل للبحث عن الطلاب فقط" searchLabel="بحث عن طالب للتكليف"/>
  {!roster.selectedClass?<p role="status" className="text-xs text-slate-600">لا يوجد فصل مؤهل محدد لهذا الاختبار.</p>:roster.loading?<p role="status" className="text-xs">جارٍ تحميل الطلاب…</p>:roster.error?<p role="alert" className="text-xs text-rose-700">تعذر تحميل الطلاب. <button type="button" onClick={roster.retry} className="underline">أعد المحاولة</button></p>:roster.tooLong?null:!roster.students.length?<p className="text-xs text-slate-500">لا يوجد طلاب متاحون في نتائج البحث.</p>:<div className="max-h-40 space-y-1 overflow-y-auto">{roster.students.map(student=><label key={student.id} className="flex gap-2 rounded-lg border p-2 text-sm"><input type="checkbox" checked={selected.includes(student.id)} onChange={e=>toggle(student,e.target.checked)}/><span>{student.name}</span></label>)}</div>}
 </fieldset>;
}

function SchoolStudentPicker({schoolId,selected,onChange,busy}:CommonProps){
 const [query,setQuery]=useState('');
 const [search,setSearch]=useState('');
 const [page,setPage]=useState(1);
 const [retry,setRetry]=useState(0);
 const tooLong=new TextEncoder().encode(query.trim()).length>120;
 const pending=query.trim()!==search;
 const [result,setResult]=useState<{schoolId:string;search:string;page:number;members:RosterMember[];hasMore:boolean;error:boolean}>();
 useEffect(()=>{if(tooLong)return;const timer=setTimeout(()=>{setSearch(query.trim());setPage(1);},300);return()=>clearTimeout(timer);},[query,tooLong]);
 useEffect(()=>{
  if(!schoolId||tooLong||pending)return;
  const ctrl=new AbortController();setResult(undefined);
  organizationsClient.supervisorRoster(schoolId,search,page,ctrl.signal)
    .then(data=>{if(!ctrl.signal.aborted)setResult({schoolId,search,page,members:data.members.filter(m=>m.roles.includes('student')),hasMore:page<data.pagination.totalPages,error:false});})
    .catch(()=>{if(!ctrl.signal.aborted)setResult({schoolId,search,page,members:[],hasMore:false,error:true});});
  return()=>ctrl.abort();
 },[schoolId,search,page,retry,tooLong,pending]);
 const current=!tooLong&&!pending&&result?.schoolId===schoolId&&result.search===search&&result.page===page?result:undefined;
 const visible=current?.members??[];
 return <fieldset disabled={busy} className="space-y-2 rounded-xl border p-3">
  <legend className="text-xs font-black">طلاب محددون (اختياري)</legend>
  <p className="text-xs text-slate-600">اختر طالبًا أو أكثر من نطاقك، أو حدد فصولًا كاملة أعلاه. المحددون: {selected.length}.</p>
  <input type="search" aria-label="بحث عن طالب للتكليف" placeholder="اسم الطالب أو بريده" maxLength={120} value={query} onChange={e=>setQuery(e.target.value)} className="w-full rounded-lg border p-2 text-sm"/>
  {tooLong?<p role="alert" className="text-xs text-rose-700">اكتب اسمًا أو بريدًا أقصر (حد البحث 120 بايت).</p>:!current?<p role="status" className="text-xs">جارٍ تحميل الطلاب…</p>:current.error?<p role="alert" className="text-xs text-rose-700">تعذر تحميل الطلاب. <button onClick={()=>setRetry(v=>v+1)} className="underline" type="button">أعد المحاولة</button></p>:visible.length===0?<p className="text-xs text-slate-500">لا يوجد طلاب متاحون في هذه الصفحة.</p>:<div className="max-h-40 space-y-1 overflow-y-auto">{visible.map(m=><label key={m.userId} className="flex gap-2 rounded-lg border p-2 text-sm"><input type="checkbox" checked={selected.includes(m.userId)} onChange={e=>onChange(m.userId,e.target.checked)}/><span>{m.name}</span></label>)}</div>}
  {current&&(page>1||current.hasMore)&&<nav className="flex gap-2" aria-label="صفحات اختيار الطلاب"><button type="button" disabled={page===1} onClick={()=>setPage(v=>v-1)} className="rounded-lg border px-2 py-1 text-xs disabled:opacity-40">السابق</button><button type="button" disabled={!current.hasMore} onClick={()=>setPage(v=>v+1)} className="rounded-lg border px-2 py-1 text-xs disabled:opacity-40">التالي</button></nav>}
 </fieldset>;
}
