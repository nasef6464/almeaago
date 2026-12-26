import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  BrainCircuit,
  ChevronLeft,
  Eye,
  Flag,
  Play,
  Sparkles,
} from 'lucide-react';
import { QuestionAssistantPanel } from '../../../ai/components/QuestionAssistantPanel';
import { QuestionAssetImage } from '../../../learning/components/QuestionAssetImage';
import { QuestionRichContent } from '../../../../shared/components/QuestionRichContent';
import type { ResultDetail, ReviewQuestion } from '../../api/attempt-client';
import { optionLabel, resolveOptionLabelIndex, showOptionLabels, showOptionText } from '../../questionPresentation';
import { normalizeArabic, subjectAliasGroups } from '../../../taxonomy/utils/canonicalPathResolver';
import { ReviewFigure } from './ReviewFigure';
import { QuestionNoteForm } from './QuestionNoteForm';
import { AutomaticChoiceGrid } from '../../../../shared/components/AutomaticChoiceGrid';
import { ChoiceArtwork } from '../../../learning/components/ChoiceArtwork';
import { AssessmentReviewVideo } from '../AssessmentReviewVideo';
import { resolveReviewImage } from './reviewQuestionHelpers';

// Math is shared by multiple tracks, so its subject name alone is not enough.
const tahsiliScienceSubjects = new Set(
  [...subjectAliasGroups.physics, ...subjectAliasGroups.chemistry, ...subjectAliasGroups.biology].map(normalizeArabic),
);

function hasCompleteTahsiliScienceSubject(detail: ResultDetail): boolean {
  const subjects = detail.subjectResults;
  if (subjects?.length !== 1) return false;
  const [subject] = subjects;
  // Aggregate evidence is only safe to apply to an individual question if it covers the entire result.
  return subject.total > 0 && subject.total === detail.questions?.length &&
    subject.total === detail.result.totalQuestions && tahsiliScienceSubjects.has(normalizeArabic(subject.subjectName));
}

interface ReviewQuestionCardProps {
  question: ReviewQuestion;
  detail: ResultDetail;
  saved: boolean;
  saving: boolean;
  onSave(questionId: string): void;
  onZoomImage?: (url: string) => void;
  onOpenSmartTeacher?: (question: ReviewQuestion) => void;
  onOpenStepSolution?: (question: ReviewQuestion) => void;
  onPrevious?: () => void;
  onNext: () => void;
  isLast: boolean;
}

export function ReviewQuestionCard({
  question,
  detail,
  saved,
  saving,
  onSave,
  onZoomImage,
  onOpenSmartTeacher,
  onPrevious,
  onNext,
  isLast,
}: ReviewQuestionCardProps) {
  const [showAiAssistant, setShowAiAssistant] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const videoURL = detail.showExplanations ? question.videoUrl : '';
  const resolvedImageUrl = useMemo(
    () => resolveReviewImage(question),
    [question.imageUrl, question.text],
  );
  const imageEmbeddedOptions = question.optionsEmbeddedInImage;
  const isTahsili = hasCompleteTahsiliScienceSubject(detail);
  const legacyLatinLabels = isTahsili || (imageEmbeddedOptions && question.options.some(option => /^[a-d]$/i.test(option.text.trim())));
  const hasChoiceImages = !imageEmbeddedOptions && question.options.some(option => Boolean(option.imageUrl || option.assetId));
  const dualArtwork = Boolean(resolvedImageUrl || question.imageAssetId) && hasChoiceImages;
  const choicesShowText = showOptionText(question.learnerPresentation, false);

  const reviewActions = (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={saved || saving}
        onClick={() => onSave(question.questionId)}
        className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-800 disabled:opacity-60"
      >
        <Bookmark size={14} />
        {saved ? 'تم الحفظ' : saving ? 'جاري الحفظ...' : 'حفظ للمراجعة'}
      </button>
      <QuestionNoteForm attemptId={detail.result.attemptId} questionId={question.questionId} />
    </div>
  );

  return (
    <article data-learner-figure-fit={hasChoiceImages || undefined} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-black text-gray-500">
          {question.points} درجة
        </div>
        <div className="flex gap-2">
          {!question.answered ? (
            <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-black text-gray-600">
              بدون إجابة
            </span>
          ) : question.correct ? (
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-700">
              صحيح
            </span>
          ) : (
            <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-black text-rose-700">
              خطأ
            </span>
          )}
          {question.markedForReview ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-black text-indigo-700">
              <Flag size={12} />
              للمراجعة
            </span>
          ) : null}
        </div>
      </div>

      {!dualArtwork ? reviewActions : null}

      {!imageEmbeddedOptions && question.passage ? (
        <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-amber-950">
          <div className="mb-1.5 flex items-center gap-1.5 font-black text-amber-900">
            <BookOpen size={14} className="text-amber-700" />
            <span>قطعة استيعاب المقروء:</span>
          </div>
          <QuestionRichContent
            as="div"
            className="whitespace-pre-line rounded-xl border border-amber-100 bg-white/80 p-2.5 text-xs font-medium leading-relaxed text-slate-800"
            value={question.passage}
            mathDirection={question.learnerPresentation?.mathDirection}
          />
        </div>
      ) : null}

      {resolvedImageUrl || question.imageAssetId ? (
        <div className={`my-4 overflow-hidden rounded-2xl border border-gray-100 bg-slate-50 p-3 text-center ${hasChoiceImages ? 'learner-dual-stem-figure learner-figure-scale' : ''}`}>
          {resolvedImageUrl ? (
            <ReviewFigure key={resolvedImageUrl} url={resolvedImageUrl} alt={question.imageAlt || 'صورة السؤال'} onZoom={onZoomImage} />
          ) : question.imageAssetId ? (
            <QuestionAssetImage assetId={question.imageAssetId} alt={question.imageAlt || 'صورة السؤال'} onZoom={onZoomImage} />
          ) : null}
        </div>
      ) : null}

      {!imageEmbeddedOptions && question.text ? (
        <h3 className="mt-3 whitespace-pre-wrap text-base font-black text-gray-900">
          <QuestionRichContent value={question.text} mathDirection={question.learnerPresentation?.mathDirection} />
        </h3>
      ) : !resolvedImageUrl && !question.imageAssetId ? (
        <h3 className="mt-3 text-base font-black text-gray-900">
          <QuestionRichContent
            value={question.text || 'سؤال بصري'}
            mathDirection={question.learnerPresentation?.mathDirection}
          />
        </h3>
      ) : null}

      <AutomaticChoiceGrid
        className={dualArtwork ? 'mt-3 gap-1.5 sm:gap-3' : 'mt-4 gap-3'}
        changeKey={JSON.stringify([question.questionId, question.questionVersion, choicesShowText, question.options])}
        count={question.options.length}
        hasImages={hasChoiceImages}
        separatesStemArtwork={dualArtwork}
      >
        {question.options.map((option, displayIndex) => {
          const labelIndex = resolveOptionLabelIndex(question.learnerPresentation, option.index, displayIndex, imageEmbeddedOptions || isTahsili);
          const label = optionLabel(labelIndex, question.learnerPresentation, imageEmbeddedOptions ? option.text : undefined, legacyLatinLabels);
          const selected = question.selectedOptionIndex === option.index;
          const correct = detail.showAnswers && question.correctOptionIndex === option.index;
          const feedback = <>
              {selected ? <span className="mt-1 block text-[11px] leading-tight">اختيارك</span> : null}
              {correct ? <span className="mt-1 block text-[11px] leading-tight">الإجابة الصحيحة</span> : null}
            </>;
          return (
            <div
              key={option.index}
              className={`min-w-0 rounded-xl border ${dualArtwork ? 'p-1.5 sm:p-2.5' : 'p-2.5'} text-sm font-bold ${imageEmbeddedOptions ? 'text-center' : ''} ${
                correct
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : selected && !question.correct
                    ? 'border-rose-300 bg-rose-50 text-rose-900'
                    : selected
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-900'
                      : 'border-gray-100 bg-gray-50 text-gray-700'
              }`}
            >
              <div className={hasChoiceImages ? 'choice-artwork-tile' : undefined}>
                <div className="min-w-0">
                  {showOptionLabels(question.learnerPresentation, imageEmbeddedOptions) ? (
                    <span className="ml-2 inline-block min-w-7 rounded-lg bg-white p-1 text-center">
                      {label}
                    </span>
                  ) : null}
                  {!imageEmbeddedOptions && choicesShowText ? (
                    <QuestionRichContent className="choice-fit-text" value={option.text} mathDirection={question.learnerPresentation?.mathDirection} />
                  ) : null}
                  {dualArtwork ? feedback : null}
                </div>
                {hasChoiceImages ? <ChoiceArtwork asset={option.imageUrl || option.assetId} alt={`صورة الخيار ${label}`} onZoom={onZoomImage} /> : null}
              </div>
              {!dualArtwork ? feedback : null}
            </div>
          );
        })}
      </AutomaticChoiceGrid>
      {dualArtwork ? reviewActions : null}

      {showNotes && (
        <section
          aria-label="ملاحظات السؤال"
          className="mt-4 space-y-3 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-sm leading-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="inline-flex rounded-full bg-white px-3 py-1 text-xs font-black text-indigo-700">
              مراجعة وتقييم السؤال
            </h4>
          </div>
          {detail.showExplanations && (question.explanation || question.hint || question.solvingStrategy) ? (
            <div className="space-y-2 text-slate-700">
              {question.explanation && <p><strong>الشرح:</strong> <QuestionRichContent value={question.explanation} mathDirection={question.learnerPresentation?.mathDirection} /></p>}
              {question.hint && <p><strong>تلميح:</strong> <QuestionRichContent value={question.hint} mathDirection={question.learnerPresentation?.mathDirection} /></p>}
              {question.solvingStrategy && <p><strong>طريقة الحل:</strong> <QuestionRichContent value={question.solvingStrategy} mathDirection={question.learnerPresentation?.mathDirection} /></p>}
            </div>
          ) : (
            <p className="text-xs font-bold text-slate-500">
              {detail.showExplanations
                ? 'يمكنك مراجعة اختيارك وحالة إجابتك أعلاه.'
                : 'الشرح التحريري غير متاح لهذا السؤال. يمكنك مراجعة اختيارك وحالة إجابتك أعلاه.'}
            </p>
          )}
        </section>
      )}
      {videoURL && videoOpen && (
        <AssessmentReviewVideo
          url={videoURL}
          title="شرح السؤال"
          onClose={() => setVideoOpen(false)}
        />
      )}
      {detail.showAnswers && detail.showExplanations ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {videoURL ? (
              <button
                type="button"
                onClick={() => setVideoOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white shadow-xs transition hover:bg-emerald-700"
              >
                <Play size={15} />
                <span>تشغيل شرح الفيديو</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => onOpenSmartTeacher?.(question)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-600 px-4 py-2 text-xs font-black text-white shadow-xs transition hover:from-emerald-700 hover:to-indigo-700 hover:scale-[1.02] active:scale-[0.98]"
            >
              <Sparkles size={15} className="text-amber-300" />
              <span>افتح المعلم الذكي والسبورة التفاعلية 🧑‍🏫</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAiAssistant((prev) => !prev)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                showAiAssistant
                  ? 'border border-violet-300 bg-violet-600 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <BrainCircuit size={14} className={showAiAssistant ? 'text-white' : 'text-violet-600'} />
              {showAiAssistant ? 'إخفاء المساعد' : 'اسأل المساعد النصي 💡'}
            </button>
          </div>
        </div>
      ) : null}

      {showAiAssistant && detail.showAnswers && detail.showExplanations ? (
        <div className="mt-3">
          <QuestionAssistantPanel
            questionId={question.questionId}
            attemptId={detail.result.attemptId}
          />
        </div>
      ) : null}
      <nav
        aria-label="التنقل بين الأسئلة"
        className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 sm:pt-5"
      >
        <button
          type="button"
          disabled={!onPrevious}
          onClick={onPrevious}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-black text-slate-700 disabled:bg-slate-50 disabled:text-slate-400 sm:px-4"
        >
          <ArrowRight size={15} /> السابق
        </button>
        <button
          type="button"
          aria-expanded={showNotes}
          onClick={() => setShowNotes((open) => !open)}
          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-black sm:px-4 ${
            showNotes ? 'bg-amber-100 text-amber-800' : 'bg-indigo-50 text-indigo-700'
          }`}
        >
          <Eye size={14} /> {showNotes ? 'إخفاء الملاحظات' : 'إظهار الملاحظات'}
        </button>
        <button
          type="button"
          onClick={onNext}
          className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-2 text-xs font-black text-white sm:px-4"
        >
          {isLast ? 'إنهاء المراجعة' : 'التالي'} <ChevronLeft size={15} />
        </button>
      </nav>
    </article>
  );
}
