import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Award, BookOpen, FileCheck, FileText, HelpCircle, Target } from 'lucide-react';
import { useAuth } from '../../auth/state/AuthProvider';
import { contentClient } from '../../content/api/content-client';
import type { LearnerTopicSummary, LearningSpace, TaxonomyCore } from '../../content/api/content-types';
import { useBankCatalog } from '../../questionbank/components/BankFilters';
import {
  resolveCanonicalPath,
  resolveCanonicalSubject,
} from '../../taxonomy/utils/canonicalPathResolver';
import type { TopicContentTab } from '../components/FoundationTopicDialog';
import { parseLearningRoute, subjectsForSelection, isLearningTabVisible, type LearningTab, type SubjectVisibilitySettings } from './learningRouteSelection';
import { useLearnerResourcePages } from './useLearnerResourcePages';
import { useLearningPlacements } from './useLearningPlacements';

export function useLearningSpace() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const { pathId: legacyPathId = '' } = useParams<{ pathId?: string }>();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const selection = parseLearningRoute(legacyPathId, params);
  const { pathId, subjectId, tab } = selection;
  const selectedLevelId = selection.levelId;
  const topicId = tab === 'foundation' ? params.get('topic') || '' : '';
  const contentTab: TopicContentTab = ['lessons', 'quizzes', 'support'].includes(
    params.get('content') || '',
  )
    ? (params.get('content') as TopicContentTab)
    : 'lessons';

  const [taxonomy, setTaxonomy] = useState<TaxonomyCore>({ paths: [], subjects: [] });
  const [space, setSpace] = useState<LearningSpace | null>(null);
  const [requestState, setRequestState] = useState({ key: '', busy: false, error: '' });
  const [retryNonce, setRetryNonce] = useState(0);
  const [deepTopic, setDeepTopic] = useState<{
    key: string;
    topic: LearnerTopicSummary | null;
    error: string;
  } | null>(null);
  const [deepTopicRetry, setDeepTopicRetry] = useState(0);
  const learningRequestRef = useRef<{ key: string; promise: Promise<LearningSpace>; controller: AbortController } | null>(null);
  const [foundationExtra, setFoundationExtra] = useState<{
    scope: string;
    page: number;
    items: LearnerTopicSummary[];
    hasMore: boolean;
    loading: boolean;
    error: string;
  } | null>(null);
  const foundationRequest = useRef<AbortController | null>(null);

  const [foundationFilter, setFoundationFilter] = useState<'all' | 'free' | 'locked'>('all');
  const [trainingFilter, setTrainingFilter] = useState<'all' | 'free' | 'locked'>('all');
  const [bankSelection, setBankSelection] = useState({ key: '', id: '' });

  const resolvedPath = useMemo(
    () => resolveCanonicalPath(pathId, taxonomy.paths),
    [pathId, taxonomy.paths],
  );
  const effectivePathId = resolvedPath?.id || pathId;

  const subjects = useMemo(
    () => subjectsForSelection(taxonomy.subjects, effectivePathId, selectedLevelId),
    [effectivePathId, selectedLevelId, taxonomy.subjects],
  );

  const resolvedSubject = useMemo(
    () => resolveCanonicalSubject(subjectId, subjects, effectivePathId),
    [subjectId, subjects, effectivePathId],
  );
  const effectiveSubjectId = resolvedSubject?.id || subjectId;

  const currentPath = resolvedPath || taxonomy.paths.find((item) => item.id === effectivePathId);
  const currentSubject =
    resolvedSubject || subjects.find((item) => item.id === effectiveSubjectId);
  const subjectIsInScope = subjects.some((item) => item.id === effectiveSubjectId);
  const legacySubjectScreen = Boolean(legacyPathId && currentSubject && subjectIsInScope);
  const currentLevel = taxonomy.levels?.find((level) => level.id === selectedLevelId);
  const subjectSettings = useMemo<SubjectVisibilitySettings>(
    () => ((currentSubject as (typeof currentSubject & { settings?: SubjectVisibilitySettings }) | undefined)?.settings || {}),
    [currentSubject],
  );
  const isTabAllowed = useCallback((tabKey: LearningTab) => isLearningTabVisible(tabKey, subjectSettings), [subjectSettings]);
  const tabAllowed = subjectIsInScope && Boolean(currentSubject) && isTabAllowed(tab);
  const allTabs: Array<[LearningTab, string, typeof BookOpen]> = useMemo(
    () => [
      ['courses', 'الدورات', BookOpen],
      ['foundation', 'التأسيس', Target],
      ['questions', 'التدريب', HelpCircle],
      ['exams', 'الاختبارات', FileCheck],
      ['mocks', 'المحاكيات', Award],
      ['library', 'المكتبة', FileText],
    ],
    [],
  );

  const tabs = useMemo(() => !subjectId || subjectIsInScope ? allTabs.filter(([id]) => isTabAllowed(id)) : [], [allTabs, isTabAllowed, subjectId, subjectIsInScope]);

  const hasVisibleTabs = subjectIsInScope && Boolean(currentSubject) && tabs.length > 0;

  const scopeKey = JSON.stringify([user?.id || '', effectivePathId, effectiveSubjectId]);
  const foundationScope = useRef(scopeKey);
  foundationScope.current = scopeKey;

  useEffect(
    () => () => {
      foundationRequest.current?.abort();
      foundationRequest.current = null;
    },
    [scopeKey],
  );

  const bankKey = `${effectivePathId}:${effectiveSubjectId}:${tab}`;
  const bankID = bankSelection.key === bankKey ? bankSelection.id : '';
  const bankCatalog = useBankCatalog(
    tabAllowed && (tab === 'questions' || tab === 'exams' || tab === 'mocks' || tab === 'library') ? effectivePathId : '',
    effectiveSubjectId,
    tab === 'library' ? 'library' : tab === 'mocks' ? 'mocks' : tab === 'exams' ? 'tests' : 'training',
  );
  const bankPracticeURL = bankID
    ? `/quiz?${new URLSearchParams({
        mode: 'self',
        pathId: effectivePathId,
        subjectId: effectiveSubjectId,
        collectionId: bankID,
      })}`
    : '';
  const placementScope = `${user?.id || ''}:${effectivePathId}:${effectiveSubjectId}:${tab}:${bankID}`;

  const visibleSpace =
    !authLoading && hasVisibleTabs &&
    requestState.key === scopeKey &&
    space?.pathId === effectivePathId &&
    space?.subjectId === effectiveSubjectId
      ? space
      : null;
  const coursePages = useLearnerResourcePages(
    scopeKey,
    effectivePathId,
    effectiveSubjectId,
    'courses',
    visibleSpace?.courses,
  );
  const libraryPages = useLearnerResourcePages(
    scopeKey,
    effectivePathId,
    effectiveSubjectId,
    'library',
    visibleSpace?.library,
    tabAllowed && tab === 'library' ? bankID : '',
  );
  const busy = hasVisibleTabs && requestState.key === scopeKey && requestState.busy;
  const error = hasVisibleTabs && requestState.key === scopeKey ? requestState.error : '';

  const placements = useLearningPlacements({
    user,
    authLoading,
    getCsrfToken,
    effectivePathId,
    effectiveSubjectId,
    subjectIsInScope,
    tab,
    tabAllowed,
    placementScope,
    bankId: bankID,
  });

  const updateQuery = (updates: Record<string, string | null>) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      for (const [key, value] of Object.entries(updates)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    });
  };

  const changePath = (nextPathId: string) => {
    if (legacyPathId) {
      const next = new URLSearchParams();
      next.set('tab', tab === 'foundation' ? 'skills' : tab);
      navigate(nextPathId ? `/category/${encodeURIComponent(nextPathId)}?${next}` : '/learning');
      return;
    }
    updateQuery({
      pathId: nextPathId,
      level: null,
      subjectId: null,
      subject: null,
      topic: null,
      content: null,
    });
  };

  const changeSubject = (nextSubjectId: string) => {
    updateQuery({
      [legacyPathId ? 'subject' : 'subjectId']: nextSubjectId,
      [legacyPathId ? 'subjectId' : 'subject']: null,
      topic: null,
      content: null,
    });
  };

  const changeTab = (nextTab: LearningTab) => {
    updateQuery({
      tab: nextTab === 'foundation' ? 'skills' : nextTab,
      topic: null,
      content: null,
    });
  };

  useEffect(() => {
    const controller = new AbortController();
    contentClient.taxonomyCore(controller.signal).then(setTaxonomy).catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!effectivePathId || !effectiveSubjectId || !subjectIsInScope || !hasVisibleTabs) {
      learningRequestRef.current?.controller.abort();
      learningRequestRef.current = null;
      foundationRequest.current?.abort();
      foundationRequest.current = null;
      setFoundationExtra(null);
      setSpace(null);
      setRequestState({ key: '', busy: false, error: '' });
      return;
    }

    let active = true;
    const requestKey = scopeKey;
    if (learningRequestRef.current?.key !== requestKey) {
      learningRequestRef.current?.controller.abort();
      const controller = new AbortController();
      const promise = contentClient.learningSpace(effectivePathId, effectiveSubjectId, 50, controller.signal);
      learningRequestRef.current = { key: requestKey, promise, controller };
    }
    const request = learningRequestRef.current.promise;
    foundationRequest.current?.abort();
    foundationRequest.current = null;
    setFoundationExtra(null);
    setSpace(null);
    setRequestState({ key: requestKey, busy: true, error: '' });

    request
      .then((nextSpace) => {
        if (!active) return;
        if (nextSpace.pathId !== effectivePathId || nextSpace.subjectId !== effectiveSubjectId) {
          setRequestState({
            key: requestKey,
            busy: false,
            error: 'لا يطابق المحتوى المسار والمادة المحددين.',
          });
          return;
        }
        setSpace(nextSpace);
      })
      .catch((reason) => {
        if (active) {
          setSpace(null);
          setRequestState({
            key: requestKey,
            busy: false,
            error: reason instanceof Error ? reason.message : 'تعذر تحميل مساحة التعلم',
          });
        }
      })
      .finally(() => {
        if (learningRequestRef.current?.promise === request) learningRequestRef.current = null;
        if (active) {
          setRequestState((previous) =>
            previous.key === requestKey ? { ...previous, busy: false } : previous,
          );
        }
      });

    return () => {
      active = false;
    };
  }, [effectivePathId, effectiveSubjectId, subjectIsInScope, retryNonce, authLoading, scopeKey, hasVisibleTabs]);

  useEffect(() => {
    if (currentSubject && tabs.length > 0 && !isTabAllowed(tab)) {
      changeTab(tabs[0][0]);
    }
  }, [currentSubject, tab, tabs, isTabAllowed]);

  const extra = foundationExtra?.scope === scopeKey ? foundationExtra : null;
  const foundationItems = visibleSpace
    ? [...visibleSpace.foundation.items, ...(extra?.items || [])]
    : [];
  const deepTopicKey = JSON.stringify([user?.id || '', effectivePathId, effectiveSubjectId, topicId]);
  const listedTopic = foundationItems.find((item) => item.id === topicId);

  useEffect(() => {
    if (!user || !visibleSpace || !subjectIsInScope || !tabAllowed || !topicId || listedTopic) return;
    const controller = new AbortController();
    setDeepTopic({ key: deepTopicKey, topic: null, error: '' });
    contentClient
      .learnerTopic(topicId, controller.signal)
      .then(({ topic }) => {
        if (controller.signal.aborted) return;
        if (
          topic.id !== topicId ||
          topic.pathId !== effectivePathId ||
          topic.subjectId !== effectiveSubjectId
        ) {
          setDeepTopic({
            key: deepTopicKey,
            topic: null,
            error: 'الموضوع غير متاح في المادة المحددة.',
          });
          return;
        }
        setDeepTopic({ key: deepTopicKey, topic, error: '' });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setDeepTopic({ key: deepTopicKey, topic: null, error: 'تعذر فتح موضوع التأسيس.' });
        }
      });
    return () => controller.abort();
  }, [
    user?.id,
    visibleSpace,
    subjectIsInScope,
    topicId,
    listedTopic,
    deepTopicKey,
    effectivePathId,
    effectiveSubjectId,
    deepTopicRetry,
    tabAllowed,
  ]);

  const selectedTopic = tabAllowed ? (listedTopic || (deepTopic?.key === deepTopicKey ? deepTopic.topic : null)) : null;
  const mainTopics = foundationItems.filter((item) => !item.parentTopicId);
  const foundationHasMore = Boolean(
    visibleSpace && (extra ? extra.hasMore : visibleSpace.foundation.hasMore),
  );

  const loadMoreFoundation = async () => {
    if (
      !visibleSpace ||
      foundationRequest.current ||
      !(extra ? extra.hasMore : visibleSpace.foundation.hasMore)
    ) {
      return;
    }
    const scope = scopeKey;
    const nextPage = (extra?.page || 1) + 1;
    const controller = new AbortController();
    foundationRequest.current = controller;
    setFoundationExtra({
      scope,
      page: extra?.page || 1,
      items: extra?.items || [],
      hasMore: true,
      loading: true,
      error: '',
    });
    try {
      const result = await contentClient.learnerFoundationPage(
        effectivePathId,
        effectiveSubjectId,
        nextPage,
        controller.signal,
      );
      if (controller.signal.aborted || foundationScope.current !== scope) return;
      if (
        result.pathId !== effectivePathId ||
        result.subjectId !== effectiveSubjectId ||
        result.page !== nextPage ||
        !Array.isArray(result.items) ||
        typeof result.hasMore !== 'boolean'
      ) {
        throw new Error('تعذر التحقق من صفحة الموضوعات.');
      }
      const previous = extra?.items || [];
      const known = new Set([...visibleSpace.foundation.items, ...previous].map((item) => item.id));
      const added = result.items.filter((item) => {
        if (!item || typeof item.id !== 'string' || !item.id || known.has(item.id)) return false;
        known.add(item.id);
        return true;
      });
      setFoundationExtra({
        scope,
        page: nextPage,
        items: [...previous, ...added],
        hasMore: result.hasMore,
        loading: false,
        error: '',
      });
    } catch (reason) {
      if (!controller.signal.aborted && foundationScope.current === scope) {
        setFoundationExtra({
          scope,
          page: extra?.page || 1,
          items: extra?.items || [],
          hasMore: true,
          loading: false,
          error: reason instanceof Error ? reason.message : 'تعذر تحميل مزيد من الموضوعات.',
        });
      }
    } finally {
      if (foundationRequest.current === controller) foundationRequest.current = null;
    }
  };

  const assessmentHref = (slot: 'training' | 'tests') => {
    const query = new URLSearchParams();
    if (pathId) query.set('pathId', pathId);
    if (subjectId) query.set('subjectId', subjectId);
    query.set('slot', slot);
    if (slot === 'tests') query.set('assessmentKind', tab === 'mocks' ? 'mock' : 'normal');
    return `/assessments?${query.toString()}`;
  };

  return {
    user,
    authLoading,
    navigate,
    pathId,
    subjectId,
    tab,
    tabAllowed,
    selectedLevelId,
    topicId,
    contentTab,
    taxonomy,
    effectivePathId,
    subjects,
    effectiveSubjectId,
    currentPath,
    currentSubject,
    legacySubjectScreen,
    currentLevel,
    bankKey,
    bankID,
    setBankSelection,
    bankCatalog,
    bankPracticeURL,
    placementScope,
    visibleSpace,
    coursePages,
    libraryPages,
    busy,
    error,
    setRetryNonce,
    deepTopic,
    deepTopicKey,
    setDeepTopicRetry,
    extra,
    foundationItems,
    listedTopic,
    selectedTopic,
    mainTopics,
    foundationFilter,
    setFoundationFilter,
    trainingFilter,
    setTrainingFilter,
    foundationHasMore,
    loadMoreFoundation,
    tabs,
    updateQuery,
    changePath,
    changeSubject,
    changeTab,
    assessmentHref,
    ...placements,
  };
}
