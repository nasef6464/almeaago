import { useRef, useState, type ClipboardEvent, type FocusEvent } from 'react';
import { formatQuestionSelection, type TextFormat, applyFormulaRange, captureFormulaRange, type FormulaRange } from '../utils/questionFormulaComposer';
import { protectLatexForHtmlSanitizer } from '../../../lib/questionMath';
import { hasRichQuestionMarkup, normalizePastedQuestionText } from '../utils/wordPasteNormalize';

type FieldElement = HTMLInputElement | HTMLTextAreaElement;
export type FormulaControls<TField extends string> = {
  registerField: (field: TField) => (element: FieldElement | null) => void;
  openFormula: (field?: TField) => void;
  disabled: boolean;
  activeField: TField;
  formatSelection: (field:TField,format:TextFormat)=>void;
};
type FormulaTarget<TField extends string> = {field:TField; range:FormulaRange; element:FieldElement; contextKey:string};
export interface UseRichQuestionFieldsOptions<TField extends string> {
  defaultField: TField;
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
  contextKey,
  disabled = false,
  getValue,
  setValue,
  onImagePaste,
}: UseRichQuestionFieldsOptions<TField>) {
  const [activeField, setActiveField] = useState<TField>(defaultField);
  const activeElementRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);

  const elements = useRef(new Map<TField, FieldElement>());
  const latest = useRef({getValue,setValue,contextKey,disabled});
  latest.current = {getValue,setValue,contextKey,disabled};
  const [formulaTarget,setFormulaTarget] = useState<FormulaTarget<TField>|null>(null);
  const [formulaError,setFormulaError] = useState('');
  const registerField = (field:TField) => (element:FieldElement|null) => {
    if(element)elements.current.set(field,element);
    else elements.current.delete(field);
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
    setValue(field,next.value);
    window.requestAnimationFrame(()=>{
      if(latest.current.contextKey===contextKey && elements.current.get(field)===el && el.value===next.value){
        el.focus();el.setSelectionRange(next.start,next.end);
      }
    });
  };
  const formula:FormulaControls<TField>={registerField,openFormula,disabled,activeField,formatSelection};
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
      setValue(activeField, next);
      window.requestAnimationFrame(() => {
        el.focus();
        const pos = start + snippet.length;
        el.setSelectionRange(pos, pos);
      });
      return;
    }
    setValue(activeField, current ? `${current} ${snippet}` : snippet);
  };

  const handleRichPaste = (field: TField) => (
    event: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>,
  ) => {
    const items = Array.from(event.clipboardData?.items || []);
    if (onImagePaste && items.some((item) => item.type.startsWith('image/'))) {
      onImagePaste(event);
      return;
    }
    const htmlText = event.clipboardData?.getData('text/html') || '';
    const plainText = event.clipboardData?.getData('text/plain') || '';
    if (!htmlText && !plainText) return;
    if (!hasRichQuestionMarkup(htmlText)) return;

    event.preventDefault();
    event.stopPropagation();
    const normalized = normalizePastedQuestionText(plainText, htmlText, protectLatexForHtmlSanitizer);
    if (!normalized) return;
    const el = event.currentTarget;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = `${el.value.slice(0, start)}${normalized}${el.value.slice(end)}`;
    setValue(field, next);
    window.requestAnimationFrame(() => {
      const pos = start + normalized.length;
      el.setSelectionRange(pos, pos);
    });
  };

  return { registerFocus, insertAtCursor, handleRichPaste, formula, formulaTarget, formulaError, confirmFormula, cancelFormula };
}
