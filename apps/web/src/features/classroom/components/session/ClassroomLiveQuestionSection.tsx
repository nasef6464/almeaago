import { pathPresentation } from '../../../../shared/questionPresentation';
import { QuestionRichContent } from '../../../../shared/components/QuestionRichContent';
import { ClassroomQuestionDisplay } from '../ClassroomQuestionDisplay';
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
  const presentation=pathPresentation(activeQuestion.learnerPresentation,activeQuestion.pathCode);
  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-black text-indigo-600">
            السؤال المباشر #{activeQuestion.ordinal + 1}
          </div>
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
      <ClassroomQuestionDisplay question={activeQuestion} className="mt-4" stemClassName="text-xl font-black" gridClassName="gap-2" renderChoice={({index,label,labelsVisible,text,artwork,hasImages})=><div className={`min-w-0 rounded-2xl border p-3 font-bold ${hasImages?'choice-artwork-tile':''} ${activeQuestion.revealed&&activeQuestion.correctOptionIndex===index?'border-emerald-500 bg-emerald-50':'bg-white'}`}>
        <div className="flex min-w-0 items-center justify-between gap-3"><div className="min-w-0">{labelsVisible?<span className="me-2">{label}</span>:null}{text}</div><span className="shrink-0 rounded-full bg-gray-100 px-2 py-1 text-xs">{activeAggregate?.distribution[String(index)]||0}</span></div>{artwork}</div>}/>
      {activeQuestion.revealed && activeQuestion.explanation ? (
        <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-sm font-bold leading-7 text-emerald-800">
          <QuestionRichContent as="div" value={activeQuestion.explanation} presentation={presentation} />
        </div>
      ) : null}
    </section>
  );
}
