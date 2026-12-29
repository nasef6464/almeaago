import type { ReactNode, SyntheticEvent } from 'react';
import './automaticChoiceGrid.css';

/**
 * Stem text + stem figure as the book lays them out: figure beside the text
 * in a wide container, below it in a narrow one or when the artwork is a
 * wide table/diagram, always larger than a choice
 * figure and never cropped (object-fit: contain in the stylesheet). The
 * wrapper is the query container, so the review phone preview (a narrow
 * frame on a wide screen) stacks exactly like a real phone.
 */
// Classify only the loaded stem image's intrinsic geometry; no additional
// image request, server metadata or stored question changes are needed.
function classifyStemArtwork(event: SyntheticEvent<HTMLDivElement>) {
  const image = event.target;
  if (!(image instanceof HTMLImageElement)) return;
  image.toggleAttribute('data-wide-stem-artwork', image.naturalHeight > 0 && image.naturalWidth / image.naturalHeight >= 2.5);
}

export function QuestionStemLayout({ text, figure }: { text?: ReactNode; figure?: ReactNode }) {
  if (!figure) return <>{text}</>;
  if (!text) {
    return (
      <div className="learner-stem-container">
        <div className="learner-stem-figure" onLoadCapture={classifyStemArtwork}>{figure}</div>
      </div>
    );
  }
  return (
    <div className="learner-stem-container">
      <div className="learner-stem-layout">
        <div className="learner-stem-text">{text}</div>
        <div className="learner-stem-figure" onLoadCapture={classifyStemArtwork}>{figure}</div>
      </div>
    </div>
  );
}
