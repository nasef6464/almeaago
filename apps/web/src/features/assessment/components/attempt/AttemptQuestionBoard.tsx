import { LayoutGrid } from 'lucide-react';
import type { Attempt } from '../../api/attempt-client';

interface AttemptQuestionBoardProps {
  attempt: Attempt;
  index: number;
  answers: Map<string, Attempt['answers'][number]>;
  isNightMode: boolean;
  savingAnswer: boolean;
  busy: boolean;
  hasPendingDraft: boolean;
  requireAnswerBeforeNext: boolean;
  onSelectQuestion: (idx: number) => void;
}

export function AttemptQuestionBoard({
  attempt,
  index,
  answers,
  isNightMode,
  savingAnswer,
  busy,
  hasPendingDraft,
  requireAnswerBeforeNext,
  onSelectQuestion,
}: AttemptQuestionBoardProps) {
  return (
    <nav
      aria-labelledby="attempt-question-board-title"
      className={`min-w-0 rounded-2xl border p-4 shadow-sm lg:col-start-2 lg:row-start-1 lg:row-span-2 ${
        isNightMode ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="attempt-question-board-title" className="flex items-center gap-2 text-sm font-black">
          <LayoutGrid size={17} aria-hidden="true" />
          لوحة الأسئلة
        </h2>
        <span className="text-xs font-bold">{attempt.questions.length} سؤال</span>
      </div>
      <ul className="mb-3 flex flex-wrap gap-x-3 gap-y-1 text-xs font-bold">
        <li className={isNightMode ? 'text-emerald-300' : 'text-emerald-700'}>تمت الإجابة</li>
        <li className={isNightMode ? 'text-amber-300' : 'text-amber-800'}>للمراجعة</li>
        <li className={isNightMode ? 'text-slate-300' : 'text-slate-600'}>لم يجب</li>
      </ul>
      <div className="grid max-h-64 grid-cols-5 gap-2 overflow-y-auto p-1 sm:max-lg:grid-cols-8">
        {attempt.questions.map((q, idx) => {
          const isCurrent = index === idx;
          const savedAnswer = answers.get(q.id);
          const isAnswered = savedAnswer?.selectedOptionIndex != null || Boolean(savedAnswer?.textAnswer?.trim());
          const isReview = savedAnswer?.markedForReview;

          return (
            <button
              key={q.id}
              type="button"
              disabled={
                savingAnswer ||
                busy ||
                hasPendingDraft ||
                (requireAnswerBeforeNext &&
                  idx > index &&
                  attempt.questions.slice(index, idx).some((item) => {
                    const answer = answers.get(item.id);
                    return answer?.selectedOptionIndex == null && !answer?.textAnswer?.trim();
                  }))
              }
              onClick={() => onSelectQuestion(idx)}
              aria-current={isCurrent ? 'step' : undefined}
              className={`flex h-10 w-full min-w-0 items-center justify-center rounded-xl text-xs font-black transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 ${
                isCurrent
                  ? 'bg-indigo-600 text-white shadow-xs ring-2 ring-indigo-400'
                  : isReview
                  ? 'border border-amber-300 bg-amber-100 text-amber-800 shadow-2xs'
                  : isAnswered
                  ? 'border border-emerald-300 bg-emerald-100 text-emerald-700 shadow-2xs'
                  : isNightMode
                  ? 'border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
              title={`السؤال ${idx + 1} · ${isCurrent ? 'الحالي' : isReview ? 'للمراجعة' : isAnswered ? 'تمت الإجابة' : 'لم يجب'}`}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
