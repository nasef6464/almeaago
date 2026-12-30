import { CheckCircle2 } from 'lucide-react';
import { AutomaticChoiceGrid } from '../../../shared/components/AutomaticChoiceGrid';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { optionLabel, pathPresentation, showOptionLabels, showOptionText, stripDuplicateOptionLabel } from '../../../shared/questionPresentation';
import type { ReviewQuestion } from '../api/review-mastery-client';
import { ChoiceArtwork } from './ChoiceArtwork';

interface Props {
  question: ReviewQuestion;
  hasImages: boolean;
  showAnswer: boolean;
  onZoom: (url: string) => void;
  pathDescriptor?: string;
}

export function ReviewLibraryChoices({ question, hasImages, showAnswer, onZoom, pathDescriptor }: Props) {
  const presentation = pathPresentation(question.learnerPresentation, pathDescriptor);
  const embedded = question.optionsEmbeddedInImage;
  const legacyLatin = embedded && question.options.some(option => /^[a-d]$/i.test(option.text.trim()));
  const showLabels = showOptionLabels(presentation, embedded);
  const showText = !embedded && showOptionText(presentation, false);
  return (
    <AutomaticChoiceGrid stemText={!embedded ? question.text : null} className="mt-4 gap-2" count={question.options.length} hasImages={hasImages} separatesStemArtwork={hasImages && Boolean(question.imageAssetId)}
      changeKey={JSON.stringify([question.id, question.version, presentation, question.options])}>
      {question.options.map((option) => {
        const label = optionLabel(option.index, presentation, embedded ? option.text : undefined, legacyLatin);
        const revealCorrect = showAnswer && question.correctOptionIndex === option.index;
        return (
          <div key={option.index} className={`rounded-xl border text-sm font-bold ${hasImages ? 'choice-artwork-tile p-2' : 'p-3'} ${
            revealCorrect ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-gray-100 bg-gray-50 text-gray-700'
          }`}>
            <div className="min-w-0">
              {showLabels ? <span className="ml-2 inline-block min-w-7 rounded-lg bg-white p-1 text-center">{label}</span> : null}
              {showText ? <QuestionRichContent className="choice-fit-text" value={stripDuplicateOptionLabel(option.text, label, Boolean(option.assetId), showLabels)} mathDirection={presentation?.mathDirection} /> : null}
              {revealCorrect ? <span className="mr-2 inline-flex items-center gap-1 text-xs"><CheckCircle2 size={14} />الإجابة الصحيحة</span> : null}
            </div>
            {hasImages ? <ChoiceArtwork asset={option.assetId} alt={`صورة الخيار ${label}`} onZoom={onZoom} /> : null}
          </div>
        );
      })}
    </AutomaticChoiceGrid>
  );
}
