import { CheckCircle2, HelpCircle, RotateCcw, X } from 'lucide-react';
import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { GuestCheckpointSignIn } from './GuestCheckpointSignIn';
import { checkpointNeedsSignIn } from './checkpointAssets';
import { CheckpointQuestionContent } from './CheckpointQuestionContent';

export interface InteractiveQuestionItem {
  id: string;
  timestamp: number;
  text: string;
  pathCode?: string;
  options: string[];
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
  feedback: { isCorrect: boolean; neutral?: boolean; message: string; correctOptionIndex?: number; explanation?: string } | null;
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

        <CheckpointQuestionContent question={activeQuestion} renderChoice={({index:idx,label,labelsVisible,text,artwork,hasImages})=>{
            const isSelected = selectedOptionIndex === idx;
            const isCorrect = isSelected ? feedback?.isCorrect === true : idx === feedback?.correctOptionIndex;

            let optionStyle =
              'border-slate-200 bg-slate-50 text-slate-800 hover:border-indigo-400 hover:bg-indigo-50/70 hover:text-indigo-900 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-200';

            if (selectedOptionIndex !== null && !feedback?.neutral) {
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

            const button = (
              <button
                type="button"
                aria-pressed={isSelected}
                aria-label={!labelsVisible&&!text?label:undefined}
                disabled={pending || Boolean(feedback?.isCorrect)}
                onClick={() => handleSelectOption(idx)}
                className={`flex min-h-12 min-w-0 items-center justify-between gap-3 px-4 py-3 text-right text-sm font-bold transition-all cursor-pointer ${hasImages ? "choice-stretched-select rounded-2xl" : `rounded-2xl border ${optionStyle}`}`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {labelsVisible?<span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-200/60 text-xs font-black text-slate-700 dark:bg-slate-700 dark:text-slate-200">{label}</span>:null}
                  {text}
                </div>
                {isSelected && isCorrect && !feedback?.neutral ? (
                  <CheckCircle2 size={19} className="shrink-0 text-emerald-600" />
                ) : null}
                {isSelected && !isCorrect && !feedback?.neutral ? (
                  <X size={19} className="shrink-0 text-rose-600" />
                ) : null}
              </button>
            );
            return hasImages ? (
              <div className={`choice-artwork-tile relative rounded-2xl border pr-1 pl-2 ${optionStyle}`}>
                {button}
                {artwork}
              </div>
            ) : button;
        }}/>

        {error && <p role="alert" className="mt-2 text-rose-700">{error}</p>}
        {/* Feedback Alert */}
        {feedback ? (
          <div
            className={`mt-4 flex items-center gap-2 rounded-2xl p-3.5 text-xs font-bold leading-6 animate-fadeIn ${
              feedback.neutral
                ? 'bg-indigo-50 text-indigo-900 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300'
                : feedback.isCorrect
                  ? 'bg-emerald-50 text-emerald-900 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'bg-rose-50 text-rose-900 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300'
            }`}
          >
            {feedback.neutral ? (
              <HelpCircle size={18} className="shrink-0 text-indigo-600" />
            ) : feedback.isCorrect ? (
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
