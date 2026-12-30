import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ClassroomQuestionDisplay } from './ClassroomQuestionDisplay';
import { QuestionImageZoomModal } from '../../assessment/components/QuestionImageZoomModal';
import type { ClassroomLiveQuestion } from '../api/classroom-types';

export function ClassroomQuestionContent({ question: q, action, disabled, answer }: {
  question: ClassroomLiveQuestion;
  action: string;
  disabled: boolean;
  answer: (index: number) => void;
}) {
  const [zoom, setZoom] = useState<string | null>(null);
  return (
    <>
      <ClassroomQuestionDisplay question={q} onZoom={setZoom} stemClassName="mt-3 text-lg font-black leading-8 text-slate-900 dark:text-white sm:text-xl" gridClassName="mt-6 gap-3" choiceTextClassName="text-sm" renderChoice={({index,label,labelsVisible,text,artwork,hasImages})=>{
          const isSelected = q.selectedOptionIndex === index;
          const isCorrect = q.revealed && q.correctOptionIndex === index;
          const isWrong = q.revealed && isSelected && !isCorrect;
          const tone = isCorrect
            ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
            : isWrong ? 'border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
            : isSelected ? 'border-indigo-600 bg-indigo-50 text-indigo-900 shadow-sm dark:bg-indigo-950/50 dark:text-indigo-200'
            : 'border-slate-100 bg-white hover:border-indigo-200 dark:border-slate-800 dark:bg-slate-900 text-slate-800 dark:text-slate-200';
          const button = (
            <button type="button" aria-pressed={isSelected}
              aria-label={!labelsVisible && !text ? `الخيار ${label}` : undefined}
              data-testid={`classroom-answer-${q.ordinal}-${index}`}
              disabled={q.revealed || disabled || action !== ''} onClick={() => answer(index)}
              className={`flex min-h-12 min-w-0 items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-right font-black transition disabled:cursor-default ${hasImages ? 'choice-stretched-select' : `border-2 ${tone}`}`}>
              <div className="flex min-w-0 items-center gap-2">
                {labelsVisible ? <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black ${isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>{label}</span> : null}
                {text}
              </div>
              {action === `${q.ordinal}:${index}` ? <Loader2 className="shrink-0 animate-spin text-indigo-600" size={18} /> : null}
            </button>
          );
          return hasImages ? <div className={`choice-artwork-tile relative rounded-2xl border-2 pr-1 pl-2 ${tone}`}>
            {button}{artwork}
          </div> : button;
        }}/>
      <QuestionImageZoomModal imageUrl={zoom} onClose={() => setZoom(null)} />
    </>
  );
}
