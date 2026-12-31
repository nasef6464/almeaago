import { lazy, Suspense } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { RouteErrorBoundary } from '../../../shared/components/RouteErrorBoundary';
import { GoalCoverageCard } from '../../learning/components/GoalCoverageCard';
import { StepSolutionModal } from '../../classroom/components/whiteboard/StepSolutionPlayer';
import { AssessmentPreviousAttempts } from '../components/AssessmentPreviousAttempts';
import { AssessmentResultSummary } from '../components/AssessmentResultSummary';
import { AssessmentSkillAnalysisDialog } from '../components/AssessmentSkillAnalysisDialog';
import { QuestionImageZoomModal } from '../components/QuestionImageZoomModal';
import { AssessmentHistoryView } from '../components/results/AssessmentHistoryView';
import { AssessmentSkillPlanSection } from '../components/results/AssessmentSkillPlanSection';
import { ReviewQuestionCard } from '../components/results/ReviewQuestionCard';
import { hasReviewImage, reviewFilters } from '../components/results/reviewQuestionHelpers';
import { useAssessmentResults } from '../hooks/useAssessmentResults';
import { returnPathLabel } from '../navigation/returnPath';
import { buildSmartTeacherCardQuestion } from '../components/results/smartTeacherCardQuestion';
import { optionLabel, resolveOptionLabelIndex } from '../questionPresentation';

const LazyInteractiveSmartTeacher = lazy(() =>
  import('../../ai/components/InteractiveSmartTeacher').then((m) => ({
    default: m.InteractiveSmartTeacher,
  })),
);

export function AssessmentResultsPage({
  embedded,
  resultAttemptId,
  hideReturnLink,
}: {
  embedded?: boolean;
  resultAttemptId?: string;
  hideReturnLink?: boolean;
} = {}) {
  const vm = useAssessmentResults(resultAttemptId);
  const navigate = useNavigate();

  if (vm.authLoading || vm.busy || (vm.attemptId && vm.detailContext !== vm.activeContext && !vm.error)) {
    return <div className="p-10 text-center font-black">جاري تحميل النتائج...</div>;
  }
  if (!vm.user) {
    return <div className="p-10 text-center font-black text-rose-700">يلزم تسجيل الدخول.</div>;
  }
  if (vm.error) {
    return <div className="p-10 text-center font-black text-rose-700">{vm.error}</div>;
  }

  if (!vm.attemptId) {
    return (
      <AssessmentHistoryView
        embedded={embedded}
        history={vm.history}
        page={vm.page}
        hasMore={vm.hasMore}
        onPrevPage={() => vm.setPage((value) => Math.max(1, value - 1))}
        onNextPage={() => vm.setPage((value) => value + 1)}
      />
    );
  }

  if (!vm.detail) {
    return <main className="p-10 text-center font-black">النتيجة غير متاحة.</main>;
  }

  if (vm.historyOpen && vm.detail.showResultsReport) {
    return (
      <AssessmentPreviousAttempts
        key={vm.activeContext}
        onBack={() => vm.changeResultView('summary')}
      />
    );
  }

  const shouldShowReview = !vm.detail.showResultsReport || vm.reviewOpen;
  const finishReview = () => {
    if (vm.detail?.showResultsReport) vm.changeReviewView(false);
    else navigate((!hideReturnLink && vm.returnTo) || '/assessment-results');
  };
  const analysisPaths = new Set(vm.detail.skillAnalysis?.complete ? vm.detail.skillAnalysis.items.map(skill => skill.pathId) : []);
  const coveragePath = analysisPaths.size === 1 ? analysisPaths.values().next().value : undefined;
  const retryURL =
    vm.detail.canRetryDirect === true && vm.detail.assessmentId && vm.detail.assessmentVersion > 0
      ? `/assessments/${encodeURIComponent(vm.detail.assessmentId)}/start?${new URLSearchParams({ expectedAssessmentVersion: String(vm.detail.assessmentVersion), retryFrom: vm.detail.result.attemptId, ...(vm.returnTo ? { returnTo: vm.returnTo } : {}) })}`
      : '';
  const resultNavigation = (
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      {vm.reviewOpen && vm.detail.showResultsReport ? (
        <button
          type="button"
          onClick={() => vm.changeReviewView(false)}
          aria-label="العودة للملخص"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-slate-200 bg-white text-slate-600"
        >
          <ArrowRight size={20} />
        </button>
      ) : (
        <Link
          to={embedded ? '/assessment-results' : '/dashboard'}
          aria-label={embedded ? 'العودة لسجل النتائج' : 'العودة للوحة الطالب'}
          className="text-gray-500"
        >
          <ArrowRight size={22} />
        </Link>
      )}
      <div>
        <h1 className="text-xl font-bold">
          {vm.reviewOpen && vm.detail.showResultsReport ? 'مراجعة الحلول والأسئلة' : 'نتيجة الاختبار'}
        </h1>
        {vm.reviewOpen && vm.detail.showResultsReport && (
          <h2 className="text-xs font-bold text-slate-500">
            {vm.detail.title} • تفاصيل الإجابات والشرح النموذجي
          </h2>
        )}
      </div>
      {vm.returnTo && !hideReturnLink && (
        <Link
          to={vm.returnTo}
          className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-700"
        >
          {returnPathLabel(vm.returnTo)}
        </Link>
      )}
    </div>
  );

  return (
    <main dir="rtl" className={`mx-auto max-w-5xl space-y-6 px-3 pb-20 pt-5 sm:px-6 ${shouldShowReview ? 'xl:max-w-7xl 2xl:max-w-[90rem]' : ''}`}>
      {shouldShowReview && <header className="border-b border-slate-200/80 pb-2">{resultNavigation}</header>}
      {!vm.detail.showResultsReport ? (
        <section className="rounded-2xl border border-slate-100 bg-white p-5">
          <h2 className="font-black text-gray-900">{vm.detail.title}</h2>
          <p className="mt-2 text-sm font-bold text-gray-600">
            تم تسجيل إكمال الاختبار. تقرير الدرجات التفصيلي غير معروض وفق إعدادات هذا الاختبار.
          </p>
        </section>
      ) : !vm.reviewOpen ? (
        <>
          <AssessmentResultSummary
            detail={vm.detail}
            navigation={resultNavigation}
            full={vm.fullResult}
            onToggleFull={() => vm.setFullResult((current) => !current)}
            onReview={() => vm.changeReviewView(true)}
            onMoreDetails={() => vm.analysisDialog.current?.showModal()}
            onHistory={() => vm.changeResultView('history')}
            practiceURL={vm.practiceURL}
            retryURL={retryURL}
          />
          <AssessmentSkillAnalysisDialog
            key={vm.activeContext}
            detail={vm.detail}
            dialogRef={vm.analysisDialog}
          />
          {vm.user.roles.includes('student') && <GoalCoverageCard pathId={coveragePath} learnerId={vm.user.id} />}
        </>
      ) : null}

      {!shouldShowReview && (
        <AssessmentSkillPlanSection
          detail={vm.detail}
          activeContext={vm.activeContext}
          studentName={vm.user.name}
          fullResult={vm.fullResult}
          weakestSkill={vm.weakestSkill}
          practiceURL={vm.practiceURL}
          guardianSummary={vm.guardianSummary}
          summaryStatus={vm.summaryStatus}
          onReview={() => vm.changeReviewView(true)}
          onShareGuardianSummary={(share) => void vm.shareGuardianSummary(share)}
          onOpenAnalysis={() => vm.analysisDialog.current?.showModal()}
        />
      )}

      {vm.saveError ? <p role="alert" className="text-sm font-bold text-rose-700">{vm.saveError}</p> : null}
      {!vm.detail.allowQuestionReview ? (
        <section className="rounded-2xl border border-amber-100 bg-amber-50 p-5 text-sm font-bold leading-7 text-amber-900">
          مراجعة الأسئلة غير متاحة لهذا الاختبار وفق إعدادات النسخة التي أجريت عليها المحاولة.
        </section>
      ) : shouldShowReview ? (
        <div className="grid items-start gap-6 lg:grid-cols-12">
          <section className="space-y-4 lg:col-span-8" aria-label="السؤال الحالي">
            {!vm.selectedQuestion ? (
              <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm font-bold text-gray-500">
                لا توجد أسئلة في هذا التصنيف.
              </div>
            ) : (
              <ReviewQuestionCard
                key={`${vm.filter}:${vm.selectedQuestion.questionId}:${vm.selectedQuestion.questionVersion}`}
                question={vm.selectedQuestion}
                detail={vm.detail}
                saved={vm.savedQuestions.has(vm.selectedQuestion.questionId)}
                saving={vm.savingQuestion === vm.selectedQuestion.questionId}
                onSave={(questionId) => void vm.saveForReview(questionId)}
                onZoomImage={vm.setZoomImageUrl}
                onOpenSmartTeacher={vm.setActiveSmartTeacherQuestion}
                onOpenStepSolution={vm.setActiveStepSolverQuestion}
                onPrevious={
                  vm.selectedIndex > 0
                    ? () => vm.setSelectedQuestionId(vm.filteredQuestions[vm.selectedIndex - 1].questionId)
                    : undefined
                }
                onNext={() => {
                  const nextQuestion = vm.filteredQuestions[vm.selectedIndex + 1];
                  if (nextQuestion) vm.setSelectedQuestionId(nextQuestion.questionId);
                  else finishReview();
                }}
                isLast={vm.selectedIndex === vm.filteredQuestions.length - 1}
              />
            )}
          </section>
          <aside
            aria-label="لوحة مراجعة الأسئلة"
            className="rounded-2xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-6 lg:col-span-4 lg:rounded-3xl"
          >
            <button
              type="button"
              aria-expanded={vm.reviewBoardOpen}
              onClick={() => vm.setReviewBoardOpen((open) => !open)}
              className="w-full rounded-2xl p-3 text-xs font-black text-slate-900 lg:hidden"
            >
              لوحة الأسئلة · {vm.reviewCounts.all}
            </button>
            <div className={`${vm.reviewBoardOpen ? 'block' : 'hidden'} space-y-4 p-4 lg:block`}>
              <h2 className="hidden text-sm font-black text-slate-900 lg:block">لوحة مراجعة الأسئلة</h2>
              <div className="grid grid-cols-2 gap-2">
                {reviewFilters.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={vm.filter === value}
                    onClick={() => {
                      vm.setFilter(value);
                      vm.setSelectedQuestionId(vm.selectedQuestion?.questionId || '');
                    }}
                    className={`rounded-xl border px-2 py-2 text-xs font-black ${
                      vm.filter === value
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-100 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {label} ({vm.reviewCounts[value]})
                  </button>
                ))}
              </div>
              <div className="grid max-h-56 grid-cols-6 gap-2 overflow-y-auto p-1">
                {vm.filteredQuestions.map((question) => {
                  const number = vm.displayNumbers.get(question.questionId);
                  const current = question.questionId === vm.selectedQuestion?.questionId;
                  const tone = !question.answered
                    ? 'bg-amber-50 text-amber-800'
                    : question.correct
                    ? 'bg-emerald-600 text-white'
                    : 'bg-rose-600 text-white';
                  return (
                    <button
                      key={question.questionId}
                      type="button"
                      aria-label={`سؤال ${number}`}
                      aria-current={current ? 'step' : undefined}
                      onClick={() => vm.setSelectedQuestionId(question.questionId)}
                      className={`h-9 rounded-xl text-xs font-black ${tone} ${
                        current ? 'ring-2 ring-indigo-500 ring-offset-1' : ''
                      }`}
                    >
                      {number}
                    </button>
                  );
                })}
              </div>
              {vm.reviewCounts.wrong > 0 && (
                <Link
                  to="/favorites?tab=mistakes"
                  className="block rounded-2xl border border-rose-200 bg-rose-50 p-2.5 text-center text-xs font-black text-rose-700"
                >
                  تدرب على أخطائك في بنك المراجعة ({vm.reviewCounts.wrong})
                </Link>
              )}
              <button
                type="button"
                onClick={finishReview}
                className="w-full rounded-2xl bg-slate-900 py-3 text-xs font-black text-white"
              >
                {vm.detail.showResultsReport ? 'إنهاء المراجعة والعودة للملخص' : 'إنهاء المراجعة والعودة'}
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {vm.activeStepSolverQuestion ? (
        <StepSolutionModal
          isOpen={Boolean(vm.activeStepSolverQuestion)}
          onClose={() => vm.setActiveStepSolverQuestion(null)}
          questionText={hasReviewImage(vm.activeStepSolverQuestion) ? '' : vm.activeStepSolverQuestion.text}
          explanation={vm.activeStepSolverQuestion.explanation}
          solvingStrategy={vm.activeStepSolverQuestion.solvingStrategy}
        />
      ) : null}

      {vm.activeSmartTeacherQuestion && vm.detail?.showAnswers && vm.detail.showExplanations ? (
        <RouteErrorBoundary
          compact
          title="تعذر تحميل المعلم الذكي"
          resetKeys={[vm.activeSmartTeacherQuestion.questionId]}
          onReset={() => vm.setActiveSmartTeacherQuestion(null)}
        >
          <Suspense
            fallback={
              <div
                role="status"
                dir="rtl"
                className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
              >
                <div className="rounded-2xl bg-white px-6 py-4 text-sm font-black text-slate-800 shadow-xl">
                  جارٍ تحميل المعلم الذكي…
                </div>
              </div>
            }
          >
            <LazyInteractiveSmartTeacher
              isOpen={Boolean(vm.activeSmartTeacherQuestion)}
              onClose={() => vm.setActiveSmartTeacherQuestion(null)}
              displayQuestion={buildSmartTeacherCardQuestion(vm.activeSmartTeacherQuestion, vm.detail.title, vm.detail.showAnswers)}
              questionId={vm.activeSmartTeacherQuestion.questionId}
              questionText={vm.activeSmartTeacherQuestion.text}
              hideQuestionTextFromDisplay={Boolean(
                vm.activeSmartTeacherQuestion.optionsEmbeddedInImage &&
                  hasReviewImage(vm.activeSmartTeacherQuestion),
              )}
              imageUrl={vm.activeSmartTeacherQuestion.imageUrl}
              imageAssetId={vm.activeSmartTeacherQuestion.imageAssetId}
              imageAlt={vm.activeSmartTeacherQuestion.imageAlt}
              explanation={vm.activeSmartTeacherQuestion.explanation}
              solvingStrategy={vm.activeSmartTeacherQuestion.solvingStrategy}
              options={vm.activeSmartTeacherQuestion.options?.map((opt, idx) => ({
                index: opt.index,
                label: optionLabel(
                  resolveOptionLabelIndex(
                    vm.activeSmartTeacherQuestion?.learnerPresentation,
                    opt.index,
                    idx,
                    vm.activeSmartTeacherQuestion?.optionsEmbeddedInImage ?? false,
                  ),
                  vm.activeSmartTeacherQuestion?.learnerPresentation,
                ),
                text: opt.text,
              }))}
              selectedOptionIndex={vm.activeSmartTeacherQuestion.selectedOptionIndex}
              correctOptionIndex={vm.activeSmartTeacherQuestion.correctOptionIndex}
              resultId={vm.detail.result.attemptId}
              context="result_review"
            />
          </Suspense>
        </RouteErrorBoundary>
      ) : null}

      <QuestionImageZoomModal
        imageUrl={vm.zoomImageUrl}
        onClose={() => vm.setZoomImageUrl(null)}
        altText="تكبير صورة المسألة"
      />
    </main>
  );
}
