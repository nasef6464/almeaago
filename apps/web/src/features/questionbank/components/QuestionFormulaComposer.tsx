import { useEffect, useId, useRef, useState } from 'react';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { resolveNumericStyles, type LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { formatDigitsForRtl } from '../../../lib/rtlMath/arabicRtlMath';
import {resolveFormulaNotation,type QuestionMathDirection} from '../../../lib/questionMath';
import { type TextFormat, createTemplateLatex, detectFormulaTemplate, validateFormulaLatex, type FormulaRange, type FormulaTemplate } from '../utils/questionFormulaComposer';
import type { FormulaControls } from '../hooks/useRichQuestionFields';

export function questionFormulaFieldLabel(field:string):string {
  if(field.startsWith('option-'))return `الخيار ${Number(field.slice(7))+1}`;
  return ({text:'نص السؤال',passage:'القطعة',explanation:'الشرح',hint:'التلميح',solvingStrategy:'استراتيجية الحل'} as Record<string,string>)[field]||field;
}
export function QuestionFormulaButton<TField extends string>({field,formula}:{field:TField;formula:FormulaControls<TField>}) {
  const label=questionFormulaFieldLabel(field);
  return <span className="inline-flex flex-wrap items-center gap-1" dir="rtl">
    <button type="button" disabled={formula.disabled} aria-label={`إدراج معادلة في ${label}`} onClick={()=>formula.openFormula(field)}
    className="mb-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">∑ معادلة</button>
    {field===formula.activeField && <QuestionTextTools label={label} disabled={formula.disabled} onFormat={format=>formula.formatSelection(field,format)}/>}
    {field===formula.activeField && <span className="inline-flex flex-wrap gap-1" dir="rtl">
      {[false,true].map(redo=><button key={String(redo)} type="button" disabled={formula.disabled}
        className="rounded border px-2 py-1 text-xs" onMouseDown={e=>e.preventDefault()}
        onClick={()=>formula.history(field,redo)}>{redo?'إعادة التنسيق':'تراجع عن التنسيق'}</button>)}
      {([['insert','جدول ٢×٢'],['row','+ صف'],['column','+ عمود'],['removeRow','حذف صف'],['removeColumn','حذف عمود'],['rtl','خلية عربية'],['ltr','خلية إنجليزية']] as const).map(([action,title])=>
        <button key={action} type="button" className="rounded border px-2 py-1 text-xs" disabled={formula.disabled}
          aria-label={title+' في '+label} onMouseDown={e=>e.preventDefault()} onClick={()=>formula.table(field,action)}>{title}</button>)}
    </span>}
  </span>;
}

export function QuestionTextTools({label,disabled,onFormat,drawing=false}:{drawing?:boolean;label:string;disabled:boolean;onFormat:(format:TextFormat)=>void}) {
  return <span role="group" aria-label={'تنسيق '+label} dir="rtl" className="inline-flex flex-wrap gap-1">
    {([['bold','عريض'],...(!drawing?([['highlight','تمييز'],['strike','شطب']] as const):[]),['italic','مائل'],['underline','تسطير'],['rtl','يمين إلى يسار'],['ltr','يسار إلى يمين']] as const).map(([key,name])=>(
      <button key={key} type="button" disabled={disabled} aria-label={name+' في '+label}
        className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-xs text-indigo-800 hover:bg-indigo-50 disabled:opacity-50"
        onMouseDown={event=>event.preventDefault()} onClick={()=>onFormat(key)}>{name}</button>
    ))}
  </span>;
}
const matrixSlots=(n:number)=>Array.from({length:n*n},(_,i)=>`صف ${Math.floor(i/n)+1}، عمود ${i%n+1}`);
const templates:Array<{id:FormulaTemplate;name:string;slots:string[]}>= [
  {id:'expression',name:'تعبير',slots:['التعبير']},{id:'fraction',name:'كسر',slots:['البسط','المقام']},
  {id:'squareRoot',name:'جذر تربيعي',slots:['ما تحت الجذر']},{id:'indexedRoot',name:'جذر ذو دليل',slots:['ما تحت الجذر','دليل الجذر']},
  {id:'power',name:'أس',slots:['الأساس','الأس']},{id:'subscript',name:'دليل سفلي',slots:['الأساس','الدليل']},
  {id:'matrix2',name:'مصفوفة ٢×٢',slots:matrixSlots(2)},{id:'matrix3',name:'مصفوفة ٣×٣',slots:matrixSlots(3)},
  {id:'vector',name:'متجه',slots:['المتجه']},{id:'mean',name:'متوسط',slots:['القيمة']},{id:'rate',name:'معدل',slots:['القيمة']},
  {id:'group',name:'أقواس',slots:['ما داخل الأقواس']},{id:'comparison',name:'مقارنة',slots:['الطرف الأول','علامة المقارنة','الطرف الثاني']},
];
type Props={field:string;range:FormulaRange;mathDirection?:QuestionMathDirection;presentation?:LearnerQuestionPresentation;error:string;onConfirm:(latex:string)=>void;onCancel:()=>void};
export function QuestionFormulaComposer({field,range,mathDirection='ltr',presentation,error,onConfirm,onCancel}:Props){
  const ref=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  const initial=resolveFormulaNotation(range.initialLatex,mathDirection);
  const [chosenDirection,setChosenDirection]=useState<QuestionMathDirection>(initial?.direction??mathDirection);
  const [kind,setKind]=useState<FormulaTemplate|'latex'>(range.initialLatex?'latex':'expression');
  const [slots,setSlots]=useState<string[]>(['']);
  const digits=resolveNumericStyles({numericStyle:presentation?.numericStyle??'context'},undefined,chosenDirection).math;
  const [raw,setRaw]=useState(initial?.latex??range.initialLatex);
  const [parts,setParts]=useState<string[]>([]);
  const selected=templates.find(template=>template.id===kind);
  const segment=kind==='latex'?raw:createTemplateLatex(kind,slots)||'';
  const latex=kind==='latex'?raw:parts.join('')+segment;
  const wrapped=chosenDirection!==mathDirection||initial?.explicit?`\\almeaa${chosenDirection.toUpperCase()}{${latex}}`:latex;
  const invalid=validateFormulaLatex(wrapped,mathDirection);
  const invalidSegment=validateFormulaLatex(segment,chosenDirection);
  const editable=kind==='latex'?detectFormulaTemplate(raw):null;
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>dialog?.close();},[]);
  const choose=(next:FormulaTemplate|'latex')=>{
    if(next===kind)return;
    if(next==='latex'){setRaw(latex);setParts([]);}
    else setSlots((templates.find(t=>t.id===next)?.slots||[]).map((_,i)=>next==='comparison'&&i===1?'=':''));
    setKind(next);
  };
  const appendSegment=()=>{
    if(kind==='latex'||invalidSegment||invalid||parts.length>=24)return;
    setParts(old=>[...old,segment]);
    setSlots((selected?.slots||[]).map((_,i)=>kind==='comparison'&&i===1?'=':''));
  };
  return <dialog ref={ref} aria-labelledby={titleId} onCancel={event=>{event.preventDefault();onCancel();}} onPaste={event=>event.stopPropagation()} dir="rtl"
    className="w-[calc(100%-1.5rem)] max-w-xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-indigo-200 bg-white p-4 text-slate-900 shadow-xl backdrop:bg-slate-950/50 sm:p-6">
    <h2 id={titleId} className="text-lg font-black">محرر المعادلات البصري</h2>
    <p className="mb-3 text-sm text-slate-600">موضع الإدراج: <b>{questionFormulaFieldLabel(field)}</b></p>
    <label className="mb-3 block text-sm font-bold">اتجاه هذه المعادلة<select aria-label="اتجاه هذه المعادلة" value={chosenDirection} onChange={e=>setChosenDirection(e.target.value as QuestionMathDirection)} className="ms-2 rounded-lg border p-2"><option value="rtl">العربية — ١٢٣</option><option value="ltr">English — 123</option></select></label>
    <div className="flex flex-wrap gap-2" role="group" aria-label="قوالب المعادلات">
      {templates.map(template=><button key={template.id} type="button" aria-pressed={kind===template.id} onClick={()=>choose(template.id)}
        className={`rounded-lg border px-3 py-2 text-xs font-bold ${kind===template.id?'bg-indigo-600 text-white':'bg-white text-indigo-800'}`}>{template.name}</button>)}
      <button type="button" aria-pressed={kind==='latex'} onClick={()=>choose('latex')} className="rounded-lg border px-3 py-2 text-xs font-bold">صيغة LaTeX</button>
    </div>
    {editable?<button type="button" onClick={()=>{setKind(editable.kind);setSlots(editable.slots);setParts([]);}} className="mt-2 rounded-lg border px-3 py-2 text-xs font-bold text-indigo-800">تحرير القالب بصريًا</button>:null}
    <div dir={kind==='matrix2'||kind==='matrix3'?chosenDirection:'rtl'} className={`my-4 grid gap-2 ${kind==='matrix2'?'grid-cols-2':kind==='matrix3'?'grid-cols-3':''}`}>
      {kind==='latex'?<label className="text-sm font-bold">صيغة LaTeX<textarea id="latex-code" dir="ltr" value={raw} maxLength={512} onChange={event=>setRaw(event.target.value)} rows={3} className="mt-1 block w-full rounded-lg border p-2 font-mono"/></label>:
        selected?.slots.map((label,index)=><label key={label} className="text-sm font-bold">{label}
          {kind==='comparison'&&index===1?<select value={slots[index]||'='} onChange={event=>setSlots(old=>old.map((value,i)=>i===index?event.target.value:value))} className="mt-1 block w-full rounded-lg border p-2">{['=','<','>','\\le','\\ge','\\neq','\\approx'].map(symbol=><option key={symbol}>{symbol}</option>)}</select>:
          <input dir="auto" maxLength={512} value={formatDigitsForRtl(slots[index]||'',digits)} onChange={event=>{
            const input=event.target.value;
            const next=digits==='preserve'?input:formatDigitsForRtl(input,'western');
            setSlots(old=>old.map((value,i)=>i===index?next:value));
          }} className="mt-1 block w-full rounded-lg border p-2"/>}</label>)}
    </div>
    {kind!=='latex'?<div className="mb-3 flex flex-wrap items-center gap-2">
      <button type="button" disabled={Boolean(invalidSegment||invalid)||parts.length>=24} onClick={appendSegment} className="rounded-lg border border-indigo-300 px-2 py-1 text-xs font-bold text-indigo-800 disabled:opacity-50">إضافة جزء للمعادلة</button>
      {parts.length?<><span className="text-xs font-bold">الأجزاء المحفوظة: {parts.length}</span><button type="button" onClick={()=>setParts(old=>old.slice(0,-1))} className="text-xs font-bold text-rose-700">حذف الجزء الأخير</button></>:null}
    </div>:null}
    <div className="min-w-0 rounded-xl border bg-slate-50 p-3">
      <h3 className="mb-2 text-xs font-bold text-slate-700">المعاينة بنفس عرض الطالب</h3>
      {invalid?<p role="status" className="text-sm text-slate-600">{invalid}</p>:<QuestionRichContent value={range.delimiters[0]+wrapped+range.delimiters[1]} mathDirection={mathDirection} presentation={presentation} as="div" className="overflow-x-auto text-center text-xl"/>}
    </div>
    {error?<p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>:null}
    <div className="mt-4 flex justify-end gap-2">
      <button type="button" onClick={onCancel} className="rounded-lg border px-3 py-2">إلغاء</button>
      <button type="button" disabled={Boolean(invalid)} onClick={()=>onConfirm(wrapped)} className="rounded-lg bg-indigo-600 px-3 py-2 font-bold text-white disabled:opacity-50">إدراج المعادلة</button>
    </div>
  </dialog>;
}
