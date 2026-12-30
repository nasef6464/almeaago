import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Check, Frown, Loader2, RotateCcw, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../auth/state/AuthProvider';
import { learningClient, type ReviewItem } from '../../api/learning-client';
import { contentClient } from '../../../content/api/content-client';
import { QuestionAssetImage } from '../../components/QuestionAssetImage';
import { QuestionRichContent } from '../../../../shared/components/QuestionRichContent';
import { assessmentOptionLabel, pathPresentation, showOptionLabels, showOptionText, stripDuplicateOptionLabel } from '../../../../shared/questionPresentation';

export const FlashcardsTab: React.FC = () => {
  const { getCsrfToken } = useAuth();
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadIssue, setLoadIssue] = useState<'failed' | 'partial' | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [knownCount, setKnownCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [localReviewCount, setLocalReviewCount] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<number | null>(null);
  const [refreshRevision, setRefreshRevision] = useState(0);
  const submissionKeys = useRef(new Map<string, string>());
  const active = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setItems([]);
    setLoadIssue(null);
    contentClient
      .taxonomyCore(controller.signal)
      .then(async (tax) => {
        const paths = tax.paths || [];
        if (paths.length === 0) return {combined: [] as ReviewItem[], issue: null};
        const settled = await Promise.allSettled(
          paths.map((p) => learningClient.reviewLibrary('all', p.id, '', 1, 20, controller.signal)),
        );
        const combined: ReviewItem[] = [];
        const seen = new Set<string>();
        for (const r of settled) {
          if (r.status !== 'fulfilled') continue;
          for (const item of r.value.items || []) {
            if (!seen.has(item.card.cardId)) {
              seen.add(item.card.cardId);
              combined.push(item);
            }
          }
        }
        const failed = settled.filter(r => r.status === 'rejected').length;
        return {combined, issue: failed === settled.length ? 'failed' as const : failed ? 'partial' as const : null};
      })
      .then(({combined, issue}) => {
        if (!controller.signal.aborted) {
          setItems(combined);
          setLoadIssue(issue);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) { setItems([]); setLoadIssue('failed'); }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [refreshRevision]);

  const flashcards = useMemo(() => {
    const now = Date.now();
    return items.slice(0, 20).map((item) => {
      const due = Date.parse(item.card.nextReviewAt);
      const isDue = Number.isFinite(due) && due <= now;
      const q = item.question;
      const options = q?.options || [];
      const correctOpt = options.find(o => o.index === q.correctOptionIndex);
      const wrongOpt = options.find(o => o.index !== q.correctOptionIndex);
      return {
        id: item.card.cardId,
        pathCode: item.card.pathCode,
        isDue,
        updatedAt: item.card.updatedAt,
        correctOptionIndex: correctOpt?.index,
        wrongOptionIndex: wrongOpt?.index,
        question: q,
        answerOption: correctOpt ?? null,
        explanation: q?.explanation || 'راجع درس التأسيس لتثبيت فهم هذه النقطة.',
      };
    });
  }, [items]);

  const current = flashcards[currentIndex];
  const currentPresentation = pathPresentation(current?.question?.learnerPresentation, current?.pathCode);
  const answerOption = current?.answerOption;
  const answerDisplayIndex = current?.question.options.findIndex(o => o.index === answerOption?.index) ?? -1;
  const answerLabel = current && answerOption && answerDisplayIndex >= 0 ? assessmentOptionLabel(undefined, {
    ...current.question, pathCode: current.pathCode, learnerPresentation: currentPresentation,
  }, answerOption, answerDisplayIndex) : '';
  const answerLabelVisible = Boolean(answerLabel && current && showOptionLabels(currentPresentation, current.question.optionsEmbeddedInImage));
  const answerArtwork = Boolean(answerOption?.assetId && !current?.question.optionsEmbeddedInImage);
  const answerValue = answerOption && !current?.question.optionsEmbeddedInImage && showOptionText(currentPresentation, false)
    ? stripDuplicateOptionLabel(answerOption.text, answerLabel, answerArtwork, answerLabelVisible) : '';

  const handleNext = async (known: boolean) => {
    if (!current || submitting) return;
    const selectedOptionIndex = known ? current.correctOptionIndex : current.wrongOptionIndex;
    if (current.correctOptionIndex === undefined || selectedOptionIndex === undefined ||
      (pendingSelection !== null && pendingSelection !== selectedOptionIndex)) return;
    if (!current.isDue) {
      // Optional private self-review of a not-yet-due card never writes
      // evidence or changes the server schedule.
      setLocalReviewCount(n => n + 1);
      advance();
      return;
    }
    setPendingSelection(selectedOptionIndex);
    setSubmitting(true);
    setSubmitError(false);
    const attemptKey = JSON.stringify([current.id, current.updatedAt, selectedOptionIndex]);
    const submissionKey = submissionKeys.current.get(attemptKey) ?? crypto.randomUUID();
    submissionKeys.current.set(attemptKey, submissionKey);
    try {
      const csrf = await getCsrfToken();
      if (!active.current) return;
      const {result} = await learningClient.answerReview(
        current.id,
        {
          submissionKey,
          expectedUpdatedAt: current.updatedAt,
          selectedOptionIndex,
        },
        csrf,
      );
      if (!active.current) return;
      if (result.correct) setKnownCount(k => k + 1);
      setSubmitError(false);
      setPendingSelection(null);
      advance();
    } catch {
      // Do not report mastery or move on before the server acknowledges the result.
      if (active.current) setSubmitError(true);
    } finally {
      if (active.current) setSubmitting(false);
    }
  };

  function advance() {
    if (currentIndex < flashcards.length - 1) {
      setCurrentIndex((idx) => idx + 1);
      setIsFlipped(false);
    } else {
      setCompleted(true);
    }
  }

  const handleReset = () => {
    setCurrentIndex(0);
    setIsFlipped(false);
    setKnownCount(0);
    setSkippedCount(0);
    setLocalReviewCount(0);
    setSubmitError(false);
    setPendingSelection(null);
    setCompleted(false);
    setLoading(true);
    // Refresh the server revision and due status before replay; never replay a
    // stale acknowledged card. An unchanged revision keeps its retry key.
    setRefreshRevision(v => v + 1);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-3xl border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-16 font-bold text-gray-500 dark:text-slate-400">
        <Loader2 size={20} className="animate-spin text-indigo-600" />
        جارٍ تجهيز بطاقات التذكر...
      </div>
    );
  }

  if (flashcards.length === 0 && loadIssue) {
    return <div dir="rtl" role="alert" className="space-y-3 rounded-2xl border border-amber-200 bg-white p-5 text-center dark:bg-slate-900">
      <p>تعذر تحميل بطاقات من بعض المسارات. لا يمكن تأكيد أنها فارغة.</p>
      <button type="button" onClick={handleReset} className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white">إعادة تحميل البطاقات</button>
    </div>;
  }

  if (flashcards.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center" dir="rtl">
        <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-500 flex items-center justify-center mb-4">
          <Sparkles size={28} />
        </div>
        <h2 className="text-lg font-black text-gray-900 dark:text-white">لا توجد بطاقات تذكر حالياً</h2>
        <p className="mt-1.5 max-w-md text-xs sm:text-sm font-bold text-gray-500 dark:text-slate-400 leading-6">
          تُنشأ بطاقات المراجعة الذكية تلقائياً من الأسئلة التي تحفظها أو تخطئ فيها أثناء الاختبارات.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link
            to="/dashboard?tab=review"
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-black text-white hover:bg-indigo-700"
          >
            الانتقال لمكتبة المراجعة
          </Link>
          <Link
            to="/dashboard?tab=assessments"
            className="rounded-xl border border-slate-200 px-5 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-50"
          >
            بدء اختبار جديد
          </Link>
        </div>
      </div>
    );
  }

  if (completed) {
    const reviewed = flashcards.length - skippedCount - localReviewCount;
    const percentage = reviewed > 0 ? Math.round((knownCount / reviewed) * 100) : null;
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-12 text-center animate-fade-in shadow-sm" dir="rtl">
        <div className="w-20 h-20 bg-amber-100 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 flex items-center justify-center rounded-3xl mb-5 shadow-xs">
          <Award size={40} />
        </div>
        <h2 className="text-2xl font-black text-gray-900 dark:text-white mb-2">أحسنت! أنهيت جلسة التذكر</h2>
        <p className="text-sm font-bold text-gray-500 dark:text-slate-400 mb-6">
          عرفت {knownCount} من أصل {reviewed} بطاقة تمت مراجعتها{percentage !== null ? ` (${percentage}٪ من البطاقات المراجعة)` : ''}.
          {localReviewCount > 0 ? <span className="block">راجعت {localReviewCount} بطاقة غير مستحقة دون تسجيل نتيجة.</span> : null}
          {skippedCount > 0 ? <span className="block">تجاوزت {skippedCount} بطاقة غير مكتملة دون تسجيل إجابة.</span> : null}
        </p>

        {percentage !== null ? <div className="w-full max-w-xs bg-gray-100 dark:bg-slate-800 h-3 rounded-full overflow-hidden mb-6">
          <div className="bg-indigo-600 h-full rounded-full transition-all duration-700" style={{ width: `${percentage}%` }} />
        </div> : null}

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-6 py-3 text-sm font-black text-white transition shadow-sm"
        >
          <RotateCcw size={16} />
          إعادة الجلسة
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in pb-16 w-full max-w-2xl mx-auto" dir="rtl">
      {loadIssue === 'partial' ? <p role="alert" className="rounded-xl border border-amber-200 p-3 text-center font-bold">تعذر تحميل بعض المسارات؛ تعرض هذه الجلسة البطاقات التي أمكن تحميلها فقط.</p> : null}
      <div className="flex items-center justify-between bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-3xl border border-gray-100 dark:border-slate-800 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-violet-600 dark:text-violet-400 mb-1">
            <Sparkles size={14} />
            التكرار المتباعد
          </div>
          <h2 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white">بطاقات التذكر الذكية</h2>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-black bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 px-3 py-1.5 rounded-xl border border-indigo-100 dark:border-indigo-900/60">
            {currentIndex + 1} / {flashcards.length}
          </span>
          <button
            type="button"
            onClick={handleReset}
            disabled={submitting}
            className="p-2 rounded-xl border border-gray-200 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-800 text-gray-500 dark:text-slate-400 transition"
            title="إعادة البدء"
          >
            <RotateCcw size={16} />
          </button>
        </div>
      </div>

      <div
        onClick={event => { if (!(event.target as HTMLElement).closest('button,a,input,select,textarea,[role="button"],img[tabindex]')) setIsFlipped(f => !f); }}
        className="cursor-pointer min-h-[300px] sm:min-h-[340px] rounded-3xl border-2 border-indigo-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col justify-between shadow-md transition-all hover:border-indigo-300 dark:hover:border-indigo-700 select-none relative"
      >
        <div className="flex items-center justify-between text-xs font-bold text-gray-400 dark:text-slate-500">
          <span>{isFlipped ? 'الإجابة والتفسير' : 'السؤال'}</span>
          <button type="button" aria-pressed={isFlipped} onClick={() => setIsFlipped(f => !f)} className="text-[11px] bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg focus-visible:outline">
            انقر للقلب
          </button>
        </div>

        <div className="my-auto py-4 text-center">
          {!isFlipped ? (
            <div className="space-y-4" data-testid="flashcard-question">
              {current.question.passage ? (
                <QuestionRichContent
                  as="div"
                  value={current.question.passage}
                  presentation={currentPresentation}
                  className="rounded-2xl border border-slate-100 bg-slate-50 p-3 text-right text-xs font-bold leading-7 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                />
              ) : null}
              {current.question.imageAssetId ? (
                <QuestionAssetImage assetId={current.question.imageAssetId} alt={current.question.imageAlt || 'صورة السؤال'} />
              ) : null}
              <QuestionRichContent
                as="div"
                value={current.question.text || current.question.imageAlt || 'سؤال مراجعة'}
                presentation={currentPresentation}
                className="text-lg sm:text-2xl font-black text-gray-900 dark:text-white leading-relaxed"
              />
            </div>
          ) : (
            <div className="space-y-3" data-testid="flashcard-answer">
              <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400">
                {answerLabelVisible ? (
                  <span className="me-2 inline-flex h-7 w-7 align-middle items-center justify-center rounded-lg bg-emerald-50 text-sm dark:bg-emerald-950/70">
                    {answerLabel}
                  </span>
                ) : null}
                {answerValue ? <QuestionRichContent as="span" value={answerValue} presentation={currentPresentation} /> : null}
                {!answerLabelVisible && !answerValue && !answerArtwork ? <span className="text-sm">تعذر عرض الإجابة ببيانات البطاقة الحالية</span> : null}
              </div>
              {answerArtwork && answerOption?.assetId ? <QuestionAssetImage assetId={answerOption.assetId} alt={`صورة الخيار ${answerLabel}`} className="mx-auto max-h-48 max-w-full object-contain" /> : null}
              <QuestionRichContent
                as="p"
                value={current.explanation}
                presentation={currentPresentation}
                className="text-xs sm:text-sm font-bold text-gray-500 dark:text-slate-300 leading-relaxed max-w-lg mx-auto"
              />
            </div>
          )}
        </div>

        <div className="text-center text-[11px] font-bold text-gray-400 dark:text-slate-500">
          {!isFlipped ? 'فكّر في الإجابة ثم اقلب البطاقة للتحقق' : 'هل عرفت الإجابة بشكل صحيح؟'}
        </div>
      </div>

      {!current.isDue && current.correctOptionIndex !== undefined ? <p role="status" className="rounded-xl border border-slate-200 p-3 text-center font-bold">هذه البطاقة ليست مستحقة الآن؛ يمكنك مراجعتها دون تسجيل نتيجة.</p> : null}
      {submitError ? <p role="alert" className="rounded-xl border border-amber-200 p-3 text-center font-bold">تعذر تسجيل نتيجة البطاقة. أعد نفس الاختيار، أو أعد البدء لتحديث البطاقات.</p> : null}
      {current.correctOptionIndex === undefined ? <div role="status" className="space-y-2 rounded-2xl border border-amber-200 p-3 text-center">
        <p>مفتاح الإجابة غير متاح. لن تسجل هذه البطاقة نتيجة.</p>
        <button type="button" className="rounded-xl bg-slate-900 px-4 py-2 font-bold text-white" onClick={() => {setSkippedCount(n=>n+1);advance();}}>تجاوز البطاقة غير المكتملة</button>
      </div> : null}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={submitting || current.correctOptionIndex === undefined || current.wrongOptionIndex === undefined || (pendingSelection !== null && pendingSelection !== current.wrongOptionIndex)}
          onClick={() => handleNext(false)}
          className="flex items-center justify-center gap-2 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 py-3.5 px-4 text-sm font-black text-rose-700 dark:text-rose-300 hover:bg-rose-100 transition shadow-xs disabled:opacity-60"
        >
          <Frown size={18} />
          أحتاج مراجعتها لاحقاً
        </button>

        <button
          type="button"
          disabled={submitting || current.correctOptionIndex === undefined || (pendingSelection !== null && pendingSelection !== current.correctOptionIndex)}
          onClick={() => handleNext(true)}
          className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 py-3.5 px-4 text-sm font-black text-white transition shadow-xs disabled:opacity-60"
        >
          <Check size={18} />
          أعرفها تماماً
        </button>
      </div>
    </div>
  );
};
