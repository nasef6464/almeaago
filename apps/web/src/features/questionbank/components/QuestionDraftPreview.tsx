import { hasTrueFalseExtraOptions } from '../utils/questionCreateBuilder';
import { ChoiceArtwork } from '../../learning/components/ChoiceArtwork';
import { AutomaticChoiceGrid } from '../../../shared/components/AutomaticChoiceGrid';
import { QuestionStemLayout } from '../../../shared/components/QuestionStemLayout';
import { useState } from 'react';
import { Eye, ShieldCheck } from 'lucide-react';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import {
  optionLabel,
  showOptionLabels,
  showOptionText,
  type LearnerQuestionPresentation,
} from '../../../shared/questionPresentation';
import type { QuestionCreateState } from '../questionCreate';
import { questionTypeLabel } from '../questionLabels';

type PreviewMode = 'student' | 'reviewer';

interface QuestionDraftPreviewProps {
  create: QuestionCreateState;
  imagePreviewUrl: string;
}

export function QuestionDraftPreview({ create, imagePreviewUrl }: QuestionDraftPreviewProps) {
  const [mode, setMode] = useState<PreviewMode>('student');
  const showAnswers = mode === 'reviewer';
  const presentation: LearnerQuestionPresentation = {
    questionNumber: create.questionNumber,
    showQuestionNumber: create.showQuestionNumber,
    showOptionLabels: create.showOptionLabels,
    showOptionText: create.showOptionText,
    optionLabelStyle: create.optionLabelStyle,
    optionLabels: create.optionLabels,
    mathDirection: create.mathDirection,
    numericStyle: create.numericStyle ?? 'context',
  };
  const displayLabels = showOptionLabels(presentation, create.optionsEmbeddedInImage);
  const displayText = showOptionText(presentation, create.optionsEmbeddedInImage);
  const hasQuestion = create.text.trim().length > 0 || Boolean(imagePreviewUrl);
  const previewOptions = create.type === 'true_false' ? create.options.slice(0, 2) : create.options;
  const hasOptionArtwork = !create.optionsEmbeddedInImage && previewOptions.some((_, index) => Boolean(create.optionAssetIds[index]));
  const hasOptions = previewOptions.some((option, index) => option.trim().length > 0 || Boolean(create.optionAssetIds[index])) ||
    (create.type === 'true_false' && !displayText && displayLabels && previewOptions.length === 2);

  return (
    <aside
      aria-label="معاينة مباشرة للسؤال"
      data-testid="question-draft-preview"
      data-preview-mode={mode}
      className="rounded-3xl border border-sky-200 bg-sky-50/50 p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900 xl:sticky xl:top-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-black text-sky-800">LIVE PREVIEW · DRAFT</p>
          <h3 className="text-lg font-black text-slate-900 dark:text-slate-100">معاينة السؤال</h3>
        </div>
        <Eye size={20} className="shrink-0 text-sky-700" aria-hidden="true" />
      </div>

      <div role="group" aria-label="وضع المعاينة" className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-sky-200 bg-white p-1">
        <button
          type="button"
          aria-pressed={mode === 'student'}
          onClick={() => setMode('student')}
          className={`rounded-lg px-2 py-2 text-xs font-black transition-colors ${mode === 'student' ? 'bg-sky-700 text-white' : 'text-slate-600 hover:bg-sky-50'}`}
        >
          طالب — بلا إجابات
        </button>
        <button
          type="button"
          aria-pressed={mode === 'reviewer'}
          onClick={() => setMode('reviewer')}
          className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-black transition-colors ${mode === 'reviewer' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-sky-50'}`}
        >
          <ShieldCheck size={14} aria-hidden="true" />
          <span>مراجع — مع المفتاح</span>
        </button>
      </div>

      <p className="mt-2 text-[11px] font-bold leading-5 text-slate-500">
        {showAnswers ? 'وضع المراجع: تُبرز الإجابة الصحيحة مع الشرح والاستراتيجية.' : 'وضع الطالب: يُعرض السؤال والخيارات فقط دون كشف الإجابة أو الشرح.'}
      </p>

      <article className="mt-4 space-y-4" dir="auto">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-black text-sky-800">
          <span className="rounded-full bg-white px-2 py-1">{questionTypeLabel[create.type] ?? create.type}</span>
          {create.showQuestionNumber ? (
            <span className="rounded-full bg-white px-2 py-1">
              {create.questionNumber.trim() ? `سؤال ${create.questionNumber}` : 'سؤال'}
            </span>
          ) : null}
        </div>

        {create.showPassage && create.passage.trim() ? (
          <div className="rounded-2xl border border-sky-100 bg-white p-3 text-sm leading-8 dark:border-slate-700 dark:bg-slate-800">
            <QuestionRichContent value={create.passage} presentation={presentation} mathDirection={create.mathDirection} as="div" />
          </div>
        ) : null}

        <QuestionStemLayout
          text={create.text.trim() ? (
            <QuestionRichContent
              value={create.text}
              presentation={presentation} mathDirection={create.mathDirection}
              className="block text-base font-bold leading-8 text-slate-900 dark:text-slate-100"
              as="div"
            />
          ) : !hasQuestion ? (
            <p className="rounded-2xl border border-dashed border-sky-200 bg-white p-3 text-xs font-bold text-slate-500 dark:bg-slate-900 dark:text-slate-300">
              اكتب نص السؤال أو أضف صورة لعرض المعاينة.
            </p>
          ) : null}
          figure={imagePreviewUrl ? (
            <img
              src={imagePreviewUrl}
              alt={create.imageAlt.trim() || 'معاينة صورة السؤال'}
              className="rounded-2xl border border-sky-100 bg-white object-contain dark:border-slate-700"
            />
          ) : null}
        />

        {hasTrueFalseExtraOptions(create) && (
          <p role="status" className="rounded-xl bg-amber-50 p-2 text-xs font-bold text-amber-800">المعاينة تعرض موضعي الخيارين لنوع الصح والخطأ؛ احذف الخيارات الزائدة قبل الحفظ.</p>
        )}
        {hasOptions ? (
          <AutomaticChoiceGrid as="ul" ariaLabel="خيارات السؤال" count={previewOptions.length}
            stemText={create.optionsEmbeddedInImage ? null : create.text}
            presentation={presentation} hasImages={hasOptionArtwork}
            className="list-none p-0 gap-2"
            changeKey={JSON.stringify([previewOptions, create.optionAssetIds, presentation, create.optionsEmbeddedInImage])}>
            {previewOptions.map((option, index) => {
              const correct = showAnswers && index === create.correctOptionIndex;
              return (
                <li
                  key={index}
                  data-correct-option={correct ? 'true' : undefined}
                  aria-label={correct ? `${optionLabel(index, presentation)} — الإجابة الصحيحة` : undefined}
                  className={`min-w-0 rounded-xl border px-3 py-2 text-sm leading-7 ${hasOptionArtwork ? 'choice-artwork-tile' : ''} ${
                    correct ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950' : 'border-sky-100 bg-white dark:border-slate-700 dark:bg-slate-800'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2">
                  {displayLabels ? (
                    <span className={`mt-1 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1 text-xs font-black ${
                      correct ? 'bg-emerald-600 text-white' : 'bg-sky-100 text-sky-800'
                    }`}>
                      {optionLabel(index, presentation)}
                    </span>
                  ) : null}
                  {displayText ? (
                    option.trim() ? (
                      <QuestionRichContent value={option} presentation={presentation} mathDirection={create.mathDirection} className="choice-fit-text min-w-0 flex-1" />
                    ) : (
                      !create.optionAssetIds[index] ? <span className="text-slate-400">خيار فارغ</span> : null
                    )
                  ) : null}
                  </div>
                  {hasOptionArtwork ? <ChoiceArtwork asset={create.optionAssetIds[index] || undefined} alt={`صورة الخيار ${index + 1}`} /> : null}
                </li>
              );
            })}
          </AutomaticChoiceGrid>
        ) : !create.optionsEmbeddedInImage ? (
          <p className="rounded-2xl border border-dashed border-sky-200 bg-white p-3 text-xs font-bold text-slate-500">
            أضف خيارات لعرضها في المعاينة.
          </p>
        ) : null}

        {create.optionsEmbeddedInImage ? (
          <p className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-sky-800">الخيارات مدمجة داخل صورة السؤال.</p>
        ) : null}
        {!displayLabels && !displayText ? (
          <p className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-slate-500">الخيارات مخفية حسب إعدادات العرض الحالية.</p>
        ) : null}

        {showAnswers ? (
          <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3">
            <p className="text-xs font-black text-emerald-900">
              الإجابة الصحيحة: {hasOptions && create.correctOptionIndex >= 0 && create.correctOptionIndex < previewOptions.length
                ? optionLabel(create.correctOptionIndex, presentation)
                : 'لم يُحدد خيار بعد'}
            </p>
            {create.hint.trim() ? (
              <div>
                <h4 className="text-xs font-black text-slate-700">تلميح</h4>
                <QuestionRichContent value={create.hint} presentation={presentation} mathDirection={create.mathDirection} className="block text-sm leading-7" />
              </div>
            ) : null}
            {create.explanation.trim() ? (
              <div>
                <h4 className="text-xs font-black text-slate-700">الشرح</h4>
                <QuestionRichContent value={create.explanation} presentation={presentation} mathDirection={create.mathDirection} className="block text-sm leading-7" />
              </div>
            ) : null}
            {create.solvingStrategy.trim() ? (
              <div>
                <h4 className="text-xs font-black text-slate-700">استراتيجية الحل السريع</h4>
                <QuestionRichContent value={create.solvingStrategy} presentation={presentation} mathDirection={create.mathDirection} className="block text-sm leading-7" />
              </div>
            ) : null}
          </div>
        ) : null}
      </article>
    </aside>
  );
}
