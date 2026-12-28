import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { assessmentPlacementClient } from '../../assessment/api/assessment-placement-client';
import type { LearnerAssessmentPlacement } from '../../assessment/api/assessment-types';
import { subjectPackagesURL } from '../../commerce/navigation/subjectPackages';
import type { LearningTab } from './learningRouteSelection';

interface UseLearningPlacementsOptions {
  user: { id: string } | null;
  authLoading: boolean;
  getCsrfToken: () => Promise<string>;
  effectivePathId: string;
  effectiveSubjectId: string;
  subjectIsInScope: boolean;
  tab: LearningTab;
  tabAllowed: boolean;
  placementScope: string;
}

export function useLearningPlacements({
  user,
  authLoading,
  getCsrfToken,
  effectivePathId,
  effectiveSubjectId,
  subjectIsInScope,
  tab,
  tabAllowed,
  placementScope,
  bankId,
}: UseLearningPlacementsOptions & { bankId: string }) {
  const navigate = useNavigate();
  const [trainingPlacements, setTrainingPlacements] = useState<LearnerAssessmentPlacement[]>([]);
  const [testPlacements, setTestPlacements] = useState<LearnerAssessmentPlacement[]>([]);
  const [placementsLoading, setPlacementsLoading] = useState(false);
  const [placementsHasMore, setPlacementsHasMore] = useState(false);
  const [placementsError, setPlacementsError] = useState('');
  const [placementsRetry, setPlacementsRetry] = useState(0);
  const [loadedPlacementScope, setLoadedPlacementScope] = useState('');
  const [subjectProgress, setSubjectProgress] = useState<{
    scope: string;
    total: number;
    completed: number;
    error?: string;
  } | null>(null);
  const [progressRetry, setProgressRetry] = useState(0);
  const [startingPlacementId, setStartingPlacementId] = useState('');
  const [startError, setStartError] = useState('');

  const startPlacementRef = useRef('');
  const placementMounted = useRef(true);
  const currentPlacementScope = useRef(placementScope);
  currentPlacementScope.current = placementScope;

  useEffect(() => {
    placementMounted.current = true;
    return () => {
      placementMounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (
      authLoading ||
      !effectivePathId ||
      !effectiveSubjectId ||
      !subjectIsInScope ||
      !tabAllowed ||
      (tab !== 'questions' && tab !== 'exams' && tab !== 'mocks')
    ) {
      setTrainingPlacements([]);
      setTestPlacements([]);
      setPlacementsLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoadedPlacementScope(placementScope);
    setPlacementsLoading(true);
    setPlacementsError('');
    setPlacementsHasMore(false);
    setTrainingPlacements([]);
    setTestPlacements([]);
    setStartError('');
    const slot = tab === 'questions' ? 'training' : 'tests';
    assessmentPlacementClient
      .available(
        {
          slot,
          assessmentKind: tab === 'mocks' ? 'mock' : 'normal',
          pathId: effectivePathId,
          subjectId: effectiveSubjectId,
          collectionId: bankId,
          limit: 50,
        },
        controller.signal,
      )
      .then((res) => {
        if (!controller.signal.aborted) {
          setPlacementsHasMore(res.hasMore);
          if (slot === 'training') setTrainingPlacements(res.items);
          else setTestPlacements(res.items);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPlacementsError('تعذر تحميل التدريبات أو الاختبارات؛ حاول مرة أخرى.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setPlacementsLoading(false);
        }
      });
    return () => controller.abort();
  }, [
    effectivePathId,
    effectiveSubjectId,
    tab,
    tabAllowed,
    placementsRetry,
    authLoading,
    user?.id,
    subjectIsInScope,
    bankId,
    placementScope,
  ]);

  useEffect(() => {
    if (
      authLoading ||
      !user ||
      !effectivePathId ||
      !effectiveSubjectId ||
      !subjectIsInScope ||
      !tabAllowed || tab !== 'questions'
    ) {
      return;
    }
    const controller = new AbortController();
    const scope = placementScope;
    setSubjectProgress(null);
    assessmentPlacementClient
      .subjectProgress(effectivePathId, effectiveSubjectId, 'training', controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (
          !Number.isInteger(result.total) ||
          !Number.isInteger(result.completed) ||
          result.total < 0 ||
          result.completed < 0 ||
          result.completed > result.total
        ) {
          throw new Error('invalid progress');
        }
        setSubjectProgress({ scope, ...result });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSubjectProgress({
            scope,
            total: 0,
            completed: 0,
            error: 'تعذر تحميل تقدم تدريبات المادة.',
          });
        }
      });
    return () => controller.abort();
  }, [
    authLoading,
    user?.id,
    effectivePathId,
    effectiveSubjectId,
    subjectIsInScope,
    tab,
    tabAllowed,
    placementScope,
    progressRetry,
  ]);

  const handleStartPlacement = async (placement: LearnerAssessmentPlacement) => {
    if (authLoading || !tabAllowed || loadedPlacementScope !== placementScope) return;
    if (
      !placement.accessAllowed &&
      (placement.accessReason === 'package_required' || placement.accessReason === 'paid_required')
    ) {
      navigate(
        subjectPackagesURL(
          effectivePathId,
          effectiveSubjectId,
          placement.assessmentKind === 'mock' ? 'mock_exams' : tab === 'questions' ? 'banks' : 'tests',
          window.location.pathname + window.location.search + window.location.hash,
        ),
      );
      return;
    }
    if (!user) {
      navigate(
        `/login?returnTo=${encodeURIComponent(window.location.pathname + window.location.search + window.location.hash)}`,
      );
      return;
    }
    if (
      startPlacementRef.current ||
      !placement.accessAllowed ||
      !placement.canStart ||
      loadedPlacementScope !== placementScope
    ) {
      return;
    }
    const actionScope = placementScope;
    const actionPath = window.location.pathname + window.location.search;
    startPlacementRef.current = placement.placementId;
    setStartingPlacementId(placement.placementId);
    setStartError('');
    try {
      const csrf = await getCsrfToken();
      if (
        !placementMounted.current ||
        currentPlacementScope.current !== actionScope ||
        window.location.pathname + window.location.search !== actionPath
      ) {
        return;
      }
      const k = `assessment-placement-start:${user.id}:${placement.placementId}`;
      let startKey = sessionStorage.getItem(k);
      if (!startKey) {
        startKey = crypto.randomUUID();
        sessionStorage.setItem(k, startKey);
      }
      const res = await assessmentPlacementClient.start(placement.placementId, startKey, csrf);
      if (
        !placementMounted.current ||
        currentPlacementScope.current !== actionScope ||
        window.location.pathname + window.location.search !== actionPath
      ) {
        return;
      }
      if (!res.attempt?.id) throw new Error('تعذر تأكيد بدء التدريب أو الاختبار؛ حاول مرة أخرى.');
      sessionStorage.removeItem(k);
      navigate(`/assessment-attempts/${encodeURIComponent(res.attempt.id)}`);
    } catch (err) {
      if (placementMounted.current && currentPlacementScope.current === actionScope) {
        setStartError(err instanceof Error ? err.message : 'تعذر بدء التدريب أو الاختبار');
      }
    } finally {
      startPlacementRef.current = '';
      if (placementMounted.current) setStartingPlacementId('');
    }
  };

  return {
    trainingPlacements,
    testPlacements,
    placementsLoading,
    placementsHasMore,
    placementsError,
    setPlacementsRetry,
    loadedPlacementScope,
    subjectProgress,
    setProgressRetry,
    startingPlacementId,
    startError,
    handleStartPlacement,
  };
}
