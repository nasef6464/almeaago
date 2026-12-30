import {
  CheckCircle2,
  CircleX,
  Loader2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { QuestionAssistantPanel } from '../../ai/components/QuestionAssistantPanel';
import { QuestionImageZoomModal } from '../../assessment/components/QuestionImageZoomModal';
import { AutomaticChoiceGrid } from '../../../shared/components/AutomaticChoiceGrid';
import { QuestionStemLayout } from '../../../shared/components/QuestionStemLayout';
import { ChoiceArtwork } from '../components/ChoiceArtwork';
import { QuestionAssetImage } from '../components/QuestionAssetImage';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { optionLabel, pathPresentation, showOptionLabels, showOptionText, stripDuplicateOptionLabel } from '../../../shared/questionPresentation';
import { usePathDescriptor } from '../../content/usePathDescriptor';
import { useAuth } from '../../auth/state/AuthProvider';
import {
  learningClient,
  type ReviewAnswerResult,
  type ReviewPracticeItem,
  type ReviewTab,
} from '../api/learning-client';

function submissionKey(cardId: string, updatedAt: string, selected: number) {
  const storageKey = `review-answer:${cardId}:${updatedAt}:${selected}`;
  let value = sessionStorage.getItem(storageKey);
  if (!value) {
    value = crypto.randomUUID();
    sessionStorage.setItem(storageKey, value);
  }
  return value;
}

export function ReviewPracticePage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  return <ScopedReviewPractice key={JSON.stringify([user?.id,params.get('pathId'),params.get('subjectId'),params.get('tab')])}/>;
}

function ScopedReviewPractice() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const [params] = useSearchParams();
  const pathId = params.get('pathId') || '';
  const subjectId = params.get('subjectId') || '';
  const tab = (params.get('tab') as ReviewTab) || 'all';

  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [items, setItems] = useState<ReviewPracticeItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [result, setResult] = useState<ReviewAnswerResult | null>(null);
  const [answered, setAnswered] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [busy, setBusy] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authLoading) return;
    if (!user || !user.roles.includes('student') || !pathId) {
      setBusy(false);
      return;
    }
    const controller = new AbortController();
    setBusy(true);
    setLoadFailed(false);
    setItems([]);
    setHasMore(false);
    setIndex(0);
    setSelected(null);
    setResult(null);
    setAnswered(0);
    setCorrect(0);
    setError('');
    learningClient
      .reviewPractice(tab, pathId, subjectId, 1, 20, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setItems(page.items);
        setHasMore(page.hasMore);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setLoadFailed(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [authLoading, pathId, subjectId, tab, user, retryCount]);

  const current = items[index] || null;
  // The review payload carries the card's path id, not its code: resolve the
  // path convention here so the same question keeps its exam letters and math
  // direction instead of falling back to the stored (possibly legacy) values.
  const pathDescriptor = usePathDescriptor(current?.card?.pathId);
  const complete = !busy && items.length > 0 && index >= items.length;
  async function submit() {
    if (!current || selected === null || result) return;
    setSubmitting(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const response = await learningClient.answerReview(
        current.card.cardId,
        {
          submissionKey: submissionKey(current.card.cardId, current.card.updatedAt, selected),
          expectedUpdatedAt: current.card.updatedAt,
          selectedOptionIndex: selected,
        },
        csrf,
      );
      setResult(response.result);
      setAnswered((value) => value + 1);
      if (response.result.correct) setCorrect((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تسجيل إجابة المراجعة');
    } finally {
      setSubmitting(false);
    }
  }

  function next() {
    setIndex((value) => value + 1);
    setSelected(null);
    setResult(null);
    setError('');
  }

  if (authLoading || busy) {
    return <main className="p-10 text-center font-black">جاري تجهيز جلسة المراجعة...</main>;
  }
  if (!user || !user.roles.includes('student')) {
    return <main className="p-10 text-center font-black text-rose-700">هذه الشاشة مخصصة للطالب.</main>;
  }
  if (!pathId) {
    return <main className="p-10 text-center font-black text-rose-700">اختر مسار المراجعة أولًا.</main>;
  }

  if (loadFailed) return <main dir="rtl" className="mx-auto max-w-2xl p-5"><section role="alert" className="space-y-3 rounded-2xl border bg-white p-5 dark:bg-slate-900"><p>تعذر تحميل بطاقات المراجعة. لا يمكن معرفة البطاقات المستحقة الآن.</p><button type="button" className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white" onClick={()=>{setBusy(true);setRetryCount(v=>v+1)}}>إعادة تحميل المراجعة</button></section></main>;

  if (items.length === 0) {
    return (
      <main dir="rtl" className="mx-auto max-w-2xl p-5">
        <section className="rounded-3xl border bg-white p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto text-emerald-600" size={44} />
          <h1 className="mt-3 text-2xl font-black">لا توجد بطاقات مستحقة الآن</h1>
          <p className="mt-2 text-sm font-bold text-gray-500">جدولة المراجعة تعمل حسب موعد كل بطاقة.</p>
          <Link to={`/review?pathId=${encodeURIComponent(pathId)}&subjectId=${encodeURIComponent(subjectId)}`} className="mt-5 inline-flex rounded-xl bg-slate-950 px-4 py-2.5 font-black text-white">
            العودة للمكتبة
          </Link>
        </section>
      </main>
    );
  }

  if (complete) {
    return (
      <main dir="rtl" className="mx-auto max-w-2xl p-5">
        <section className="rounded-3xl border bg-white p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto text-emerald-600" size={48} />
          <h1 className="mt-3 text-2xl font-black">اكتملت دفعة المراجعة</h1>
          <p className="mt-2 font-bold text-gray-600">{correct} صحيحة من {answered}</p>
          {hasMore ? (
            <p className="mt-2 text-sm font-bold text-amber-700">توجد بطاقات مستحقة أخرى؛ ابدأ دفعة جديدة بعد العودة.</p>
          ) : null}
          <Link to={`/review?pathId=${encodeURIComponent(pathId)}&subjectId=${encodeURIComponent(subjectId)}`} className="mt-5 inline-flex rounded-xl bg-slate-950 px-4 py-2.5 font-black text-white">
            العودة للمكتبة
          </Link>
        </section>
      </main>
    );
  }

  if (!current) return null;
  const { question } = current;
  const presentation = pathPresentation(question.learnerPresentation, pathDescriptor);
  const embedded = question.optionsEmbeddedInImage;
  const hasImages = !embedded && question.options.some(option => Boolean(option.assetId));
  const dualArtwork = hasImages && Boolean(question.imageAssetId);
  const legacyLatin = embedded && question.options.some(option => /^[a-d]$/i.test(option.text.trim()));
  const showLabels = showOptionLabels(presentation, embedded);
  const showText = !embedded && showOptionText(presentation, false);

  return (
    <main dir="rtl" className="mx-auto max-w-3xl space-y-3 p-3 sm:p-5">
      <section data-learner-figure-fit={hasImages || undefined} className="rounded-2xl border border-gray-100 bg-white p-3 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-500">
          <span>السؤال {index + 1} من {items.length}</span>
          {current.card.reviewType === 'mastery_review' ? (
            <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-black text-emerald-700">تثبيت إتقان</span>
          ) : current.card.reviewType === 'saved_review' ? (
            <span className="rounded-full bg-indigo-50 px-2 py-1 text-xs font-black text-indigo-700">محفوظ للمراجعة</span>
          ) : (
            <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-black text-amber-700">استعادة خطأ</span>
          )}
        </div>

        <QuestionStemLayout
          text={!current.question.optionsEmbeddedInImage ? (
            <h1 className="text-base font-black text-gray-900 sm:text-xl">
              <QuestionRichContent value={current.question.text || current.question.imageAlt || 'سؤال مراجعة'} mathDirection={presentation?.mathDirection} />
            </h1>
          ) : null}
          figure={current.question.imageAssetId ? (
            <QuestionAssetImage assetId={current.question.imageAssetId} alt={current.question.imageAlt || 'صورة السؤال'} onZoom={hasImages ? setZoomImage : undefined} />
          ) : null}
        />
        {!current.question.optionsEmbeddedInImage && current.question.passage ? (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-sm font-medium leading-7 text-amber-950">
            <QuestionRichContent as="div" className="whitespace-pre-line" value={current.question.passage} mathDirection={presentation?.mathDirection} />
          </div>
        ) : null}
        <AutomaticChoiceGrid stemText={!current.question.optionsEmbeddedInImage ? current.question.text || current.question.imageAlt : null} className="mt-3 gap-2" count={question.options.length} hasImages={hasImages} separatesStemArtwork={dualArtwork}
          changeKey={JSON.stringify([question.id, question.version, presentation, question.options])}>
          {question.options.map((option) => {
            const chosen = selected === option.index;
            const label = optionLabel(option.index, presentation, embedded ? option.text : undefined, legacyLatin);
            const isCorrect = result?.correctOptionIndex === option.index;
            const chosenWrong = Boolean(result && chosen && !result.correct);
            return (
              <div key={option.index} className={`relative rounded-xl border transition ${hasImages ? 'choice-artwork-tile p-1' : 'flex'} ${
                isCorrect ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : chosenWrong ? 'border-rose-300 bg-rose-50 text-rose-900'
                    : chosen ? 'border-indigo-400 bg-indigo-50 font-black text-indigo-800'
                      : 'border-gray-100 bg-gray-50 text-gray-700 hover:border-indigo-200'
              }`}>
                <button type="button" disabled={Boolean(result) || submitting} aria-pressed={chosen}
                  aria-label={!embedded && option.assetId ? `${showLabels ? label : ''} ${showText ? option.text : ''} صورة الخيار ${label}`.trim() : undefined}
                  onClick={() => setSelected(option.index)}
                  className={`min-w-0 flex-1 rounded-xl px-2 py-2 disabled:cursor-default ${hasImages ? 'choice-stretched-select' : ''} ${embedded ? 'text-center text-lg font-black' : 'text-right text-sm'}`}>
                  {showLabels ? <span className="ml-2 inline-block min-w-7 rounded-lg bg-white p-1 text-center">{label}</span> : null}
                  {showText ? <QuestionRichContent className="choice-fit-text" value={stripDuplicateOptionLabel(option.text, label, Boolean(option.assetId), showLabels)} mathDirection={presentation?.mathDirection} /> : null}
                  {result && isCorrect ? <span className="mr-2 text-xs font-black">الإجابة الصحيحة</span> : null}
                </button>
                {hasImages ? <ChoiceArtwork asset={option.assetId} alt={`صورة الخيار ${label}`} onZoom={setZoomImage} /> : null}
              </div>
            );
          })}
        </AutomaticChoiceGrid>
        <QuestionImageZoomModal imageUrl={zoomImage} onClose={() => setZoomImage(null)} />
      </section>

      <QuestionAssistantPanel key={current.card.cardId} reviewCardId={current.card.cardId} />

      <section className="rounded-xl border border-indigo-100 bg-indigo-50 p-3">
        {!result ? (
          <>
            <div className="mb-3 text-sm font-bold text-indigo-800">اختر الإجابة ثم سجّل نتيجة المراجعة.</div>
            <button
              type="button"
              disabled={selected === null || submitting}
              onClick={() => void submit()}
              className="w-full rounded-xl bg-indigo-600 px-3 py-2 text-sm font-black text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? <Loader2 size={18} className="ml-2 inline animate-spin" /> : null}
              تحقق وسجّل المراجعة
            </button>
          </>
        ) : (
          <>
            <div className={`rounded-xl border p-3 ${result.correct ? 'border-emerald-100 bg-emerald-50' : 'border-rose-100 bg-rose-50'}`}>
              <div className="flex items-center gap-2 font-black">
                {result.correct ? <CheckCircle2 className="text-emerald-700" size={20} /> : <CircleX className="text-rose-700" size={20} />}
                <span>{result.correct ? 'إجابة صحيحة' : 'إجابة غير صحيحة'}</span>
              </div>
              {result.explanation ? <p className="mt-2 text-sm font-bold leading-7"><QuestionRichContent value={result.explanation} mathDirection={presentation?.mathDirection} /></p> : null}
              {result.hint ? <p className="mt-2 text-sm leading-7"><strong>تلميح:</strong> <QuestionRichContent value={result.hint} mathDirection={presentation?.mathDirection} /></p> : null}
              {result.solvingStrategy ? <p className="mt-2 text-sm leading-7"><strong>طريقة الحل:</strong> <QuestionRichContent value={result.solvingStrategy} mathDirection={presentation?.mathDirection} /></p> : null}
              <p className="mt-2 text-xs font-black text-gray-600">المراجعة التالية: {new Date(result.nextReviewAt).toLocaleString('ar-SA')}</p>
            </div>
            <button type="button" onClick={next} className="mt-3 w-full rounded-xl bg-indigo-600 px-3 py-2 text-sm font-black text-white transition-colors hover:bg-indigo-700">
              التالي
            </button>
          </>
        )}
        {error ? <p className="mt-3 text-xs text-rose-700">{error}</p> : null}
      </section>
    </main>
  );}
