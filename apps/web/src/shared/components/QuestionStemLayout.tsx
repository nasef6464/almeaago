import type { ReactNode } from 'react';
import './automaticChoiceGrid.css';

/**
 * Stem text + stem figure as the book lays them out: figure beside the text
 * in a wide container, below it in a narrow one, always larger than a choice
 * figure and never cropped (object-fit: contain in the stylesheet). The
 * wrapper is the query container, so the review phone preview (a narrow
 * frame on a wide screen) stacks exactly like a real phone.
 */
export function QuestionStemLayout({ text, figure }: { text?: ReactNode; figure?: ReactNode }) {
  if (!figure) return <>{text}</>;
  if (!text) {
    return (
      <div className="learner-stem-container">
        <div className="learner-stem-figure">{figure}</div>
      </div>
    );
  }
  return (
    <div className="learner-stem-container">
      <div className="learner-stem-layout">
        <div className="learner-stem-text">{text}</div>
        <div className="learner-stem-figure">{figure}</div>
      </div>
    </div>
  );
}
