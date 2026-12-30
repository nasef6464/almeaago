import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Award, MessageCircle, Printer, Trophy, X, Sparkles } from 'lucide-react';
import {useScopedStudentPage,type TeacherRosterClass} from '../hooks/useScopedStudentPage';
import {ScopedRosterControls} from './ScopedRosterControls';

type CertificateKind = 'excellence' | 'smart_classroom_hero' | 'persistence';
interface Props {
  onClose: () => void;
  schoolName: string;
  teacherName: string;
  actorId:string;schoolId:string;classes:TeacherRosterClass[];
}
const KIND_DETAILS: Record<CertificateKind, { title: string; subtitle: string; badge: string }> = {
  excellence: { title: 'تقدير التميز الدراسي', subtitle: 'تشجيعًا على الاجتهاد ومواصلة التميز في التعلم.', badge: '🏆 تقدير التميز' },
  smart_classroom_hero: { title: 'تقدير المشاركة الصفية', subtitle: 'تشجيعًا على المشاركة والتفاعل في الحصة والتحديات التعليمية.', badge: '⚡ تقدير المشاركة' },
  persistence: { title: 'تقدير المثابرة الدراسية', subtitle: 'تشجيعًا على المثابرة والتقدم في إتقان المهارات.', badge: '🌟 تقدير المثابرة' },
};
const printId='teacher-appreciation-print';

/** Local teacher encouragement template, not an issued credential or award. */
export function TeacherCertificateModal({onClose,schoolName,teacherName,actorId,schoolId,classes}:Props) {
  const roster=useScopedStudentPage({actorId,schoolId,classes,requireClassChoice:true});
  const dialog=useRef<HTMLDialogElement>(null);
  const [selectedId,setSelectedId]=useState('');
  const [kind,setKind]=useState<CertificateKind>('smart_classroom_hero');
  const [copyState,setCopyState]=useState<'idle'|'copied'|'failed'>('idle');
  const [dateStr]=useState(()=>new Intl.DateTimeFormat('ar-SA',{calendar:'gregory',timeZone:'Asia/Riyadh',year:'numeric',month:'long',day:'numeric'}).format(new Date()));
  const selected=roster.loading||roster.error?undefined:roster.students.find(student=>student.id===selectedId);
  const current=KIND_DETAILS[kind];
  const canPrint=Boolean(selected?.name.trim()&&schoolName.trim()&&teacherName.trim());
  useEffect(()=>{dialog.current?.showModal()},[]);
  // Revoke the selection if the current roster changes or becomes unavailable.
  useEffect(()=>{if(selectedId&&!selected){setSelectedId('');setCopyState('idle')}},[selectedId,selected]);
  const message=canPrint?`السلام عليكم ورحمة الله وبركاته\nأحب أن أشجع الطالب ${selected!.name}${selected!.className?' من فصل '+selected!.className:''} على مواصلة الاجتهاد. ${current.subtitle}\nمع أطيب تمنياتي، ${teacherName}`:'';
  const messageRef=useRef(message);messageRef.current=message;
  useEffect(()=>()=>{messageRef.current=''},[]);
  async function copy(){
    if(!canPrint)return;
    try{await navigator.clipboard.writeText(message);if(messageRef.current===message)setCopyState('copied')}catch{if(messageRef.current===message)setCopyState('failed')}
  }
  const canvas=<article className="teacher-appreciation relative w-full max-w-2xl rounded-3xl border-8 border-double border-amber-300 bg-white p-5 sm:p-8 text-center text-slate-800 shadow-xl" dir="rtl">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 pb-4">
      <div className="text-right"><p className="font-black text-amber-800">{schoolName}</p><p className="text-xs text-slate-500">قالب تقدير صفي أعدّه المعلم يدويًا</p></div>
      <div className="flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-black text-amber-800"><Sparkles size={14}/> منصة المئة التعليمية</div>
    </header>
    <h3 className="inline-block rounded-full bg-amber-600 px-6 py-2 text-base font-black text-white">{current.title}</h3>
    <p className="mt-4 text-sm font-bold">تقدير وتشجيع للطالب</p>
    <div className="my-3 inline-block max-w-full border-b-2 border-dashed border-amber-400 px-4 py-2"><p className="break-words text-2xl font-black text-slate-900">{selected?.name||'اختر طالبًا من القائمة'}</p></div>
    {selected?.className&&<p className="text-sm font-bold text-indigo-700">الفصل: {selected.className}</p>}
    <p className="mx-auto mt-4 max-w-lg text-sm leading-6">{current.subtitle}</p>
    <div className="my-5 flex justify-center"><span className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-2 text-sm font-black text-amber-900"><Award size={18}/>{current.badge}</span></div>
    <footer className="mt-6 space-y-2 border-t border-amber-200 pt-4 text-sm">
      <p className="font-bold">أعدّه المعلم: {teacherName} · {dateStr}</p>
      <p className="rounded-xl border border-amber-300 bg-amber-50 p-2 font-black text-amber-900">قالب تقدير يدوي غير معتمد أو مسجل</p>
      <p className="text-xs">ليس شهادة رسمية، ولا يتضمن ختمًا أو توقيعًا أو تحققًا آليًا من الإنجاز.</p>
    </footer>
  </article>;
  return <dialog ref={dialog} aria-labelledby="appreciation-title" dir="rtl" className="m-auto max-h-[94dvh] w-[min(94vw,920px)] overflow-auto rounded-3xl bg-white p-0 text-right shadow-xl backdrop:bg-slate-950/70" onCancel={e=>{e.preventDefault();onClose()}}>
    <header className="flex items-center justify-between gap-2 border-b p-4"><div><h2 id="appreciation-title" className="flex items-center gap-2 text-lg font-black text-slate-900"><Trophy size={20} className="text-amber-600"/> قالب شهادة تقدير صفي</h2><p className="text-xs text-slate-600">اختر الطالب ونوع التقدير، ثم راجع النص واطبعه. لا تُمنح جائزة أو شهادة رسمية.</p></div><button type="button" aria-label="إغلاق قالب التقدير" onClick={onClose} className="rounded-xl border p-2"><X size={18}/></button></header>
    <div className="space-y-2 border-b bg-slate-50 p-4">
      <ScopedRosterControls roster={roster} classLabel="الفصل في قالب التقدير" searchLabel="بحث عن طالب للتقدير"/>
      <div className="grid gap-3 sm:grid-cols-2">
      <div><label htmlFor="appreciation-student" className="block text-xs font-bold text-slate-700">اختيار الطالب المكرم</label><select id="appreciation-student" value={selected?.id||''} disabled={roster.loading||roster.error||roster.students.length===0} onChange={e=>{setSelectedId(e.target.value);setCopyState('idle')}} className="mt-1 w-full rounded-xl border bg-white p-2 text-sm disabled:opacity-60"><option value="">اختر طالبًا</option>{roster.students.map(student=><option key={student.id} value={student.id}>{student.name}{student.className?' — '+student.className:''}</option>)}</select>
        {!roster.selectedClass?<p role="status" className="mt-1 text-xs">اختر الفصل أولًا.</p>:roster.loading?<p role="status" className="mt-1 text-xs">جارٍ تحميل طلاب الفصل المسند…</p>:roster.error?<p role="alert" className="mt-1 text-xs text-rose-800">تعذر تحميل القائمة. <button onClick={roster.retry} type="button" className="font-bold underline">إعادة المحاولة</button></p>:roster.tooLong?null:!roster.students.length?<p role="status" className="mt-1 text-xs">لا يوجد طلاب متاحون في نتائج البحث.</p>:null}</div>
      <div><label htmlFor="appreciation-kind" className="block text-xs font-bold text-slate-700">نوع التقدير اليدوي</label><select id="appreciation-kind" value={kind} onChange={e=>{setKind(e.target.value as CertificateKind);setCopyState('idle')}} className="mt-1 w-full rounded-xl border bg-white p-2 text-sm">{Object.entries(KIND_DETAILS).map(([value,detail])=><option key={value} value={value}>{detail.badge}</option>)}</select></div>
      </div>
    </div>
    <div id="printable-certificate" className="flex justify-center bg-slate-100 p-3 sm:p-5">{canvas}</div>
    {canPrint&&<section className="space-y-2 border-t p-4"><label htmlFor="appreciation-message" className="block text-sm font-bold">مسودة تهنئة لولي الأمر</label><textarea id="appreciation-message" dir="auto" readOnly rows={3} value={message} className="w-full rounded-lg border p-2 text-sm"/><p className="text-xs text-slate-600">انسخ النص والصقه في واتساب بنفسك بعد مراجعة المستلم. المنصة لا ترسل أي رسالة.</p>{copyState!=='idle'&&<p role="status" className="text-xs">{copyState==='copied'?'تم نسخ المسودة. لم تُرسل.':'تعذر النسخ الآلي. حدد النص وانسخه يدويًا.'}</p>}</section>}
    <div className="flex flex-wrap items-center justify-end gap-2 border-t p-4"><button type="button" onClick={onClose} className="rounded-xl border px-4 py-2 text-sm font-bold">إغلاق</button><button type="button" disabled={!canPrint} onClick={()=>void copy()} className="flex items-center gap-1 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"><MessageCircle size={16}/> نسخ نص تهنئة للواتساب</button><button type="button" disabled={!canPrint} onClick={()=>{if(canPrint)window.print()}} className="flex items-center gap-1 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"><Printer size={16}/> طباعة قالب التقدير</button></div>
    {canPrint&&createPortal(<div id={printId} className="hidden"><style>{`@media print{@page{size:A4;margin:12mm}html,body,html.dark,html.dark body{color-scheme:light!important;background:#fff!important;color:#111!important}body > :not(#${printId}){display:none!important}#${printId}{display:block!important;background:#fff}#${printId} .teacher-appreciation{color:#111!important;background-color:#fff!important;max-width:none;box-shadow:none;break-inside:avoid}#${printId} .teacher-appreciation *{color:#111!important;background-color:transparent!important}}`}</style>{canvas}</div>,document.body)}
  </dialog>;
}
