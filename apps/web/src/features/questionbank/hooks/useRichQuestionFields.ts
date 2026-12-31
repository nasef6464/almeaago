import { useRef, useState, type ClipboardEvent, type FocusEvent } from 'react';
import { editQuestionTable, type TableAction, formatQuestionSelection, type TextFormat, applyFormulaRange, captureFormulaRange, type FormulaRange } from '../utils/questionFormulaComposer';
import { protectLatexForHtmlSanitizer } from '../../../lib/questionMath';
import { formatDigitsForRtl, type RtlMathDigitsMode } from '../../../lib/rtlMath/arabicRtlMath';
import { resolveNumericStyles, type LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { hasRichQuestionMarkup, normalizePastedQuestionText, normalizeWordPlainText } from '../utils/wordPasteNormalize';

type FieldElement = HTMLInputElement | HTMLTextAreaElement;
// Limit conversion to the new keystroke. Leave pasted markup, TeX and identifiers intact.
export function localizeTypedDigit(event: Event, mode: RtlMathDigitsMode) {
  const el = event.target;
  if (mode === 'preserve' || !(event instanceof InputEvent) || event.isComposing ||
      event.inputType !== 'insertText' || !event.data || !/^[0-9٠-٩۰-۹]$/.test(event.data) ||
      !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
  const end = el.selectionStart;
  if (!end || el.value[end - 1] !== event.data) return;
  const before = el.value.slice(0, end - 1);
  if (before.split(/\$\$?/).length % 2 === 0 || /<\/?[a-zA-Z][^<>]*$/.test(before) ||
      /[a-zA-Z\\]/.test(before.split(/\s/).pop() || '') || /[a-zA-Z]/.test(el.value[end] || '')) return;
  const digit = formatDigitsForRtl(event.data, mode);
  if (digit !== event.data) el.setRangeText(digit, end - 1, end, 'end');
}

export type FormulaControls<TField extends string> = {
  registerField: (field: TField) => (element: FieldElement | null) => void;
  openFormula: (field?: TField) => void;
  disabled: boolean;
  activeField: TField;
  formatSelection: (field:TField,format:TextFormat)=>void;
  table:(field:TField,action:TableAction)=>void;
  history:(field:TField,redo:boolean)=>void;
};
type FormulaTarget<TField extends string> = {field:TField; range:FormulaRange; element:FieldElement; contextKey:string};
export interface UseRichQuestionFieldsOptions<TField extends string> {
  defaultField: TField;
  presentation?: LearnerQuestionPresentation | null;
  contextKey: string;
  disabled?: boolean;
  getValue: (field: TField) => string;
  setValue: (field: TField, nextValue: string) => void;
  onImagePaste?: (event: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
}

/**
 * Shared cursor-aware snippet insertion and Word/MathML paste handler
 * for question authoring and editing forms.
 */
export function useRichQuestionFields<TField extends string>({
  defaultField,
  presentation,
  contextKey,
  disabled = false,
  getValue,
  setValue,
  onImagePaste,
}: UseRichQuestionFieldsOptions<TField>) {
  const [activeField, setActiveField] = useState<TField>(defaultField);
  const activeElementRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);

  const elements = useRef(new Map<TField, FieldElement>());
  const edits=useRef(new Map<TField,{context:string;states:string[];index:number}>());
  const commit=(field:TField,value:string)=>{
    const source=getValue(field);
    if(source===value||disabled)return;
    const prev=edits.current.get(field);
    const states=prev?.context===contextKey && prev.states[prev.index]===source
      ?prev.states.slice(0,prev.index+1):[source];
    states.push(value);
    if(states.length>21)states.shift();
    edits.current.set(field,{context:contextKey,states,index:states.length-1});
    setValue(field,value);
  };
  const history=(field:TField,redo:boolean)=>{
    const prev=edits.current.get(field);
    if(disabled||!prev||prev.context!==contextKey||prev.states[prev.index]!==getValue(field)){
      setFormulaError('للتراجع عن الكتابة المباشرة استخدم اختصار التراجع داخل الحقل.');return;
    }
    const index=prev.index+(redo?1:-1);
    if(index<0||index>=prev.states.length)return;
    prev.index=index;setValue(field,prev.states[index]);setFormulaError('');
    elements.current.get(field)?.focus();
  };
  const latest = useRef({getValue,setValue:commit,contextKey,disabled});
  latest.current = {getValue,setValue:commit,contextKey,disabled};
  const [formulaTarget,setFormulaTarget] = useState<FormulaTarget<TField>|null>(null);
  const [formulaError,setFormulaError] = useState('');
  const mode = resolveNumericStyles({numericStyle:presentation?.numericStyle ?? 'context'}, undefined, presentation?.mathDirection ?? 'ltr').text;
  const registerField = (field:TField) => {
    const onInput = (event:Event) => localizeTypedDigit(event, mode);
    return (element:FieldElement|null) => {
      elements.current.get(field)?.removeEventListener('input', onInput);
      if (element) {
        elements.current.set(field,element);
        element.addEventListener('input', onInput);
      } else elements.current.delete(field);
    };
  };
  const openFormula = (field=activeField) => {
    if(latest.current.disabled)return;
    const element=elements.current.get(field);
    const source=latest.current.getValue(field);
    const range=element&&element.value===source
      ?captureFormulaRange(source,element.selectionStart??source.length,element.selectionEnd??source.length):null;
    if(!element||!range){setFormulaError('اختر موضعًا داخل نص الحقل، بعيدًا عن علامات التنسيق.');return;}
    setFormulaError('');
    setFormulaTarget({field,range,element,contextKey:latest.current.contextKey});
  };
  const restoreTarget = (target:FormulaTarget<TField>,start:number,end=start) => {
    window.requestAnimationFrame(()=>{
      if(latest.current.contextKey===target.contextKey&&elements.current.get(target.field)===target.element&&target.element.isConnected){
        target.element.focus();target.element.setSelectionRange(start,end);
      }
    });
  };
  const cancelFormula = () => {
    if(formulaTarget)restoreTarget(formulaTarget,formulaTarget.range.start,formulaTarget.range.end);
    setFormulaTarget(null);setFormulaError('');
  };
  const confirmFormula = (latex:string) => {
    if(!formulaTarget)return;
    const target=formulaTarget,current=latest.current;
    const next=applyFormulaRange(target.range,current.getValue(target.field),latex);
    if(current.disabled||current.contextKey!==target.contextKey||elements.current.get(target.field)!==target.element||!target.element.isConnected||next===null){
      setFormulaError('تغيّر الحقل أو السؤال منذ فتح المحرر؛ ألغِ العملية وافتح المحرر مجددًا.');return;
    }
    current.setValue(target.field,next);
    setFormulaTarget(null);setFormulaError('');
    restoreTarget(target,target.range.start+next.length-target.range.source.length+target.range.end-target.range.start);
  };
  const formatSelection = (field:TField,format:TextFormat) => {
    const el=elements.current.get(field);
    const source=getValue(field);
    if(disabled || !el?.isConnected || el.value!==source || el.readOnly || el.disabled) return;
    if(el!==activeElementRef.current){el.focus();setFormulaError('حدّد النص المطلوب تنسيقه أولًا.');return;}
    const next=formatQuestionSelection(source,el.selectionStart??0,el.selectionEnd??0,format);
    if(!next){setFormulaError('حدّد النص المطلوب داخل الخانة. حدّد المعادلة كاملة وتجنّب علامات التنسيق.');return;}
    setFormulaError('');
    commit(field,next.value);
    window.requestAnimationFrame(()=>{
      if(latest.current.contextKey===contextKey && elements.current.get(field)===el && el.value===next.value){
        el.focus();el.setSelectionRange(next.start,next.end);
      }
    });
  };
  const table=(field:TField,action:TableAction)=>{
    const el=elements.current.get(field);
    if(disabled||!el?.isConnected||el.readOnly||el.disabled||el.value!==getValue(field))return;
    const next=editQuestionTable(el.value,el.selectionStart??0,action);
    if(!next){setFormulaError('ضع المؤشر داخل خلية من جدول المحرر. الحذف متاح للصفوف والأعمدة الفارغة فقط.');return;}
    setFormulaError('');commit(field,next.value);
    window.requestAnimationFrame(()=>{
      if(latest.current.contextKey===contextKey&&elements.current.get(field)===el&&el.value===next.value){
        el.focus();el.setSelectionRange(next.start,next.start);
      }
    });
  };
  const formula:FormulaControls<TField>={registerField,openFormula,disabled,activeField,formatSelection,table,history};
  const registerFocus = (field: TField) => (
    event: FocusEvent<HTMLTextAreaElement | HTMLInputElement>,
  ) => {
    setActiveField(field);
    if(!formulaTarget)setFormulaError('');
    activeElementRef.current = event.currentTarget;
  };

  const insertAtCursor = (snippet: string) => {
    const el = activeElementRef.current;
    const current = getValue(activeField);
    if (el?.isConnected && el.value===current && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = `${current.slice(0, start)}${snippet}${current.slice(end)}`;
      commit(activeField, next);
      window.requestAnimationFrame(() => {
        el.focus();
        const pos = start + snippet.length;
        el.setSelectionRange(pos, pos);
      });
      return;
    }
    commit(activeField, current ? `${current} ${snippet}` : snippet);
  };

  const handleRichPaste = (field: TField) => (
    event: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>,
  ) => {
    const items = Array.from(event.clipboardData?.items || []);
    const htmlText = event.clipboardData?.getData('text/html') || '';
    const plainText = event.clipboardData?.getData('text/plain') || '';
    const hasImage=items.some(item=>item.type.startsWith('image/'));
    const richText=hasRichQuestionMarkup(htmlText) && (plainText.trim()||/<math[\s>]/i.test(htmlText));
    if(hasImage && !richText && !plainText.trim()){
      if(field==='text'&&onImagePaste)onImagePaste(event);
      else {event.preventDefault();setFormulaError('استخدم زر الصورة أو الرسم الخاص بالخانة حتى لا تتغير صورة السؤال.');}
      return;
    }
    if(hasImage)setFormulaError('تم اختيار النص من الحافظة. أرفق أي رسم مستقل في خانته وراجع المعاينة.');
    if (!htmlText && !plainText) return;
    if (!hasRichQuestionMarkup(htmlText)) return;

    event.preventDefault();
    event.stopPropagation();
    const normalized = normalizePastedQuestionText(plainText, htmlText, protectLatexForHtmlSanitizer);
    if (!normalized){setFormulaError('تعذر قراءة المحتوى. جرّب لصق النص أو إدراج المعادلة من المحرر.');return;}
    if (/<(?:\w+:)?oMath(?:Para)?[\s>]/i.test(htmlText)) {
      setFormulaError(normalized === normalizeWordPlainText(plainText)
        ? 'لُصقت معادلة Word كنص. راجع الكسر والأس والجذر قبل الحفظ.'
        : 'راجع المعادلة المنقولة من Word في المعاينة.');
    }
    const el = event.currentTarget;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = `${el.value.slice(0, start)}${normalized}${el.value.slice(end)}`;
    commit(field, next);
    window.requestAnimationFrame(() => {
      const pos = start + normalized.length;
      el.setSelectionRange(pos, pos);
    });
  };

  return { registerFocus, insertAtCursor, handleRichPaste, formula, formulaTarget, formulaError, confirmFormula, cancelFormula };
}
