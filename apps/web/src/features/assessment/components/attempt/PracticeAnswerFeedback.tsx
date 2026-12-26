import { useState } from 'react';
import { QuestionRichContent } from '../../../../shared/components/QuestionRichContent';
import type { AttemptQuestion, SavedAnswer } from '../../api/attempt-client';
import { optionLabel, resolveOptionLabelIndex, showOptionText } from '../../questionPresentation';
import { AssessmentReviewVideo } from '../AssessmentReviewVideo';

interface Props {
  question: AttemptQuestion;
  saved?: SavedAnswer;
  isTahsili: boolean;
  imageEmbeddedOptions: boolean;
  isNightMode: boolean;
}

export function PracticeAnswerFeedback({ question, saved, isTahsili, imageEmbeddedOptions, isNightMode }: Props) {
  const [videoOpen, setVideoOpen] = useState(false);
  const feedback = saved?.answerLocked && saved.selectedOptionIndex != null ? saved.feedback : undefined;
  const correctDisplayIndex = feedback?.correctOptionIndex == null ? -1 : question.options.findIndex(option => option.index === feedback.correctOptionIndex);
  const correctOption = question.options[correctDisplayIndex];
  const label = correctOption ? optionLabel(
    resolveOptionLabelIndex(question.learnerPresentation, correctOption.index, correctDisplayIndex, imageEmbeddedOptions || isTahsili),
    question.learnerPresentation,
    imageEmbeddedOptions ? correctOption.text : undefined,
    isTahsili,
  ) : '';
  return (
    <section aria-label="التغذية الراجعة" className={`mt-4 space-y-2 rounded-2xl border p-4 text-sm leading-7 ${isNightMode ? 'border-slate-700 bg-slate-800 text-slate-100' : 'border-slate-200 bg-slate-50 text-slate-900'}`}>
      <div role="status" aria-live="polite">
        <p className="font-bold">{saved?.answerLocked ? 'تم حفظ الإجابة الأولى؛ لا يمكن تغييرها.' : 'تُحتسب إجابتك الأولى؛ تأكد من اختيارك قبل الإجابة.'}</p>
        {feedback?.isCorrect !== undefined ? <p className="font-black">{feedback.isCorrect ? 'إجابتك صحيحة' : 'إجابتك غير صحيحة'}</p> : null}
      </div>
      {correctOption ? <p><strong>الإجابة الصحيحة: </strong>{label}{!imageEmbeddedOptions && showOptionText(question.learnerPresentation, false) && correctOption.text ? <><span> – </span><QuestionRichContent value={correctOption.text} mathDirection={question.learnerPresentation?.mathDirection} /></> : null}</p> : null}
      {feedback?.explanation ? <p><strong>الشرح: </strong><QuestionRichContent value={feedback.explanation} mathDirection={question.learnerPresentation?.mathDirection} /></p> : null}
      {feedback?.videoUrl ? (
        <>
          <button type="button" className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white" onClick={() => setVideoOpen(true)}>تشغيل شرح الفيديو</button>
          {videoOpen ? <AssessmentReviewVideo url={feedback.videoUrl} title="شرح السؤال" onClose={() => setVideoOpen(false)} /> : null}
        </>
      ) : null}
    </section>
  );
}
