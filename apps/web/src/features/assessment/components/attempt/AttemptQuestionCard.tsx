import { BookOpen } from 'lucide-react';
import './attemptChoice.css';
import { BankBadges } from '../../../questionbank/components/BankFilters';
import { QuestionAssetImage } from '../../../learning/components/QuestionAssetImage';
import { QuestionRichContent } from '../../../../shared/components/QuestionRichContent';
import type { Attempt } from '../../api/attempt-client';
import {
  getQuizOptionSize,
  isLongMathChoice,
  optionLabel,
  resolveOptionLabelIndex,
  showOptionLabels,
  showOptionText,
} from '../../questionPresentation';

interface AttemptQuestionCardProps {
  attempt: Attempt;
  question: Attempt['questions'][number];
  saved: Attempt['answers'][number] | undefined;
  index: number;
  isNightMode: boolean;
  hasImage: boolean;
  resolvedImageUrl: string | null;
  imageEmbeddedOptions: boolean;
  isTahsili: boolean;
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
  index,
  isNightMode,
  hasImage,
  resolvedImageUrl,
  imageEmbeddedOptions,
  isTahsili,
  draftChoice,
  savingAnswer,
  busy,
  onChoose,
  onZoomImage,
}: AttemptQuestionCardProps) {
  const showsText = !imageEmbeddedOptions && showOptionText(question.learnerPresentation, false);
  const optionSize = imageEmbeddedOptions ? undefined : getQuizOptionSize(question.options, showsText);
  return (
    <section
      className={`attempt-choice-container rounded-3xl border p-3.5 sm:p-5 shadow-xs transition-colors ${
        isNightMode ? 'border-slate-800 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <div className="mb-4 flex items-center justify-between gap-2 text-xs font-bold text-slate-500">
        <div>
          <span>{`السؤال ${index + 1} من ${attempt.questions.length}`}</span>
          {question.learnerPresentation?.showQuestionNumber !== false && question.learnerPresentation?.questionNumber ? (
            <span className="mt-1 block text-[11px]">رقم السؤال في المصدر: {question.learnerPresentation.questionNumber}</span>
          ) : null}
        </div>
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
            mathDirection={question.learnerPresentation?.mathDirection}
          />
        </div>
      ) : null}

      {!imageEmbeddedOptions && question.text ? (
        <h2 className="text-base sm:text-lg font-black leading-relaxed">
          <QuestionRichContent value={question.text} mathDirection={question.learnerPresentation?.mathDirection} />
        </h2>
      ) : !hasImage ? (
        <h2 className="text-base font-black">
          <QuestionRichContent
            value={question.text || 'سؤال بصري'}
            mathDirection={question.learnerPresentation?.mathDirection}
          />
        </h2>
      ) : null}

      {hasImage ? (
        // Replacing src on the same img can leave the previous bitmap on screen until the new request finishes.
        <div
          key={JSON.stringify([question.id, question.version, resolvedImageUrl, question.imageAssetId])}
          className={`my-2.5 overflow-hidden rounded-2xl border p-2 text-center ${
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
          <div className="mt-2 flex items-center justify-center">
            <span className="text-[11px] font-bold text-slate-400">اضغط على الصورة للتكبير الكامل 🔍</span>
          </div>
        </div>
      ) : null}

      <div
        className={`mt-6 grid gap-3 ${imageEmbeddedOptions ? 'grid-cols-4' : 'attempt-choice-grid'}`}
        data-size={optionSize}
        data-layout={attempt.optionLayout}
        data-count={question.options.length}
      >
        {question.options.map((option, displayIndex) => {
          const label = optionLabel(
            resolveOptionLabelIndex(question.learnerPresentation, option.index, displayIndex, imageEmbeddedOptions || isTahsili),
            question.learnerPresentation,
            imageEmbeddedOptions ? option.text : undefined,
            isTahsili,
          );
          const hasLongLtrMath = showsText && question.learnerPresentation?.mathDirection !== 'rtl' && isLongMathChoice(option.text);
          const isSelected =
            (draftChoice?.attemptId === attempt.id && draftChoice.questionId === question.id
              ? draftChoice.option
              : saved?.selectedOptionIndex) === option.index;
          const isUnsaved =
            isSelected &&
            draftChoice?.attemptId === attempt.id &&
            draftChoice.questionId === question.id &&
            !savingAnswer;

          return (
            <div key={option.index} className="min-w-0">
              <button
                type="button"
                aria-pressed={isSelected}
                aria-label={
                  !imageEmbeddedOptions && option.assetId
                    ? `${label} ${option.text || ''} صورة الاختيار ${label}`
                    : undefined
                }
                disabled={savingAnswer || busy}
                onClick={() => onChoose(option.index)}
                className={`${imageEmbeddedOptions ? 'min-h-[58px] sm:min-h-[64px]' : 'min-h-[76px]'} ${hasLongLtrMath ? 'attempt-long-math-choice' : ''} w-full rounded-2xl border-2 px-4 py-3 text-right transition-all flex flex-col justify-center ${
                  isSelected
                    ? isUnsaved
                      ? 'border-amber-500 bg-amber-50 text-amber-950 ring-2 ring-amber-200'
                      : isNightMode
                      ? 'border-indigo-400 bg-indigo-500/25 text-white ring-2 ring-indigo-400/40'
                      : 'border-indigo-600 border-amber-500 bg-indigo-50/90 text-indigo-900 ring-2 ring-indigo-200 shadow-xs'
                    : isNightMode
                    ? 'border-slate-700 bg-slate-800 text-slate-100 hover:border-indigo-400 hover:bg-slate-700/60'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-slate-50'
                }`}
              >
                <div className="attempt-choice-row flex h-full items-center justify-between gap-2.5">
                  <span className="attempt-choice-body min-w-0 flex-1 text-sm font-black leading-6">
                    {showOptionLabels(question.learnerPresentation, imageEmbeddedOptions) ? (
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
                      <QuestionRichContent className="attempt-choice-text" value={option.text} mathDirection={question.learnerPresentation?.mathDirection} />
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

              {!imageEmbeddedOptions && option.assetId ? (
                <div className="mt-2 rounded-xl border bg-slate-50 p-3">
                  <QuestionAssetImage
                    assetId={option.assetId}
                    alt={`صورة الاختيار ${label}`}
                    onZoom={onZoomImage}
                  />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
