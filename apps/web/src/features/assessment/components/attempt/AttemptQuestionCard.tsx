import { BookOpen } from 'lucide-react';
import { PracticeAnswerFeedback } from './PracticeAnswerFeedback';
import './attemptChoice.css';
import { AutomaticChoiceGrid } from '../../../../shared/components/AutomaticChoiceGrid';
import { QuestionStemLayout } from '../../../../shared/components/QuestionStemLayout';
import { ChoiceArtwork } from '../../../learning/components/ChoiceArtwork';
import { BankBadges } from '../../../questionbank/components/BankFilters';
import { QuestionAssetImage } from '../../../learning/components/QuestionAssetImage';
import { QuestionRichContent } from '../../../../shared/components/QuestionRichContent';
import type { Attempt } from '../../api/attempt-client';
import {
  isLongMathChoice,
  assessmentOptionLabel,
  showOptionLabels,
  showOptionText,
  pathPresentation,
  stripDuplicateOptionLabel,
} from '../../questionPresentation';

interface AttemptQuestionCardProps {
  attempt: Attempt;
  question: Attempt['questions'][number];
  saved: Attempt['answers'][number] | undefined;
  isNightMode: boolean;
  hasImage: boolean;
  resolvedImageUrl: string | null;
  imageEmbeddedOptions: boolean;
  draftChoice: { attemptId: string; questionId: string; option: number } | null;
  savingAnswer: boolean;
  busy: boolean;
  onChoose: (optionIndex: number) => void;
  onZoomImage: (url: string) => void;
}

export function AttemptQuestionCard({
  attempt,
  question,
  saved,
  isNightMode,
  hasImage,
  resolvedImageUrl,
  imageEmbeddedOptions,
  draftChoice,
  savingAnswer,
  busy,
  onChoose,
  onZoomImage,
}: AttemptQuestionCardProps) {
  const feedbackEnabled = attempt.practiceFeedbackMode === 'after_answer';
  const answerLocked = feedbackEnabled && saved?.answerLocked === true;
  const pendingFirstChoice = feedbackEnabled && draftChoice?.attemptId === attempt.id && draftChoice.questionId === question.id ? draftChoice.option : null;
  const presentation = pathPresentation(question.learnerPresentation, question.pathCode);
  const showsText = !imageEmbeddedOptions && showOptionText(presentation, false);
  const hasChoiceImages = !imageEmbeddedOptions && question.options.some(option => Boolean(option.imageUrl || option.assetId));
  const dualArtwork = hasImage && hasChoiceImages;
  const hasLongMath = showsText && presentation?.mathDirection !== 'rtl' &&
    question.options.some(option => isLongMathChoice(option.text));
  return (
    <section
      data-learner-figure-fit={hasChoiceImages || undefined}
      className={`rounded-3xl border p-3.5 sm:p-5 shadow-xs transition-colors ${
        isNightMode ? 'border-slate-800 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <div className={`${dualArtwork ? 'mb-2' : 'mb-4'} flex items-center justify-between gap-2 text-xs font-bold text-slate-500`}>
        <span
          className={`rounded-full px-2.5 py-0.5 font-bold ${
            saved?.selectedOptionIndex != null
              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          {saved?.selectedOptionIndex != null ? 'تمت الإجابة' : 'لم تُجب بعد'}
        </span>
      </div>

      {question.banks?.length ? (
        <div role="group" aria-label="بنوك هذا السؤال" className="mb-4">
          <BankBadges banks={question.banks} />
        </div>
      ) : null}

      {!imageEmbeddedOptions && question.passage ? (
        <div
          className={`mb-4 rounded-2xl border p-4 text-xs leading-relaxed ${
            isNightMode
              ? 'border-slate-700 bg-slate-800 text-slate-200'
              : 'border-amber-200 bg-amber-50/70 text-amber-950'
          }`}
        >
          <div className="mb-2 flex items-center gap-1.5 font-black text-amber-600">
            <BookOpen size={15} />
            <span>قطعة استيعاب المقروء:</span>
          </div>
          <QuestionRichContent
            as="div"
            className="whitespace-pre-line text-sm font-medium leading-relaxed"
            value={question.passage}
            mathDirection={presentation?.mathDirection}
          />
        </div>
      ) : null}

      <QuestionStemLayout
        text={!imageEmbeddedOptions && question.text ? (
          <h2 className="text-base sm:text-lg font-black leading-relaxed">
            <QuestionRichContent value={question.text} mathDirection={presentation?.mathDirection} presentation={presentation} />
          </h2>
        ) : !hasImage ? (
          <h2 className="text-base font-black">
            <QuestionRichContent
              value={question.text || 'سؤال بصري'}
              mathDirection={presentation?.mathDirection}
            />
          </h2>
        ) : null}
        figure={hasImage ? (
        // Replacing src on the same img can leave the previous bitmap on screen until the new request finishes.
        <div
          key={JSON.stringify([question.id, question.version, resolvedImageUrl, question.imageAssetId])}
          className={`overflow-hidden rounded-2xl border p-2 text-center ${
            isNightMode ? 'border-slate-800 bg-black' : 'border-slate-100 bg-slate-50'
          }`}
        >
          {resolvedImageUrl ? (
            <button
              type="button"
              onClick={() => onZoomImage(resolvedImageUrl)}
              className="group relative block w-full cursor-zoom-in"
              title="اضغط لتكبير الصورة وفحص الرسم البياني أو الهندسي"
            >
              <img
                loading="lazy"
                decoding="async"
                src={resolvedImageUrl}
                alt={question.imageAlt || 'صورة السؤال'}
                className="mx-auto max-h-[min(320px,36dvh)] w-full object-contain rounded-xl transition-transform duration-200 group-hover:scale-[1.01]"
              />
            </button>
          ) : question.imageAssetId ? (
            <QuestionAssetImage
              assetId={question.imageAssetId}
              alt={question.imageAlt || 'صورة السؤال'}
              onZoom={onZoomImage}
            />
          ) : null}
          {!hasChoiceImages ? <div className="mt-2 flex items-center justify-center">
            <span className="text-[11px] font-bold text-slate-400">اضغط على الصورة للتكبير الكامل 🔍</span>
          </div> : null}
        </div>
        ) : null}
      />

      <AutomaticChoiceGrid stemText={!imageEmbeddedOptions ? question.text : null} presentation={presentation}
        className={`attempt-choice-fit ${dualArtwork ? 'mt-3 gap-1.5 sm:gap-3' : 'mt-6 gap-3'} ${hasChoiceImages ? 'attempt-choice-with-art' : ''}`}
        changeKey={JSON.stringify([question.id, question.version, showsText, question.options])}
        count={question.options.length}
        hasImages={hasChoiceImages}
        separatesStemArtwork={dualArtwork}
        hasLongMath={hasLongMath}
      >
        {question.options.map((option, displayIndex) => {
          const label = assessmentOptionLabel(attempt.title, question, option, displayIndex);
          const isSelected =
            (draftChoice?.attemptId === attempt.id && draftChoice.questionId === question.id
              ? draftChoice.option
              : saved?.selectedOptionIndex) === option.index;
          const isUnsaved =
            isSelected &&
            draftChoice?.attemptId === attempt.id &&
            draftChoice.questionId === question.id &&
            !savingAnswer;

          const colors = isSelected
            ? isUnsaved
              ? 'border-amber-500 bg-amber-50 text-amber-950 ring-2 ring-amber-200'
              : isNightMode
                ? 'border-indigo-400 bg-indigo-500/25 text-white ring-2 ring-indigo-400/40'
                : 'border-amber-500 bg-indigo-50/90 text-indigo-900 ring-2 ring-indigo-200 shadow-xs'
            : isNightMode
              ? 'border-slate-700 bg-slate-800 text-slate-100 hover:border-indigo-400 hover:bg-slate-700/60'
              : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-slate-50';

          return (
            <div
              key={option.index}
              className={`attempt-choice-tile relative min-w-0 rounded-2xl border-2 transition-colors ${colors} ${hasChoiceImages ? (dualArtwork ? 'choice-artwork-tile p-1 sm:p-2' : 'choice-artwork-tile p-2') : 'flex'}`}
            >
              <button
                type="button"
                aria-pressed={isSelected}
                aria-label={
                  !imageEmbeddedOptions && (option.assetId || option.imageUrl)
                    ? `${label} ${option.text || ''} صورة الاختيار ${label}`
                    : undefined
                }
                disabled={savingAnswer || busy || answerLocked || (pendingFirstChoice != null && pendingFirstChoice !== option.index)}
                onClick={() => onChoose(option.index)}
                className={`${imageEmbeddedOptions ? 'min-h-[58px] sm:min-h-[64px]' : dualArtwork ? 'min-h-12' : 'min-h-[72px]'} ${hasChoiceImages ? 'choice-stretched-select p-1.5' : 'px-4 py-3'} flex min-w-0 flex-1 flex-col justify-center rounded-2xl text-right`}
              >
                <div className="attempt-choice-row flex h-full items-center justify-between gap-2.5">
                  <span className="attempt-choice-body min-w-0 flex-1 text-sm font-black leading-6">
                    {showOptionLabels(presentation, imageEmbeddedOptions) ? (
                      <span
                        className={`ml-2 inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-black ${
                          isSelected
                            ? 'bg-indigo-600 text-white'
                            : isNightMode
                            ? 'bg-slate-700 text-slate-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {label}
                      </span>
                    ) : null}
                    {showsText ? (
                      <QuestionRichContent className="choice-fit-text attempt-choice-text" value={stripDuplicateOptionLabel(option.text, label, Boolean(option.imageUrl || option.assetId), showOptionLabels(presentation, imageEmbeddedOptions))} mathDirection={presentation?.mathDirection} />
                    ) : null}
                  </span>

                  <span
                    className={`attempt-choice-indicator flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : isNightMode
                        ? 'border-slate-500'
                        : 'border-slate-300'
                    }`}
                  >
                    {isSelected ? <span className="h-2 w-2 rounded-full bg-white" /> : null}
                  </span>
                </div>
              </button>

              {hasChoiceImages ? <ChoiceArtwork asset={option.imageUrl || option.assetId} alt={`صورة الاختيار ${label}`} onZoom={onZoomImage} /> : null}
            </div>
          );
        })}
      </AutomaticChoiceGrid>
      {feedbackEnabled ? (
        <PracticeAnswerFeedback
          key={question.id}
          question={question}
          saved={saved}
          assessmentTitle={attempt.title}
          imageEmbeddedOptions={imageEmbeddedOptions}
          isNightMode={isNightMode}
        />
      ) : null}
    </section>
  );
}
