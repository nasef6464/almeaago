import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { useAuth } from '../../auth/state/AuthProvider';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyCore } from '../../content/api/content-types';
import { learningClient, type MasteryGoal, type MasteryGoalHorizon, type MasteryReadiness, type ReviewItem, type ReviewTab, type SkillProgress } from '../api/learning-client';

export function useReviewScope() {
  const [searchParams] = useSearchParams();
  const [taxonomy, setTaxonomy] = useState<TaxonomyCore>({ paths: [], subjects: [] });
  const [pathId, setPathId] = useState(searchParams.get('pathId') || '');
  const [subjectId, setSubjectId] = useState(searchParams.get('subjectId') || '');
  const requestedTab = (searchParams.get('mode') || searchParams.get('tab') || 'saved') as ReviewTab;
  const [tab, setTab] = useState<ReviewTab>(
    requestedTab === 'saved' || requestedTab === 'mistakes' ? requestedTab : 'saved',
  );
  useEffect(() => {
    const controller = new AbortController();
    contentClient.taxonomyCore(controller.signal).then(setTaxonomy).catch(() => {});
    return () => controller.abort();
  }, []);

  const subjects = useMemo(
    () => taxonomy.subjects.filter((subject) => !pathId || subject.pathId === pathId),
    [pathId, taxonomy.subjects],
  );

  useEffect(() => {
    if (
      subjectId &&
      taxonomy.subjects.length > 0 &&
      !subjects.some((subject) => subject.id === subjectId)
    ) {
      setSubjectId('');
    }
  }, [subjectId, subjects, taxonomy.subjects.length]);

  return { searchParams, taxonomy, pathId, setPathId, subjectId, setSubjectId, subjects, tab, setTab };
}

// The caller keys this hook's component by student, path and subject. A late
// save or response therefore cannot populate a different learner's view.
export function useReviewLibrary(scope: ReturnType<typeof useReviewScope>, getCsrfToken: ReturnType<typeof useAuth>['getCsrfToken']) {
  const { pathId, subjectId, tab, taxonomy } = scope;
  const [page, setPage] = useState(1);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextAction, setNextAction] = useState<SkillProgress | null>(null);
  const [progress, setProgress] = useState<SkillProgress[]>([]);
  const [readiness, setReadiness] = useState<MasteryReadiness | null>(null);
  const [goals, setGoals] = useState<MasteryGoal[]>([]);
  const [goalsHasMore, setGoalsHasMore] = useState(false);
  const [goalState, setGoalState] = useState<'loading' | 'failed' | 'loaded'>('loading');
  const [goalSaving, setGoalSaving] = useState('');
  const [busy, setBusy] = useState(Boolean(pathId));
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  const [reviewFailed, setReviewFailed] = useState(false);
  const [metricsFailed, setMetricsFailed] = useState(false);
  const [metricsRetry, setMetricsRetry] = useState(0);
  const [goalsRetry, setGoalsRetry] = useState(0);

  useEffect(() => {
    if (!pathId) return;
    const controller = new AbortController();
    setBusy(true);
    setReviewFailed(false);
    setItems([]);
    setHasMore(false);
    setError('');
    learningClient.reviewLibrary(tab, pathId, subjectId, page, 20, controller.signal)
      .then((review) => {
        if (controller.signal.aborted) return;
        setItems(review.items ?? []);
        setCurrentIndex(0);
        setShowAnswer(false);
        setHasMore(review.hasMore);
      })
      .catch(() => {
        if (!controller.signal.aborted) setReviewFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [page, pathId, reload, subjectId, tab]);

  // Paging through cards does not change the student's learning evidence.
  useEffect(() => {
    if (!pathId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setMetricsFailed(false);
    const failed = () => { if (!signal.aborted) setMetricsFailed(true); };
    learningClient.progress(pathId, subjectId, 1, 8, signal)
      .then(result => { if (!signal.aborted) setProgress(result.items ?? []); }).catch(failed);
    learningClient.nextAction(pathId, subjectId, signal)
      .then(result => { if (!signal.aborted) setNextAction(result.item); }).catch(failed);
    learningClient.readiness(pathId, subjectId, signal)
      .then(result => { if (!signal.aborted) setReadiness(result.readiness); }).catch(failed);
    return () => controller.abort();
  }, [pathId, subjectId, metricsRetry]);

  useEffect(() => {
    if (!pathId) return;
    const controller = new AbortController();
    setGoalState('loading');
    learningClient.goals(pathId, subjectId, 'active', 1, 20, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        setGoals(response.items ?? []);
        setGoalsHasMore(response.hasMore);
        setGoalState('loaded');
      })
      .catch(() => {
        if (!controller.signal.aborted) setGoalState('failed');
      });
    return () => controller.abort();
  }, [pathId, subjectId, goalsRetry]);

  const currentReview = items[currentIndex] || null;
  const canCreateShort = goalState === 'loaded' && !goals.some((goal) => goal.horizon === 'short');
  const canCreateLong = goalState === 'loaded' && !goals.some((goal) => goal.horizon === 'long');

  async function createGoal(horizon: MasteryGoalHorizon) {
    if (!pathId || goalSaving || !(horizon === 'short' ? canCreateShort : canCreateLong)) return;
    setGoalSaving(`create:${horizon}`);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const due = new Date();
      due.setDate(due.getDate() + (horizon === 'short' ? 14 : 60));
      const pathName = taxonomy.paths.find((item) => item.id === pathId)?.name || 'المسار الحالي';
      const response = await learningClient.createGoal(
        {
          pathId,
          subjectId,
          targetType: 'path',
          targetId: pathId,
          title: horizon === 'short'
            ? `هدف قصير لمسار ${pathName}`
            : `إتقان مسار ${pathName}`,
          targetMastery: 90,
          horizon,
          dueDate: due.toISOString().slice(0, 10),
        },
        csrf,
      );
      setGoals((current) => [response.goal, ...current.filter((goal) => goal.id !== response.goal.id)]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إنشاء هدف الإتقان');
    } finally {
      setGoalSaving('');
    }
  }

  async function setGoalStatus(goal: MasteryGoal, status: 'achieved' | 'archived') {
    setGoalSaving(goal.id);
    setError('');
    try {
      const csrf = await getCsrfToken();
      await learningClient.updateGoal(goal, { status }, csrf);
      setGoals((current) => current.filter((item) => item.id !== goal.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تحديث هدف الإتقان');
    } finally {
      setGoalSaving('');
    }
  }

  async function toggleSaved(item: ReviewItem) {
    setSaving(item.card.questionId);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (item.card.savedForReview) {
        await learningClient.unsaveReview(item.card.questionId, csrf);
      } else {
        await learningClient.saveReview(item.card.questionId, csrf);
      }
      setReload((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تحديث الحفظ للمراجعة');
    } finally {
      setSaving('');
    }
  }


  return {
    page, setPage, reviewFailed, metricsFailed, goalState,
    retryReview: () => setReload(value => value + 1),
    retryMetrics: () => setMetricsRetry(value => value + 1),
    retryGoals: () => setGoalsRetry(value => value + 1),
    currentIndex, setCurrentIndex, showAnswer, setShowAnswer,
    items, hasMore, nextAction, progress,
    readiness, goals, goalsHasMore,
    goalSaving, busy, saving, error,
    currentReview, canCreateShort, canCreateLong,
    createGoal, setGoalStatus, toggleSaved,
  };
}
