import { ArrowLeft, ArrowRight, CheckCircle2, Lock, Send } from 'lucide-react';
import { Link } from 'react-router-dom';

import { AttemptConfirmModals } from '../components/attempt/AttemptConfirmModals';
import { AttemptHeader } from '../components/attempt/AttemptHeader';
import { AttemptQuestionBoard } from '../components/attempt/AttemptQuestionBoard';
import { AttemptQuestionCard } from '../components/attempt/AttemptQuestionCard';
import { AttemptResultView } from '../components/attempt/AttemptResultView';
import { QuestionImageZoomModal } from '../components/QuestionImageZoomModal';
import { formatTimerCountdown } from '../questionPresentation';
import { displayAttemptError } from './attemptHelpers';
import { finishedReplayCopy } from './attemptCompletion';
import { useAssessmentAttempt } from './useAssessmentAttempt';
import { useAttemptNightMode } from './useAttemptNightMode';

export function AssessmentAttemptPage() {
  const { isNightMode, toggleNightMode } = useAttemptNightMode();
  const {
    user,
    loading,
    returnTo,
    returnLabel,
    retryResultPath,
    attempt,
    result,
    finishedReplay,
    startNewAttempt,
    expiredReplay,
    expiredBusy,
    expiredError,
    finalizeExpired,
    busy,
    error,
    index,
    savingAnswer,
    draftChoice,
    showConfirmSubmit,
    setShowConfirmSubmit,
    showConfirmSection,
    setShowConfirmSection,
    secondsLeft,
    sectionSecondsLeft,
    elapsedSeconds,
    zoomImageUrl,
    setZoomImageUrl,
    answers,
    question,
    currentSection,
    requireAnswerBeforeNext,
    saved,
    currentAnswered,
    resolvedImageUrl,
    hasImage,
    imageEmbeddedOptions,
    answeredCount,
    unansweredCount,
    markedForReviewCount,
    isSaving,
    choose,
    changeQuestion,
    saveForLater,
    advanceSection,
    toggleReview,
    submit,
  } = useAssessmentAttempt();

  if (loading || (busy && !attempt)) {
    return <main className="p-10 text-center font-black">جاري فتح الاختبار...</main>;
  }
  if (error && !attempt) {
    return <main dir="rtl" className="p-10 text-center font-black text-rose-700"><p role="alert">{displayAttemptError(error)}</p>{retryResultPath && <Link className="mt-4 inline-block underline" to={retryResultPath}>العودة إلى النتيجة وتحديث الخيارات</Link>}</main>;
  }
  if (result) {
    return (
      <AttemptResultView
        attempt={attempt}
        result={result}
        returnTo={returnTo}
        returnLabel={returnLabel}
      />
    );
  }
  if (!user) {
    return (
      <main dir="rtl" className="mx-auto max-w-xl p-8 text-center">
        <div className="rounded-3xl border border-indigo-100 bg-white p-8 shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Lock size={26} />
          </div>
          <h2 className="text-xl font-black text-slate-900">سجّل الدخول لبدء التدريب أو الاختبار</h2>
          <p className="mt-2 text-sm text-slate-500 font-bold leading-6">
            تسجيل الدخول مطلوب لحفظ إجاباتك ورصد نتيجتك وتحليل أدائك في تقارير المنصة.
          </p>
          <Link
            to={`/login?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-black text-white hover:bg-indigo-700 transition shadow-xs"
          >
            <span>تسجيل الدخول الآن</span>
          </Link>
        </div>
      </main>
    );
  }
  if (finishedReplay) {
    const replay = finishedReplayCopy(finishedReplay);
    return (
      <main dir="rtl" className="mx-auto max-w-xl p-8 text-center">
        <div className="rounded-3xl border border-emerald-100 bg-white p-8 shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={26} />
          </div>
          <h2 className="text-xl font-black text-slate-900">تم إنهاء هذه المحاولة</h2>
          <p className="mt-2 text-sm font-bold leading-6 text-slate-500">{replay.body}</p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            {replay.reviewable ? (
              <Link
                to={`/assessment-results/${encodeURIComponent(finishedReplay.id)}${returnTo ? `?${new URLSearchParams({ returnTo })}` : ''}`}
                className="rounded-xl bg-slate-950 px-4 py-2.5 font-black text-white"
              >
                عرض النتيجة والمراجعة
              </Link>
            ) : null}
            <button
              type="button"
              disabled={busy}
              onClick={startNewAttempt}
              className="rounded-xl border border-slate-200 px-4 py-2.5 font-black text-slate-700 disabled:opacity-50"
            >
              بدء محاولة جديدة
            </button>
          </div>
        </div>
      </main>
    );
  }
  if (expiredReplay) {
    return (
      <main dir="rtl" className="mx-auto max-w-xl p-8 text-center">
        <div className="rounded-3xl border border-amber-100 bg-white p-8 shadow-sm">
          <h2 className="text-xl font-black text-slate-900">{expiredReplay.status === 'submitted' ? 'تم تسليم المحاولة، جارٍ استكمال الحفظ' : 'انتهى وقت هذه المحاولة'}</h2>
          <p className="mt-2 text-sm font-bold leading-6 text-slate-500">
            {expiredReplay.status === 'submitted' ? 'نتيجتك محفوظة، لكن نحتاج استكمال حفظ بيانات التعلم.' : 'انتهى وقت المحاولة قبل تسليمها. سلّمها الآن لتُحفظ إجاباتك وتظهر نتيجتك.'}
          </p>
          {expiredError ? <p role="alert" className="mt-3 text-sm font-bold text-rose-700">{expiredError}</p> : null}
          <button
            type="button"
            disabled={expiredBusy}
            onClick={() => void finalizeExpired()}
            className="mt-6 rounded-xl bg-slate-950 px-4 py-2.5 font-black text-white disabled:opacity-50"
          >
            تسليم المحاولة الآن
          </button>
        </div>
      </main>
    );
  }
  if (attempt?.sectionProgress?.finished && !question) {
    return (
      <main
        dir="rtl"
        data-active-assessment-attempt={attempt.status === 'in_progress' ? '' : undefined}
        className="p-10 text-center"
      >
        <p className="font-black">انتهت أقسام الاختبار.</p>
        <button type="button" disabled={busy} onClick={() => void submit()} className="mt-4 rounded-xl bg-indigo-600 px-5 py-3 font-bold text-white">
          تسليم الاختبار
        </button>
        {error ? <p role="alert">{displayAttemptError(error)}</p> : null}
      </main>
    );
  }
  if (!attempt || !question) {
    return <main className="p-10 text-center font-black">لا توجد أسئلة متاحة.</main>;
  }

  const hasPendingDraft = draftChoice?.attemptId === attempt.id;

  return (
    <main
      dir="rtl"
      data-active-assessment-attempt={attempt.status === 'in_progress' ? '' : undefined}
      className={`min-h-screen transition-colors ${
        isNightMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      } p-3 sm:p-5`}
    >
      <div className="mx-auto max-w-7xl space-y-4">
        <AttemptHeader
          attempt={attempt}
          index={index}
          isNightMode={isNightMode}
          onToggleNightMode={toggleNightMode}
          secondsLeft={secondsLeft}
          elapsedSeconds={elapsedSeconds}
          returnTo={returnTo}
          returnLabel={returnLabel}
          markedForReview={Boolean(saved?.markedForReview)}
          savingAnswer={savingAnswer}
          busy={busy}
          hasPendingDraft={hasPendingDraft}
          isSaving={isSaving}
          onToggleReview={() => void toggleReview()}
          onSaveForLater={() => void saveForLater()}
          onOpenConfirmSubmit={() => setShowConfirmSubmit(true)}
        />

        {error ? (
          <div role="alert" className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700 text-xs">
            {displayAttemptError(error)}
            {draftChoice?.attemptId === attempt.id && draftChoice.questionId === question.id ? (
              <>
                <span className="block mt-1">الإجابة لم تُحفظ بعد. أعد المحاولة عند توفر الاتصال.</span>
                <button
                  type="button"
                  disabled={savingAnswer || busy}
                  onClick={() => void choose(draftChoice.option)}
                  className="mt-2 rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-bold disabled:opacity-50"
                >
                  إعادة حفظ الإجابة
                </button>
              </>
            ) : null}
          </div>
        ) : null}

        {currentSection ? (
          <div className="mb-4 rounded-xl bg-indigo-50 p-3 text-center font-bold text-indigo-900">
            <span>{currentSection.title}</span>
            {sectionSecondsLeft != null ? <span className="ms-3 text-xs">وقت القسم: {formatTimerCountdown(sectionSecondsLeft)}</span> : null}
          </div>
        ) : null}

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_19rem]">
          <AttemptQuestionCard
            attempt={attempt}
            question={question}
            saved={saved}
            isNightMode={isNightMode}
            hasImage={hasImage}
            resolvedImageUrl={resolvedImageUrl}
            imageEmbeddedOptions={imageEmbeddedOptions}
            draftChoice={draftChoice}
            savingAnswer={savingAnswer}
            busy={busy}
            onChoose={(optionIndex) => void choose(optionIndex)}
            onZoomImage={setZoomImageUrl}
          />

          <footer
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-sm transition-colors lg:col-start-1 ${
              isNightMode ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
            }`}
          >
            {currentSection && index === attempt.questions.length - 1 ? (
              <button
                type="button"
                disabled={savingAnswer || busy || hasPendingDraft || (requireAnswerBeforeNext && !currentAnswered)}
                onClick={() => setShowConfirmSection(true)}
                className="rounded-xl bg-indigo-700 px-5 py-3 text-xs font-black text-white disabled:opacity-40"
              >
                إنهاء القسم والانتقال
              </button>
            ) : null}
            <button
              type="button"
              disabled={index === 0 || savingAnswer || busy || hasPendingDraft}
              onClick={() => void changeQuestion(Math.max(0, index - 1))}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-5 py-2.5 text-xs font-black transition disabled:opacity-40 ${
                isNightMode
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <ArrowRight size={16} />
              <span>السابق</span>
            </button>

            <button
              type="button"
              disabled={
                isSaving ||
                index === attempt.questions.length - 1 ||
                (requireAnswerBeforeNext && !currentAnswered)
              }
              onClick={() => void changeQuestion(Math.min(attempt.questions.length - 1, index + 1))}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-6 py-2.5 text-xs font-black text-white hover:bg-indigo-700 transition disabled:opacity-40 shadow-xs"
            >
              <span>التالي</span>
              <ArrowLeft size={16} />
            </button>

            <button
              type="button"
              onClick={() => void submit()}
              disabled={isSaving}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-5 py-2.5 text-xs font-black text-white hover:bg-slate-800 transition disabled:opacity-40 shadow-xs"
            >
              <Send size={15} />
              <span>تسليم الاختبار</span>
            </button>
          </footer>

          <AttemptQuestionBoard
            attempt={attempt}
            index={index}
            answers={answers}
            isNightMode={isNightMode}
            savingAnswer={savingAnswer}
            busy={busy}
            hasPendingDraft={hasPendingDraft}
            requireAnswerBeforeNext={requireAnswerBeforeNext}
            onSelectQuestion={(idx) => void changeQuestion(idx)}
          />
        </div>
      </div>

      <AttemptConfirmModals
        showConfirmSection={showConfirmSection}
        currentSection={currentSection}
        showConfirmSubmit={showConfirmSubmit}
        answeredCount={answeredCount}
        unansweredCount={unansweredCount}
        markedForReviewCount={markedForReviewCount}
        busy={busy}
        isSaving={isSaving}
        onCloseSectionModal={() => setShowConfirmSection(false)}
        onConfirmAdvanceSection={() => void advanceSection()}
        onCloseSubmitModal={() => setShowConfirmSubmit(false)}
        onConfirmSubmit={() => void submit()}
      />

      <QuestionImageZoomModal
        imageUrl={zoomImageUrl}
        onClose={() => setZoomImageUrl(null)}
        altText="تكبير صورة المسألة"
      />
    </main>
  );
}
