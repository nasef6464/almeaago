import { CheckCircle2, HelpCircle, RotateCcw, X } from 'lucide-react';
import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { optionLabel, showOptionText, stripDuplicateOptionLabel } from '../../../shared/questionPresentation';
import { AutomaticChoiceGrid } from '../../../shared/components/AutomaticChoiceGrid';
import { ChoiceArtwork } from './ChoiceArtwork';
import { GuestCheckpointSignIn } from './GuestCheckpointSignIn';
import { checkpointMediaAssetId, checkpointNeedsSignIn } from './checkpointAssets';
import { QuestionAssetImage } from './QuestionAssetImage';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';

export interface InteractiveQuestionItem {
  id: string;
  timestamp: number;
  text: string;
  options: string[];
  correctOptionIndex?: number;
  imageUrl?: string;
  imageAssetId?: string;
  imageAlt?: string;
  optionsEmbeddedInImage?: boolean;
  optionAssetIds?: string[];
  passage?: string;
  learnerPresentation?: LearnerQuestionPresentation;
  mustPass?: boolean;
  actionOnFail?: 'continue' | 'rewatch';
  rewatchTimestamp?: number;
}

interface OverlayProps {
  activeQuestion: InteractiveQuestionItem;
  selectedOptionIndex: number | null;
  feedback: { isCorrect: boolean; message: string } | null;
  protectedCheckpointLoginUrl?: string;
  pending?: boolean;
  error?: string;
  handleSelectOption(index: number): void;
  handleSkip(): void;
}

export function VideoQuestionOverlay({
  activeQuestion, selectedOptionIndex, feedback, handleSelectOption, handleSkip, pending, error, protectedCheckpointLoginUrl,
}: OverlayProps) {
  if (protectedCheckpointLoginUrl && checkpointNeedsSignIn(activeQuestion)) return <GuestCheckpointSignIn loginUrl={protectedCheckpointLoginUrl} />;
  const imageAssetId = activeQuestion.imageAssetId || checkpointMediaAssetId(activeQuestion.imageUrl);
  const hasImages = !activeQuestion.optionsEmbeddedInImage && Boolean(activeQuestion.optionAssetIds?.some(Boolean));
  const legacyLatin = Boolean(activeQuestion.optionsEmbeddedInImage && activeQuestion.options.some(option => /^[a-d]$/i.test(option.trim())));
  return (
    <div
      role="dialog"
      aria-label="سؤال تفاعلي أثناء الدرس"
      className="fixed inset-0 z-[95] flex items-start justify-center overflow-y-auto overscroll-contain bg-black/80 p-2 backdrop-blur-md animate-fadeIn sm:absolute sm:z-40 sm:p-4"
      dir="rtl"
    >
      <div className="my-auto w-full max-w-2xl shrink-0 rounded-xl sm:rounded-3xl border border-indigo-200/40 bg-white p-3 shadow-2xl sm:p-5 text-right dark:border-slate-700 dark:bg-slate-900">
        {/* Header Badge & Time */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-black text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
            <HelpCircle size={15} />
            سؤال تفاعلي أثناء الدرس
          </span>
          <div className="flex items-center gap-2">
            {activeQuestion.mustPass ? (
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-black text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300">
                إلزامي للمتابعة
              </span>
            ) : (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                اختياري
              </span>
            )}
            <span className="text-xs font-mono font-bold text-slate-500">
              {Math.floor(activeQuestion.timestamp / 60)}:
              {String(activeQuestion.timestamp % 60).padStart(2, '0')}
            </span>
          </div>
        </div>

        {/* Optional Question Image */}
        {imageAssetId ? (
          <QuestionAssetImage assetId={imageAssetId} alt={activeQuestion.imageAlt || 'صورة السؤال'} className="max-h-[min(220px,32dvh)] w-full object-contain" />
        ) : activeQuestion.imageUrl && !activeQuestion.imageUrl.trim().startsWith('/api/v1/media/assets/') ? (
          <div className="mb-4 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-2 text-center dark:border-slate-800 dark:bg-slate-950">
            <img loading="lazy" decoding="async"
              src={activeQuestion.imageUrl}
              alt="صورة توضيحية للسؤال"
              className="max-h-[min(220px,32dvh)] w-full object-contain"
            />
          </div>
        ) : null}

        {!activeQuestion.optionsEmbeddedInImage && activeQuestion.passage ? (
          <QuestionRichContent
            as="div"
            value={activeQuestion.passage}
            mathDirection={activeQuestion.learnerPresentation?.mathDirection}
            className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-right text-xs font-bold leading-7 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
          />
        ) : null}

        {/* Question Text with shared math rendering */}
        {!activeQuestion.optionsEmbeddedInImage && <QuestionRichContent
          as="div"
          value={activeQuestion.text}
          mathDirection={activeQuestion.learnerPresentation?.mathDirection}
          presentation={activeQuestion.learnerPresentation}
          className="question-html mb-5 text-base font-bold leading-relaxed text-slate-900 sm:text-lg dark:text-white"
        />}

        {/* Options Grid */}
        <AutomaticChoiceGrid stemText={!activeQuestion.optionsEmbeddedInImage ? activeQuestion.text : null} presentation={activeQuestion.learnerPresentation} className="gap-2.5" count={activeQuestion.options.length} hasImages={hasImages}
          changeKey={JSON.stringify([activeQuestion.id, activeQuestion.options, activeQuestion.optionAssetIds, activeQuestion.learnerPresentation])}>
          {activeQuestion.options.map((option, idx) => {
            const isSelected = selectedOptionIndex === idx;
            const isCorrect = isSelected ? feedback?.isCorrect === true : idx === activeQuestion.correctOptionIndex;

            let optionStyle =
              'border-slate-200 bg-slate-50 text-slate-800 hover:border-indigo-400 hover:bg-indigo-50/70 hover:text-indigo-900 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-200';

            if (selectedOptionIndex !== null) {
              if (isSelected && isCorrect) {
                optionStyle =
                  'border-emerald-500 bg-emerald-50 text-emerald-900 font-black shadow-xs dark:bg-emerald-950/60 dark:text-emerald-200';
              } else if (isSelected && !isCorrect) {
                optionStyle =
                  'border-rose-500 bg-rose-50 text-rose-900 font-black shadow-xs dark:bg-rose-950/60 dark:text-rose-200';
              } else if (!isSelected && isCorrect && feedback?.isCorrect === false) {
                // Highlight correct answer if failed
                optionStyle =
                  'border-emerald-300 bg-emerald-50/40 text-emerald-800 dark:bg-emerald-950/20 dark:text-emerald-300';
              }
            }

            const label = optionLabel(idx, activeQuestion.learnerPresentation, activeQuestion.optionsEmbeddedInImage ? option : undefined, legacyLatin);
            const button = (
              <button
                type="button"
                aria-pressed={isSelected}
                disabled={pending || Boolean(feedback?.isCorrect)}
                onClick={() => handleSelectOption(idx)}
                className={`flex min-h-12 min-w-0 items-center justify-between gap-3 px-4 py-3 text-right text-sm font-bold transition-all cursor-pointer ${hasImages ? "choice-stretched-select rounded-2xl" : `rounded-2xl border ${optionStyle}`}`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-200/60 text-xs font-black text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                    {label}
                  </span>
                  {!activeQuestion.optionsEmbeddedInImage && showOptionText(activeQuestion.learnerPresentation, false) && <QuestionRichContent
                    className="choice-fit-text question-html"
                    value={stripDuplicateOptionLabel(option, label, Boolean(activeQuestion.optionAssetIds?.[idx]))}
                    mathDirection={activeQuestion.learnerPresentation?.mathDirection}
                  />}
                </div>
                {isSelected && isCorrect ? (
                  <CheckCircle2 size={19} className="shrink-0 text-emerald-600" />
                ) : null}
                {isSelected && !isCorrect ? (
                  <X size={19} className="shrink-0 text-rose-600" />
                ) : null}
              </button>
            );
            const key = `${activeQuestion.id}-${idx}`;
            return hasImages ? (
              <div key={key} className={`choice-artwork-tile relative rounded-2xl border pr-1 pl-2 ${optionStyle}`}>
                {button}
                <ChoiceArtwork asset={activeQuestion.optionAssetIds?.[idx]} alt={`صورة الخيار ${label}`} />
              </div>
            ) : <div key={key} className="grid">{button}</div>;
          })}
        </AutomaticChoiceGrid>

        {error && <p role="alert" className="mt-2 text-rose-700">{error}</p>}
        {/* Feedback Alert */}
        {feedback ? (
          <div
            className={`mt-4 flex items-center gap-2 rounded-2xl p-3.5 text-xs font-bold leading-6 animate-fadeIn ${
              feedback.isCorrect
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'bg-rose-50 text-rose-900 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300'
            }`}
          >
            {feedback.isCorrect ? (
              <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
            ) : (
              <RotateCcw size={18} className="shrink-0 text-rose-600" />
            )}
            <span>{feedback.message}</span>
          </div>
        ) : null}

        {/* Skip Button (For optional questions only) */}
        {!activeQuestion.mustPass && !feedback?.isCorrect ? (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              disabled={pending}
              onClick={handleSkip}
              className="text-xs font-bold text-slate-500 transition hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
            >
              متابعة بدون إجابة الآن
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
