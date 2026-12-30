import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { assessmentClient, AssessmentHttpError } from '../../assessment/api/assessment-client';
import type { AssessmentSummary, TeacherWorksheet } from '../../assessment/api/assessment-types';
import { assessmentOptionLabel, pathPresentation, showOptionLabels, showOptionText, stripDuplicateOptionLabel } from '../../../shared/questionPresentation';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { QuestionStemLayout } from '../../../shared/components/QuestionStemLayout';

const printId='teacher-worksheet-print';
function sameSource(sheet:TeacherWorksheet,draft:AssessmentSummary,schoolId:string,key:boolean){
 if(sheet.assessmentId!==draft.id||sheet.schoolId!==schoolId||sheet.revision!==draft.revision||
  sheet.assessmentVersion!==draft.currentVersion||!Array.isArray(sheet.questions)||!sheet.questions.length||sheet.questions.length>100)return false;
 if(sheet.description!==undefined&&(typeof sheet.description!=='string'||new TextEncoder().encode(sheet.description).length>8000))return false;
 if(!key)return sheet.answerKey===undefined;
 if(sheet.description!==undefined||!Array.isArray(sheet.answerKey)||sheet.answerKey.length!==sheet.questions.length)return false;
 const keys=new Map(sheet.answerKey.map(answer=>[answer.questionId,answer]));
 return keys.size===sheet.questions.length&&sheet.questions.every(q=>{
  const answer=keys.get(q.id);
  return answer?.questionVersion===q.version&&q.options.some(o=>o.index===answer.correctOptionIndex);
 });
}
function Sheet({worksheet,keyView}:{worksheet:TeacherWorksheet;keyView:boolean}){
 const keys=new Map((worksheet.answerKey??[]).map(answer=>[answer.questionId,answer]));
 return <article dir="rtl" className="teacher-worksheet space-y-3 rounded-xl border bg-white p-4 text-right text-slate-900">
  <header className="border-b pb-3">
   <p className="text-sm font-bold">{worksheet.schoolName} · {worksheet.subjectName}</p>
   <h3 className="text-xl font-black">{keyView?'نموذج إجابة خاص بالمعلم':worksheet.title}</h3>
   {keyView?<p className="text-sm font-bold text-rose-800">{worksheet.title} · غير مخصص للتوزيع على الطلاب</p>:<div className="mt-3 flex flex-wrap gap-4 text-sm"><span>اسم الطالب: ........................</span><span>التاريخ: .......................</span></div>}
   <p className="mt-2 text-xs">نسخة المسودة {worksheet.assessmentVersion} · المراجعة {worksheet.revision} · {worksheet.questions.length} سؤال</p>
  </header>
  {!keyView&&worksheet.description?.trim()&&<section className="rounded-lg border p-3" aria-label="هدف الورقة وتعليماتها">
   <h4 className="mb-1 font-bold text-sm">هدف الورقة وتعليماتها</h4>
   <p dir="auto" className="whitespace-pre-wrap break-words text-sm leading-relaxed">{worksheet.description}</p>
  </section>}
  {keyView?<ol className="grid grid-cols-2 gap-2 sm:grid-cols-3">
   {worksheet.questions.map((q,index)=>{
    const answer=keys.get(q.id)!;
    const option=q.options.find(o=>o.index===answer.correctOptionIndex)!;
    return <li key={q.id} className="rounded-lg border p-3"><span className="font-black">س {index+1}: </span><bdi>{assessmentOptionLabel(worksheet.title,q,option,q.options.indexOf(option))}</bdi><span className="text-xs"> (الخيار {option.index+1})</span></li>;
   })}
  </ol>:<ol className="space-y-4">
   {worksheet.questions.map((q,index)=>{
    const presentation=pathPresentation(q.learnerPresentation,q.pathCode||worksheet.pathCode);
    const mathDirection=presentation?.mathDirection;
    const embedded=q.optionsEmbeddedInImage;
    return <li key={q.id} className="worksheet-question min-w-0 rounded-lg border p-3">
     <p className="mb-2 text-xs font-black text-slate-600">السؤال {index+1}</p>
     {!embedded&&q.passage&&<QuestionRichContent as="div" className="mb-2 rounded-lg bg-slate-50 p-2" value={q.passage} mathDirection={mathDirection}/>}
     <QuestionStemLayout text={!embedded&&q.text?<QuestionRichContent as="div" value={q.text} mathDirection={mathDirection}/>:undefined} figure={q.imageUrl?<img className="mx-auto max-h-72 max-w-full object-contain" alt={q.imageAlt||'رسمة السؤال'} src={q.imageUrl} referrerPolicy="no-referrer"/>:undefined}/>
     {!embedded&&<ol className="mt-3 grid gap-2 sm:grid-cols-2">{q.options.map((option,i)=>{
      const label=assessmentOptionLabel(worksheet.title,q,option,i);
      const visible=showOptionLabels(presentation,false);
      return <li key={option.index} className="flex min-w-0 gap-2 rounded border p-2">
       {visible&&<span className="shrink-0 font-bold">{label}</span>}
       <div className="min-w-0 flex-1">
        {option.imageUrl&&<img className="max-h-28 max-w-full object-contain" alt={'رسمة الخيار '+(i+1)} src={option.imageUrl} referrerPolicy="no-referrer"/>}
        {showOptionText(presentation,false)&&option.text&&<QuestionRichContent value={stripDuplicateOptionLabel(option.text,label,Boolean(option.imageUrl),visible)} mathDirection={mathDirection}/>}
       </div>
      </li>;
     })}</ol>}
    </li>;
   })}
  </ol>}
  <footer className="border-t pt-2 text-xs text-slate-500">المصدر: مسودة المعلم وإصدارات الأسئلة المثبتة. لا يغيّر هذا المستند درجات أو حالة الاختبار.</footer>
 </article>;
}

function errorMessage(error:unknown){
 if(error instanceof AssessmentHttpError){
  if(error.status===403||error.status===404)return 'هذه المسودة غير متاحة للطباعة في نطاقك الحالي.';
  if(error.status===409)return 'تغيرت المسودة أو لم يعد أحد إصدارات الأسئلة متاحًا. أعد تحميل قائمة الاختبارات وراجعها.';
  if(error.status===413||error.status===422)return error.message;
 }
 return 'تعذر تحميل ورقة العمل. أعد المحاولة.';
}
export function TeacherWorksheetDialog({draft,schoolId,onClose}:{draft:AssessmentSummary;schoolId:string;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [keyView,setKeyView]=useState(false);
 const [retry,setRetry]=useState(0);
 const [result,setResult]=useState<{key:boolean;retry:number;sheet?:TeacherWorksheet;error?:string}>();
 const [printError,setPrintError]=useState(false);
 const current=result?.key===keyView&&result.retry===retry?result:undefined;
 useEffect(()=>{dialog.current?.showModal()},[]);
 useEffect(()=>{
  const controller=new AbortController();
  assessmentClient.teacherWorksheet(draft.id,draft.revision,keyView,controller.signal)
   .then(({worksheet})=>{
    if(controller.signal.aborted)return;
    if(!sameSource(worksheet,draft,schoolId,keyView))throw new Error('Worksheet scope/version mismatch');
    setResult({key:keyView,retry,sheet:worksheet});
   }).catch(error=>{if(!controller.signal.aborted)setResult({key:keyView,retry,error:errorMessage(error)})});
  return()=>controller.abort();
 },[draft,schoolId,keyView,retry]);
 const switchView=()=>{setPrintError(false);setKeyView(value=>!value)};
 function print(){
  const container=document.getElementById(printId);
  if(!container||Array.from(container.querySelectorAll('img')).some(img=>!img.complete||img.naturalWidth===0)){
   setPrintError(true);return;
  }
  setPrintError(false);window.print();
 }
 return <dialog ref={dialog} dir="rtl" aria-labelledby="worksheet-title" className="m-auto max-h-[90vh] w-[94%] max-w-4xl overflow-auto rounded-2xl bg-white p-4 text-right shadow-xl backdrop:bg-black/50" onCancel={e=>{e.preventDefault();onClose()}}>
  <header className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2">
   <h2 id="worksheet-title" className="text-lg font-black">معاينة ورقة العمل</h2>
   <button type="button" onClick={onClose} className="rounded-lg border px-3 py-2 text-sm font-bold">إغلاق</button>
  </header>
  {!current?<p role="status">جارٍ تحضير المستند من المسودة…</p>:current.error?<div role="alert" className="space-y-2 text-rose-800"><p>{current.error}</p><button type="button" className="underline" onClick={()=>setRetry(v=>v+1)}>إعادة المحاولة</button>{keyView&&<button className="mr-3 underline" type="button" onClick={switchView}>العودة لورقة العمل</button>}</div>:current.sheet&&<>
   <div className="mb-3 flex flex-wrap gap-2">
    <button type="button" onClick={switchView} className="rounded-lg border px-3 py-2 text-sm font-bold">{keyView?'العودة لورقة العمل':'عرض نموذج الإجابة'}</button>
    <button type="button" onClick={print} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-bold text-white">طباعة / PDF</button>
   </div>
   {printError&&<p role="alert" className="mb-3 text-rose-800">لم تكتمل وسائط الورقة. انتظر التحميل أو أعد المحاولة قبل الطباعة. <button type="button" className="font-bold underline" onClick={()=>{setPrintError(false);setRetry(v=>v+1)}}>إعادة تحميل الورقة</button></p>}
   <Sheet worksheet={current.sheet} keyView={keyView}/>
   {createPortal(<div id={printId} className="hidden">
    <style>{`@media print { @page {size:A4; margin:12mm} html,body {color-scheme:light!important;background:#fff!important;color:#111!important} #${printId} article, #${printId} article * {color:#111!important;background-color:transparent!important;border-color:#d1d5db!important} #${printId} article {background-color:#fff!important} body > :not(#${printId}) {display:none!important} #${printId}{display:block!important;color:#111;background:#fff} #${printId} .teacher-worksheet {border:0;padding:0} #${printId} .worksheet-question {break-inside:avoid} }`}</style>
    <Sheet worksheet={current.sheet} keyView={keyView}/>
   </div>,document.body)}
  </>}
 </dialog>;
}
