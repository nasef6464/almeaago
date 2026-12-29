import { QuestionRichContent } from '../../../../shared/components/QuestionRichContent';
import type { ClassroomPresentation, ClassroomQuestionAggregate } from '../../api/classroom-types';

interface ClassroomLiveQuestionSectionProps {
  activeQuestion: ClassroomPresentation['questions'][number];
  activeAggregate: ClassroomQuestionAggregate | undefined;
  joinedCount: number;
}

export function ClassroomLiveQuestionSection({
  activeQuestion,
  activeAggregate,
  joinedCount,
}: ClassroomLiveQuestionSectionProps) {
  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-black text-indigo-600">
            السؤال المباشر #{activeQuestion.ordinal + 1}
          </div>
          <h2 className="mt-2 text-xl font-black">
            <QuestionRichContent as="div" value={activeQuestion.text || 'سؤال بصري'} mathDirection={activeQuestion.learnerPresentation?.mathDirection} />
          </h2>
        </div>
        <div className="rounded-2xl bg-slate-50 px-4 py-3 text-center">
          <div className="text-2xl font-black">
            {activeAggregate?.responseCount || 0}
          </div>
          <div className="text-xs font-bold text-gray-500">
            إجابة · {joinedCount} منضم
          </div>
        </div>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {activeQuestion.options.map((o) => (
          <div
            key={o.index}
            className={
              'rounded-2xl border p-3 font-bold ' +
              (activeQuestion.revealed && activeQuestion.correctOptionIndex === o.index
                ? 'border-emerald-500 bg-emerald-50'
                : 'bg-white')
            }
          >
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0"><QuestionRichContent value={o.text || 'الخيار ' + (o.index + 1)} mathDirection={activeQuestion.learnerPresentation?.mathDirection} /></span>
              <span className="rounded-full bg-gray-100 px-2 py-1 text-xs">
                {activeAggregate?.distribution[String(o.index)] || 0}
              </span>
            </div>
          </div>
        ))}
      </div>
      {activeQuestion.revealed && activeQuestion.explanation ? (
        <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-sm font-bold leading-7 text-emerald-800">
          <QuestionRichContent as="div" value={activeQuestion.explanation} mathDirection={activeQuestion.learnerPresentation?.mathDirection} />
        </div>
      ) : null}
    </section>
  );
}
