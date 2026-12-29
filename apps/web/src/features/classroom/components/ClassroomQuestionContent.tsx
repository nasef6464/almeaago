import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AutomaticChoiceGrid } from '../../../shared/components/AutomaticChoiceGrid';
import { QuestionStemLayout } from '../../../shared/components/QuestionStemLayout';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { assessmentOptionLabel, showOptionLabels, showOptionText, stripDuplicateOptionLabel } from '../../../shared/questionPresentation';
import { QuestionImageZoomModal } from '../../assessment/components/QuestionImageZoomModal';
import { ChoiceArtwork } from '../../learning/components/ChoiceArtwork';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';
import type { ClassroomLiveQuestion } from '../api/classroom-types';

export function ClassroomQuestionContent({ question: q, action, disabled, answer }: {
  question: ClassroomLiveQuestion;
  action: string;
  disabled: boolean;
  answer: (index: number) => void;
}) {
  const [zoom, setZoom] = useState<string | null>(null);
  const presentation = q.learnerPresentation ?? undefined;
  const embedded = q.optionsEmbeddedInImage;
  const hasImages = !embedded && q.options.some(option => Boolean(option.assetId));
  return (
    <>
      {q.passage ? (
        <QuestionRichContent as="div" value={q.passage} mathDirection={presentation?.mathDirection}
          className="mt-3 rounded-2xl border border-slate-100 bg-slate-50 p-3 text-right text-xs font-bold leading-7 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300" />
      ) : null}
      <QuestionStemLayout
        text={<QuestionRichContent as="div" value={q.text || q.imageAlt || 'سؤال بصري'}
          mathDirection={presentation?.mathDirection} presentation={presentation} className="mt-3 text-lg font-black leading-8 text-slate-900 dark:text-white sm:text-xl" />}
        figure={q.imageAssetId ? <div className="mt-3"><QuestionAssetImage assetId={q.imageAssetId} alt={q.imageAlt || 'صورة السؤال'} onZoom={setZoom} /></div> : null}
      />
      <AutomaticChoiceGrid stemText={q.text || q.imageAlt} presentation={presentation} className="mt-6 gap-3" count={q.options.length} hasImages={hasImages}
        separatesStemArtwork={hasImages && Boolean(q.imageAssetId)}
        changeKey={JSON.stringify([q.questionId, q.questionVersion, q.options, presentation])}>
        {q.options.map((o, displayIndex) => {
          const isSelected = q.selectedOptionIndex === o.index;
          const isCorrect = q.revealed && q.correctOptionIndex === o.index;
          const isWrong = q.revealed && isSelected && !isCorrect;
          const label = assessmentOptionLabel(undefined, {...q, learnerPresentation: presentation}, o, displayIndex);
          const labelsVisible = showOptionLabels(presentation, embedded);
          const textVisible = showOptionText(presentation, embedded);
          const hasArtwork = !embedded && Boolean(o.assetId);
          const visibleText = stripDuplicateOptionLabel(o.text, label, hasArtwork, labelsVisible);
          const tone = isCorrect
            ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
            : isWrong ? 'border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
            : isSelected ? 'border-indigo-600 bg-indigo-50 text-indigo-900 shadow-sm dark:bg-indigo-950/50 dark:text-indigo-200'
            : 'border-slate-100 bg-white hover:border-indigo-200 dark:border-slate-800 dark:bg-slate-900 text-slate-800 dark:text-slate-200';
          const button = (
            <button type="button" aria-pressed={isSelected}
              aria-label={!labelsVisible && (!textVisible || !o.text) ? `الخيار ${label}` : undefined}
              data-testid={`classroom-answer-${q.ordinal}-${o.index}`}
              disabled={q.revealed || disabled || action !== ''} onClick={() => answer(o.index)}
              className={`flex min-h-12 min-w-0 items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-right font-black transition disabled:cursor-default ${hasImages ? 'choice-stretched-select' : `border-2 ${tone}`}`}>
              <div className="flex min-w-0 items-center gap-2">
                {labelsVisible ? <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black ${isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>{label}</span> : null}
                {textVisible && (visibleText || !o.assetId) ? <QuestionRichContent className="choice-fit-text text-sm"
                  value={visibleText || `الخيار ${o.index + 1}`} mathDirection={presentation?.mathDirection} /> : null}
              </div>
              {action === `${q.ordinal}:${o.index}` ? <Loader2 className="shrink-0 animate-spin text-indigo-600" size={18} /> : null}
            </button>
          );
          return hasImages ? <div key={o.index} className={`choice-artwork-tile relative rounded-2xl border-2 pr-1 pl-2 ${tone}`}>
            {button}<ChoiceArtwork asset={o.assetId} alt={`صورة الخيار ${label}`} onZoom={setZoom} />
          </div> : <div key={o.index} className="grid">{button}</div>;
        })}
      </AutomaticChoiceGrid>
      <QuestionImageZoomModal imageUrl={zoom} onClose={() => setZoom(null)} />
    </>
  );
}
