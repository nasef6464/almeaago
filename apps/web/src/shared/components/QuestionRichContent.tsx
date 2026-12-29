import { useEffect, useMemo } from 'react';
import {
  loadRtlMathCss,
  normalizeQuestionHtml,
  type QuestionMathDirection,
} from '../../lib/questionHtml';
import { resolveContentDirection } from '../questionPresentation';

export interface QuestionRichContentProps {
  value?: string | null;
  mathDirection?: QuestionMathDirection | null;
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
  mathDirection = 'ltr',
  className,
  as: Tag = 'span',
}: QuestionRichContentProps) {
  const direction: QuestionMathDirection = mathDirection === 'rtl' ? 'rtl' : 'ltr';
  useEffect(() => {
    if (direction === 'rtl') loadRtlMathCss();
  }, [direction]);
  const html = useMemo(() => normalizeQuestionHtml(value, direction), [value, direction]);
  // The stored text decides its own paragraph direction: an English question
  // inside the Arabic interface must not be reordered right-to-left.
  const contentDirection = useMemo(() => resolveContentDirection(value), [value]);
  return (
    <Tag
      dir={contentDirection}
      className={['question-rich-content', className].filter(Boolean).join(' ') || undefined}
      data-math-direction={direction}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
