import type { FormulaControls } from '../hooks/useRichQuestionFields';
import type { TextFormat } from '../utils/questionTextEditing';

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
