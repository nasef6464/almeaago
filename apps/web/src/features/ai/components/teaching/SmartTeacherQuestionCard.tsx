import { QuestionAssetImage } from '../../../learning/components/QuestionAssetImage';
import { ChoiceArtwork } from '../../../learning/components/ChoiceArtwork';
import { QuestionDisplayContent, type DisplayQuestion } from '../../../../shared/components/QuestionDisplayContent';

/** Pure display data, separate from the tutor's legacy storyboard inputs. */
export interface SmartTeacherCardQuestion extends DisplayQuestion {
  title?: string;
  imageUrl?: string;
  imageAssetId?: string;
  imageAlt?: string;
  selectedOptionIndex?: number | null;
  correctOptionIndex?: number;
}

interface SmartTeacherQuestionCardProps {
  questionText: string;
  hideQuestionTextFromDisplay: boolean;
  imageUrl: string;
  imageAssetId: string;
  imageAlt: string;
  options: Array<{ index?: number; label?: string; text: string }>;
  selectedOptionIndex?: number | null;
  correctOptionIndex?: number;
  displayQuestion?: SmartTeacherCardQuestion;
}

export function SmartTeacherQuestionCard({
  questionText, hideQuestionTextFromDisplay, imageUrl, imageAssetId, imageAlt, options,
  selectedOptionIndex, correctOptionIndex, displayQuestion,
}: SmartTeacherQuestionCardProps) {
  // Keep compatibility with old callers but never use their positional
  // mapping in place of the canonical post-result projection when supplied.
  const question: SmartTeacherCardQuestion = displayQuestion ?? {
    id: 'legacy-smart-teacher', text: questionText, imageUrl, imageAssetId, imageAlt,
    optionsEmbeddedInImage: hideQuestionTextFromDisplay,
    options: options.map((opt, idx) => ({index: opt.index ?? idx, text: opt.text})),
    learnerPresentation: {optionLabels: options.map((opt, idx) => opt.label || String(idx + 1))},
    selectedOptionIndex, correctOptionIndex,
  };
  const figure = question.imageUrl || question.imageAssetId;
  if (!question.text.trim() && !question.passage && !figure && !question.options.length) return null;

  return (
    <div data-testid="smart-teacher-question-card" className="dark min-w-0 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-3 text-xs text-slate-100 sm:text-sm">
      <QuestionDisplayContent
        question={question}
        title={question.title}
        stemClassName="min-w-0 break-words font-bold leading-6 text-slate-100 whitespace-pre-wrap"
        gridClassName="gap-2"
        figure={figure ? <div className="min-w-0 rounded-xl border border-slate-700 bg-white p-1.5">
          <QuestionAssetImage assetId={figure} alt={question.imageAlt || 'صورة السؤال'}/>
        </div> : null}
        renderArtwork={(option,label)=><ChoiceArtwork asset={option.assetId} alt={`صورة الخيار ${label}`}/>}
        renderChoice={({index,label,labelsVisible,text,artwork,hasImages})=>{
          const isSelected = question.selectedOptionIndex === index;
          const isCorrect = question.correctOptionIndex === index;
          const tone = isCorrect
            ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
            : isSelected
            ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
            : 'border-slate-700 bg-slate-800/70 text-slate-300';
          return <div data-answer-index={index} className={`min-w-0 rounded-lg border px-2.5 py-2 text-xs font-bold ${tone} ${hasImages?'choice-artwork-tile':''}`}>
            <div className="flex min-w-0 items-start gap-1.5">
              {labelsVisible?<span className="shrink-0 font-black">{label}</span>:null}{text}
            </div>
            {artwork}
            {isSelected?<span className="mt-1 block text-[11px]">اختيارك</span>:null}
            {isCorrect?<span className="mt-1 block text-[11px]">الإجابة الصحيحة</span>:null}
          </div>;
        }}
      />
    </div>
  );
}
