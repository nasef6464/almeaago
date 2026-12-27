import { useRef, useState, type ClipboardEvent, type FocusEvent } from 'react';
import { protectLatexForHtmlSanitizer } from '../../../lib/questionMath';
import { hasRichQuestionMarkup, normalizePastedQuestionText } from '../utils/wordPasteNormalize';

export interface UseRichQuestionFieldsOptions<TField extends string> {
  defaultField: TField;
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
  getValue,
  setValue,
  onImagePaste,
}: UseRichQuestionFieldsOptions<TField>) {
  const [activeField, setActiveField] = useState<TField>(defaultField);
  const activeElementRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);

  const registerFocus = (field: TField) => (
    event: FocusEvent<HTMLTextAreaElement | HTMLInputElement>,
  ) => {
    setActiveField(field);
    activeElementRef.current = event.currentTarget;
  };

  const insertAtCursor = (snippet: string) => {
    const el = activeElementRef.current;
    const current = getValue(activeField);
    if (el && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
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

  return { registerFocus, insertAtCursor, handleRichPaste };
}
