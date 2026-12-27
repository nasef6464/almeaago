import type { ReactNode } from 'react';
import './automaticChoiceGrid.css';

/**
 * Stem text + stem figure as the book lays them out: figure beside the text
 * on wide screens, below it on narrow ones, always larger than a choice
 * figure and never cropped (object-fit: contain in the stylesheet).
 */
export function QuestionStemLayout({ text, figure }: { text?: ReactNode; figure?: ReactNode }) {
  if (!figure) return <>{text}</>;
  if (!text) return <div className="learner-stem-figure">{figure}</div>;
  return (
    <div className="learner-stem-layout">
      <div className="learner-stem-text">{text}</div>
      <div className="learner-stem-figure">{figure}</div>
    </div>
  );
}
