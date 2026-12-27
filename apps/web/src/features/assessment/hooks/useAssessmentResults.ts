import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { userFacingError } from '../../../shared/api/http';
import { useAuth } from '../../auth/state/AuthProvider';
import { learningClient } from '../../learning/api/learning-client';
import {
  attemptClient,
  type ResultDetail,
  type ResultListItem,
  type ReviewQuestion,
} from '../api/attempt-client';
import {
  matchesReviewFilter,
  type ReviewFilter,
} from '../components/results/reviewQuestionHelpers';
import { formatResultPercent, skillDiagnosticAccuracy, skillEvidenceText, skillNeedsFollowUp } from '../resultSkillEvidence';
import { safeReturnPath } from '../navigation/returnPath';

export function useAssessmentResults(resultAttemptId?: string) {
  const { attemptId: routeAttemptId = '' } = useParams();
  const attemptId = resultAttemptId || routeAttemptId;
  const [searchParams, setSearchParams] = useSearchParams();
  const returnTo = safeReturnPath(searchParams.get('returnTo'));
  const { user, loading: authLoading, getCsrfToken } = useAuth();

  const [history, setHistory] = useState<ResultListItem[]>([]);
  const [detail, setDetail] = useState<ResultDetail | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [selectedQuestionId, setSelectedQuestionId] = useState('');
  const [reviewBoardOpen, setReviewBoardOpen] = useState(false);
  const [fullResult, setFullResult] = useState(false);
  const [summaryStatus, setSummaryStatus] = useState('');
  const reviewOpen = searchParams.get('view') === 'review';
  const historyOpen = searchParams.get('view') === 'history';
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [detailContext, setDetailContext] = useState('');
  const [savedQuestions, setSavedQuestions] = useState<Set<string>>(() => new Set());
  const [savingQuestion, setSavingQuestion] = useState('');
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [activeSmartTeacherQuestion, setActiveSmartTeacherQuestion] =
    useState<ReviewQuestion | null>(null);
  const [activeStepSolverQuestion, setActiveStepSolverQuestion] =
    useState<ReviewQuestion | null>(null);

  const activeContext = `${user?.id ?? ''}:${attemptId}`;
  const activeContextRef = useRef(activeContext);
  const analysisDialog = useRef<HTMLDialogElement>(null);
  activeContextRef.current = activeContext;

  useEffect(() => {
    setSaveError('');
    setSavingQuestion('');
    setSavedQuestions(new Set());
    setFilter('all');
    setSelectedQuestionId('');
    setReviewBoardOpen(false);
    setFullResult(false);
    setSummaryStatus('');
    setActiveSmartTeacherQuestion(null);
    setActiveStepSolverQuestion(null);
  }, [activeContext]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setBusy(false);
      return;
    }
    let active = true;
    setBusy(true);
    setError('');
    setDetail(null);

    const pending = attemptId
      ? attemptClient.review(attemptId).then((response) => {
          if (active) {
            setDetail(response.detail);
            setSavedQuestions(new Set((response.detail.questions || []).filter(q => q.savedForReview).map(q => q.questionId)));
            setDetailContext(activeContext);
          }
        })
      : attemptClient.results(page, 20).then((response) => {
          if (!active) return;
          setHistory(response.items || []);
          setHasMore(response.hasMore);
        });

    pending
      .catch((cause: unknown) => {
        if (active) setError(userFacingError(cause, 'تعذر تحميل النتائج'));
      })
      .finally(() => {
        if (active) setBusy(false);
      });

    return () => {
      active = false;
    };
  }, [activeContext, attemptId, authLoading, page, user]);

  function changeResultView(view: 'review' | 'history' | 'summary') {
    const params = new URLSearchParams(searchParams);
    if (view !== 'summary') params.set('view', view);
    else params.delete('view');
    setFilter('all');
    setSelectedQuestionId('');
    setReviewBoardOpen(false);
    setSearchParams(params, { replace: true });
    window.scrollTo(0, 0);
  }

  function changeReviewView(open: boolean) {
    changeResultView(open ? 'review' : 'summary');
  }

  async function saveForReview(questionId: string) {
    if (detailContext !== activeContext || savedQuestions.has(questionId) || savingQuestion) return;
    const question = detail?.questions?.find(q => q.questionId === questionId);
    if (!question || question.canSaveForReview === false) return;
    const requestContext = activeContextRef.current;
    setSavingQuestion(questionId);
    setSaveError('');
    try {
      const csrf = await getCsrfToken();
      if (activeContextRef.current !== requestContext) return;
      await learningClient.saveReview(questionId, csrf);
      if (activeContextRef.current !== requestContext) return;
      setSavedQuestions(current => new Set([...current, questionId]));
    } catch (cause) {
      if (activeContextRef.current === requestContext) {
        setSaveError(userFacingError(cause, 'تعذر حفظ السؤال للمراجعة'));
      }
    } finally {
      if (activeContextRef.current === requestContext) setSavingQuestion('');
    }
  }

  const filteredQuestions = useMemo(
    () => (detail?.questions || []).filter((question) => matchesReviewFilter(question, filter)),
    [detail, filter],
  );
  const reviewCounts = useMemo(
    () => ({
      all: detail?.questions?.length ?? 0,
      wrong:
        detail?.questions?.filter((question) => matchesReviewFilter(question, 'wrong')).length ?? 0,
      correct:
        detail?.questions?.filter((question) => matchesReviewFilter(question, 'correct')).length ?? 0,
      unanswered:
        detail?.questions?.filter((question) => matchesReviewFilter(question, 'unanswered'))
          .length ?? 0,
    }),
    [detail],
  );
  const selectedIndex = Math.max(
    0,
    filteredQuestions.findIndex((question) => question.questionId === selectedQuestionId),
  );
  const selectedQuestion = filteredQuestions[selectedIndex];
  const displayNumbers = useMemo(
    () => new Map((detail?.questions || []).map((question, index) => [question.questionId, index + 1])),
    [detail],
  );

  const weakestSkill = detail?.skillAnalysis?.complete
    ? detail.skillAnalysis.items.reduce<
        NonNullable<ResultDetail['skillAnalysis']>['items'][number] | undefined
      >(
        (lowest, skill) =>
          skillNeedsFollowUp(skill) && (!lowest || (skillDiagnosticAccuracy(skill) ?? 101) < (skillDiagnosticAccuracy(lowest) ?? 101))
            ? skill
            : lowest,
        undefined,
      )
    : undefined;
  const practiceURL = weakestSkill
    ? `/quiz?${new URLSearchParams({
        mode: 'self',
        evidenceType: 'remediation',
        exactCount: '1',
        pathId: weakestSkill.pathId,
        subjectId: weakestSkill.subjectId,
        skillIds: weakestSkill.skillId,
      })}`
    : '';
  const scoreDescription = detail?.assessmentKind === 'mock'
    ? `نقاط المحاكي ${formatResultPercent(detail.result.score)}% (ليست درجة قياس الرسمية)`
    : `نتيجة الاختبار ${formatResultPercent(detail?.result.score ?? 0)}%`;
  const guardianSummary = detail
    ? weakestSkill
      ? `${scoreDescription}. مهارة للمراجعة من هذه المحاولة: «${weakestSkill.skillName}» (${skillEvidenceText(weakestSkill)}).`
      : `${scoreDescription}.`
    : '';

  async function shareGuardianSummary(share: boolean) {
    try {
      if (share && navigator.share) {
        await navigator.share({ title: 'ملخص نتيجة الاختبار', text: guardianSummary });
        setSummaryStatus('تمت المشاركة');
      } else {
        await navigator.clipboard.writeText(guardianSummary);
        setSummaryStatus('تم النسخ');
      }
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
        setSummaryStatus('تعذر مشاركة الملخص');
      }
    }
  }

  return {
    attemptId,
    returnTo,
    user,
    authLoading,
    history,
    detail,
    page,
    setPage,
    hasMore,
    filter,
    setFilter,
    selectedQuestionId,
    setSelectedQuestionId,
    reviewBoardOpen,
    setReviewBoardOpen,
    fullResult,
    setFullResult,
    summaryStatus,
    reviewOpen,
    historyOpen,
    busy,
    error,
    saveError,
    detailContext,
    activeContext,
    savedQuestions,
    savingQuestion,
    zoomImageUrl,
    setZoomImageUrl,
    activeSmartTeacherQuestion,
    setActiveSmartTeacherQuestion,
    activeStepSolverQuestion,
    setActiveStepSolverQuestion,
    analysisDialog,
    changeResultView,
    changeReviewView,
    saveForReview,
    filteredQuestions,
    reviewCounts,
    selectedIndex,
    selectedQuestion,
    displayNumbers,
    weakestSkill,
    practiceURL,
    guardianSummary,
    shareGuardianSummary,
  };
}
