import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { useAuth } from '../../auth/state/AuthProvider';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyCore } from '../../content/api/content-types';
import { learningClient, type MasteryGoal, type MasteryGoalHorizon, type MasteryReadiness, type ReviewItem, type ReviewTab, type SkillProgress } from '../api/learning-client';

export function useReviewLibrary(auth: ReturnType<typeof useAuth>) {
  const { user, loading: authLoading, getCsrfToken } = auth;
  const [searchParams] = useSearchParams();
  const [taxonomy, setTaxonomy] = useState<TaxonomyCore>({ paths: [], subjects: [] });
  const [pathId, setPathId] = useState(searchParams.get('pathId') || '');
  const [subjectId, setSubjectId] = useState(searchParams.get('subjectId') || '');
  const requestedTab = (searchParams.get('mode') || searchParams.get('tab') || 'saved') as ReviewTab;
  const [tab, setTab] = useState<ReviewTab>(
    requestedTab === 'saved' || requestedTab === 'mistakes' ? requestedTab : 'saved',
  );
  const [page, setPage] = useState(1);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextAction, setNextAction] = useState<SkillProgress | null>(null);
  const [progress, setProgress] = useState<SkillProgress[]>([]);
  const [readiness,setReadiness]=useState<MasteryReadiness|null>(null);
  const [goals, setGoals] = useState<MasteryGoal[]>([]);
  const [goalsHasMore, setGoalsHasMore] = useState(false);
  const [goalsBusy, setGoalsBusy] = useState(false);
  const [goalSaving, setGoalSaving] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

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

  useEffect(() => {
    setPage(1);
  }, [pathId, subjectId, tab]);

  useEffect(() => {
    if (authLoading || !user || !user.roles.includes('student') || !pathId) {
      setItems([]);
      setProgress([]);
      setNextAction(null);
      setReadiness(null);
      setHasMore(false);
      return;
    }
    const controller = new AbortController();
    setBusy(true);
    setNextAction(null);
    setError('');
    Promise.all([
      learningClient.reviewLibrary(tab, pathId, subjectId, page, 20, controller.signal),
      learningClient.progress(pathId, subjectId, 1, 8, controller.signal),
      learningClient.nextAction(pathId, subjectId, controller.signal),
      learningClient.readiness(pathId,subjectId,controller.signal),
    ])
      .then(([review, mastery, action,ready]) => {
        if (controller.signal.aborted) return;
        setItems(review.items ?? []);
        setCurrentIndex(0);
        setShowAnswer(false);
        setHasMore(review.hasMore);
        setProgress(mastery.items ?? []);
        setNextAction(action.item);
        setReadiness(ready.readiness);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'تعذر تحميل مكتبة المراجعة');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [authLoading, page, pathId, reload, subjectId, tab, user]);

  useEffect(() => {
    if (authLoading || !user || !user.roles.includes('student') || !pathId) {
      setGoals([]);
      setGoalsHasMore(false);
      setGoalsBusy(false);
      return;
    }
    const controller = new AbortController();
    setGoalsBusy(true);
    learningClient
      .goals(pathId, subjectId, 'active', 1, 20, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        setGoals(response.items ?? []);
        setGoalsHasMore(response.hasMore);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'تعذر تحميل أهداف الإتقان');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setGoalsBusy(false);
      });
    return () => controller.abort();
  }, [authLoading, pathId, subjectId, user]);

  const currentReview = items[currentIndex] || null;
  const canCreateShort = pathId !== '' && !goals.some((goal) => goal.horizon === 'short');
  const canCreateLong = pathId !== '' && !goals.some((goal) => goal.horizon === 'long');

  async function createGoal(horizon: MasteryGoalHorizon) {
    if (!pathId || goalSaving) return;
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
    user, authLoading, searchParams, taxonomy,
    pathId, setPathId, subjectId, setSubjectId,
    tab, setTab, page, setPage,
    currentIndex, setCurrentIndex, showAnswer, setShowAnswer,
    items, hasMore, nextAction, progress,
    readiness, goals, goalsHasMore, goalsBusy,
    goalSaving, busy, saving, error,
    subjects, currentReview, canCreateShort, canCreateLong,
    createGoal, setGoalStatus, toggleSaved,
  };
}
