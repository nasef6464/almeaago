import { useStudentSession } from './useStudentSession';
import {
  CheckCircle2,
  Clock3,
  Loader2,
  Radio,
  RefreshCcw,
  Trophy,
  Wifi,
  WifiOff,
  Hand,
  PenTool,
  Sparkles,
  HelpCircle,
} from 'lucide-react';
import { LazySmartWhiteboardCanvas } from '../components/whiteboard/LazySmartWhiteboardCanvas';
import { StepSolutionPlayer } from '../components/whiteboard/StepSolutionPlayer';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { optionLabel, showOptionLabels, showOptionText } from '../../../shared/questionPresentation';


export function ClassroomStudentPage() {
  const {
    sessionId,
    user,
    loading,
    busy,
    action,
    error,
    connected,
    handRaised,
    handBusy,
    activeTab,
    setActiveTab,
    whiteboardElements,
    whiteboardTheme,
    activePoll,
    pollBusy,
    loadedSessionId,
    visibleState,
    retry,
    challengeRemaining,
    challengeClosed,
    questionChallengeRemaining,
    activeQuestion,
    answer,
    toggleHandRaise,
    voteLivePoll,
  } = useStudentSession();

  if (loading) {
    return (
      <main dir="rtl" className="p-10 text-center font-black">
        <Loader2 className="mx-auto mb-2 animate-spin text-indigo-600" />
        جاري دخول الحصة الذكية...
      </main>
    );
  }
  if (!user || !user.roles.includes('student')) {
    return (
      <main dir="rtl" className="p-10 text-center font-black text-rose-700">
        هذه الوجهة مخصصة للطلاب المسجلين فقط.
      </main>
    );
  }
  if (busy || loadedSessionId !== sessionId) {
    return (
      <main dir="rtl" className="p-10 text-center font-black">
        <Loader2 className="mx-auto mb-2 animate-spin text-indigo-600" />
        جاري التحقق من قاعة الفصل والانضمام...
      </main>
    );
  }

  return (
    <main
      dir="rtl"
      className="min-h-[calc(100vh-5rem)] bg-slate-50 px-3 py-5 sm:px-6 dark:bg-slate-950 transition-colors"
    >
      <div className="mx-auto max-w-3xl space-y-4">
        {/* Student Classroom Header */}
        <header className="rounded-3xl border border-slate-200 bg-slate-950 p-5 text-white shadow-xl dark:border-slate-800">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-cyan-300">
                <Radio size={16} className={connected ? 'animate-pulse' : ''} />
                <span className="text-xs font-black uppercase tracking-wider">
                  الفصل الذكي التفاعلي · طالب
                </span>
              </div>
              <h1 className="mt-1.5 text-2xl font-black">الحصة التفاعلية</h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={handBusy || visibleState?.status !== 'live'}
                onClick={() => void toggleHandRaise()}
                className={`inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-black transition disabled:opacity-50 ${
                  handRaised
                    ? 'bg-amber-400 text-slate-950 shadow-md ring-2 ring-amber-300'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <Hand size={15} className={handRaised ? 'animate-bounce' : ''} />
                {handRaised ? 'يدك مرفوعة ✋' : 'طلب المشاركة'}
              </button>

              <div
                className={`inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-black ${
                  connected
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : 'bg-amber-500/20 text-amber-200'
                }`}
              >
                {connected ? <Wifi size={14} /> : <WifiOff size={14} />}
                {connected ? 'متصل لحظياً' : 'إعادة اتصال…'}
              </div>
            </div>
          </div>

          {visibleState?.challenge?.competitionEnabled && (
            <div
              data-testid="student-challenge-timer"
              className="mt-4 flex items-center justify-between rounded-2xl bg-violet-500/20 border border-violet-400/30 p-3.5 text-violet-100"
            >
              <div className="flex items-center gap-2 font-black text-xs sm:text-sm">
                <Trophy size={18} className="text-violet-300" />
                <span>تحدي الدفعة التنافسي · 100 نقطة لكل إجابة صحيحة</span>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 font-mono text-base font-black text-violet-200">
                <Clock3 size={15} />
                {challengeRemaining}s
              </div>
            </div>
          )}
        </header>

        {/* Live Poll Banner when teacher launches an ad-hoc poll */}
        {activePoll && activePoll.status === 'active' && visibleState?.status === 'live' && (
          <section
            data-testid="student-live-poll"
            className="rounded-3xl border border-amber-300 bg-amber-50 p-5 shadow-sm dark:border-amber-800 dark:bg-amber-950/30"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-amber-800 dark:text-amber-300">
                تصويت سريع مباشر من المعلم
              </span>
              <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                الأصوات: {activePoll.totalVotes || 0}
              </span>
            </div>
            <h2 className="mt-2 text-base font-black text-slate-900 dark:text-white">
              {activePoll.prompt}
            </h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {activePoll.options.map((opt, idx) => {
                const isVoted = activePoll.myVote === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={pollBusy}
                    aria-pressed={isVoted}
                    onClick={() => void voteLivePoll(idx)}
                    className={`rounded-2xl border-2 px-4 py-3 text-right text-xs font-black transition ${
                      isVoted
                        ? 'border-amber-600 bg-amber-100 text-amber-950 dark:bg-amber-900/50 dark:text-amber-100'
                        : 'border-amber-200 bg-white text-slate-800 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab('questions')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-black transition ${
              activeTab === 'questions'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <HelpCircle size={15} />
            الأسئلة والإجابة
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('whiteboard')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-black transition ${
              activeTab === 'whiteboard'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <PenTool size={15} />
            سبورة المعلم
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('step_solver')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-black transition ${
              activeTab === 'step_solver'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Sparkles size={15} />
            شرح الحل (خطوة بخطوة)
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            className="rounded-2xl bg-rose-50 p-4 font-bold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
          >
            {error}
            <button
              type="button"
              onClick={retry}
              aria-label="إعادة المحاولة (تحديث)"
              className="mr-2 inline-flex items-center gap-1 font-black underline"
            >
              <RefreshCcw size={14} />
              إعادة المحاولة
            </button>
          </div>
        ) : null}

        {challengeClosed && (
          <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4 text-xs font-black text-violet-800 dark:border-violet-900 dark:bg-violet-950/30 dark:text-violet-300">
            انتهت نافذة التحدي الزمني. أغلق الخادم استقبال الإجابات؛ بانتظار خطوة المعلم القادمة.
          </div>
        )}

        {/* Tab Content: Whiteboard */}
        {activeTab === 'whiteboard' && (
          <section className="space-y-4">
            <LazySmartWhiteboardCanvas
              sessionId={sessionId}
              isReadOnly={true}
              initialElements={whiteboardElements}
              initialTheme={whiteboardTheme}
            />
          </section>
        )}

        {/* Tab Content: Step Solver (only unlocked once teacher reveals solution) */}
        {activeTab === 'step_solver' && (
          <section className="space-y-4">
            {activeQuestion?.revealed ? (
              <StepSolutionPlayer
                questionText={activeQuestion.text || 'شرح وحل السؤال:'}
                explanation={activeQuestion.explanation || undefined}
                mathDirection={activeQuestion.learnerPresentation?.mathDirection}
                steps={
                  activeQuestion.explanation
                    ? undefined
                    : [
                        {
                          stepNumber: 1,
                          title: 'الإجابة المعتمدة',
                          explanation: 'تم كشف الإجابة الصحيحة لهذا السؤال من قبل المعلم.',
                        },
                      ]
                }
              />
            ) : (
              <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs font-bold text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                سيظهر شرح الحل خطوة بخطوة فور كشف المعلم للإجابة المعتمدة للسؤال الحالي.
              </div>
            )}
          </section>
        )}

        {/* Tab Content: Questions */}
        {activeTab === 'questions' && (
          <>
            {visibleState?.status === 'ended' || visibleState?.status === 'archived' ? (
              <section className="rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <CheckCircle2 className="mx-auto text-emerald-600" size={48} />
                <h2 className="mt-3 text-2xl font-black text-slate-900 dark:text-white">
                  انتهت الحصة بنجاح
                </h2>
                <p className="mt-2 text-xs font-bold text-slate-500">
                  حُفظت كافة مشاركاتك وإجاباتك في السجل التراكمي المعتمد للمدرسة.
                </p>
              </section>
            ) : visibleState?.questions && visibleState.questions.length > 0 ? (
              <div className="space-y-4">
                {visibleState.questions.map((q) => {
                  const remaining = questionChallengeRemaining(q.challengeEndsAt);
                  const presentation = q.learnerPresentation ?? undefined;
                  return (
                  <section
                    key={q.ordinal}
                    className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between text-xs font-black text-indigo-600 dark:text-indigo-400">
                      <span>السؤال #{q.ordinal + 1}</span>
                      {remaining !== null && !q.revealed && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-900"
                        data-testid={`question-challenge-${q.ordinal}`}>
                        {remaining > 0 ? `تحدي · ${remaining} ثانية` : 'انتهى وقت تحدي السؤال'}
                      </span>}
                      {q.revealed && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          تم كشف الحل من المعلم
                        </span>
                      )}
                    </div>

                    {q.passage ? (
                      <QuestionRichContent
                        as="div"
                        value={q.passage}
                        mathDirection={presentation?.mathDirection}
                        className="mt-3 rounded-2xl border border-slate-100 bg-slate-50 p-3 text-right text-xs font-bold leading-7 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                      />
                    ) : null}
                    {q.imageAssetId ? (
                      <div className="mt-3">
                        <QuestionAssetImage assetId={q.imageAssetId} alt={q.imageAlt || 'صورة السؤال'} />
                      </div>
                    ) : null}
                    <QuestionRichContent
                      as="div"
                      value={q.text || q.imageAlt || 'سؤال بصري'}
                      mathDirection={presentation?.mathDirection}
                      className="mt-3 text-lg font-black leading-8 text-slate-900 dark:text-white sm:text-xl"
                    />

                    <div className="mt-6 grid gap-3">
                      {q.options.map((o) => {
                        const isSelected = q.selectedOptionIndex === o.index;
                        const isCorrect = q.revealed && q.correctOptionIndex === o.index;
                        const isWrong = q.revealed && isSelected && !isCorrect;
                        const labelsVisible = showOptionLabels(presentation, q.optionsEmbeddedInImage);
                        const textVisible = showOptionText(presentation, q.optionsEmbeddedInImage);

                        return (
                          <button
                            key={o.index}
                            type="button"
                            aria-pressed={isSelected}
                            data-testid={`classroom-answer-${q.ordinal}-${o.index}`}
                            disabled={q.revealed || challengeClosed || remaining === 0 || action !== ''}
                            onClick={() => void answer(q.ordinal, o.index)}
                            className={`flex items-center justify-between rounded-2xl border-2 p-4 text-right font-black transition disabled:cursor-default ${
                              isCorrect
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                                : isWrong
                                ? 'border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
                                : isSelected
                                ? 'border-indigo-600 bg-indigo-50 text-indigo-900 shadow-sm dark:bg-indigo-950/50 dark:text-indigo-200'
                                : 'border-slate-100 bg-white hover:border-indigo-200 dark:border-slate-800 dark:bg-slate-900 text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              {labelsVisible ? (
                                <span
                                  className={`flex h-8 w-8 items-center justify-center rounded-xl text-xs font-black ${
                                    isSelected
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {optionLabel(o.index, presentation, o.text)}
                                </span>
                              ) : null}
                              {textVisible ? (
                                <QuestionRichContent
                                  className="text-sm"
                                  value={o.text || `الخيار ${o.index + 1}`}
                                  mathDirection={presentation?.mathDirection}
                                />
                              ) : null}
                            </div>

                            {action === `${q.ordinal}:${o.index}` && (
                              <Loader2 className="animate-spin text-indigo-600" size={18} />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {q.revealed ? (
                      <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                        <div className="font-black text-xs text-emerald-800 dark:text-emerald-300 mb-1">
                          طريقة الحل والشرح المعتمد:
                        </div>
                        {q.explanation ? (
                          <QuestionRichContent
                            as="div"
                            value={q.explanation}
                            mathDirection={presentation?.mathDirection}
                            className="text-xs font-bold leading-6 text-emerald-900 dark:text-emerald-200"
                          />
                        ) : null}
                      </div>
                    ) : (
                      <p className="mt-4 text-[11px] font-bold text-slate-400">
                        {challengeClosed || remaining === 0
                          ? 'انتهى وقت التحدي.'
                          : 'يمكنك تعديل إجابتك بحرية قبل إغلاق السؤال أو كشف الحل.'}
                      </p>
                    )}
                  </section>
                  );
                })}
              </div>
            ) : (
              <section className="rounded-3xl border border-dashed border-slate-200 bg-white p-12 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <Radio className="mx-auto text-slate-400 animate-pulse" size={44} />
                <h3 className="mt-4 text-xl font-black text-slate-900 dark:text-white">
                  بانتظار طرح السؤال من المعلم
                </h3>
                <p className="mt-2 text-xs font-bold text-slate-500">
                  أنت متصل بالقاعة بنجاح. ستظهر الأسئلة أو السبورة الذكية فور نشرها.
                </p>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
