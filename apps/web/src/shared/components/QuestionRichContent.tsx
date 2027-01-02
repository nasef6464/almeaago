import { useEffect, useMemo } from 'react';
import {
  loadRtlMathCss,
  normalizeQuestionHtml,
  type QuestionMathDirection,
} from '../../lib/questionHtml';
import { resolveQuestionDirection, resolveNumericStyles, type LearnerQuestionPresentation } from '../questionPresentation';

export interface QuestionRichContentProps {
  value?: string | null;
  mathDirection?: QuestionMathDirection | null;
  /** The question's own presentation, used only when the text has no letters. */
  presentation?: LearnerQuestionPresentation | null;
  className?: string;
  as?: 'span' | 'div' | 'p';
}

/**
 * The single display boundary for authored question text, passages, options,
 * explanations and hints. LTR uses KaTeX via normalizeQuestionHtml; RTL uses
 * the isolated arabicRtlMath renderer with its stylesheet loaded on demand.
 */
export function QuestionRichContent({
  value,
  mathDirection,
  presentation,
  className,
  as: Tag = 'span',
}: QuestionRichContentProps) {
  const direction: QuestionMathDirection = (mathDirection ?? presentation?.mathDirection) === 'rtl' ? 'rtl' : 'ltr';
  // The stored text decides its own paragraph direction: an English question
  // inside the Arabic interface must not be reordered right-to-left. Text with
  // no letters at all (a bare number or formula) takes the question's own
  // language, so an English stem stays left-aligned and its math keeps order.
  const contentDirection = useMemo(() => resolveQuestionDirection(value, presentation), [value, presentation]);
  const digits = resolveNumericStyles(presentation,contentDirection,direction);
  useEffect(() => {if (direction === 'rtl' || digits.math === 'arabic-indic' || value?.includes('\\almeaaRTL{')) loadRtlMathCss();}, [direction,digits.math,value]);
  const html = useMemo(() => normalizeQuestionHtml(value, direction, digits.text,digits.math,presentation?.numericStyle==='context',contentDirection), [value, direction, digits.text,digits.math,presentation?.numericStyle]);
  return (
    <Tag
      dir={contentDirection}
      className={['question-rich-content', className].filter(Boolean).join(' ') || undefined}
      data-math-direction={direction}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
