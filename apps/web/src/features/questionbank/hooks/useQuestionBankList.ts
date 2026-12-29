import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyFull } from '../../content/api/content-types';
import {
  questionBankClient,
  type QuestionFilters,
  type QuestionSummary,
} from '../api/questionbank-client';
import { useQuestionCollections } from '../components/QuestionCollections';
import { defaultQuestionFilters } from '../questionFilters';

const EMPTY_TAXONOMY: TaxonomyFull = { paths: [], subjects: [], skills: [] };

interface UseQuestionBankListOptions {
  authLoading: boolean;
  userId?: string;
  isAdmin: boolean;
  isTeacher: boolean;
  reviewOnly: boolean;
  continuousReview: boolean;
  onRequestFailed: () => void;
}

export function useQuestionBankList({
  authLoading,
  userId,
  isAdmin,
  isTeacher,
  reviewOnly,
  continuousReview,
  onRequestFailed,
}: UseQuestionBankListOptions) {
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedFilters = (params: URLSearchParams): QuestionFilters => ({
    ...defaultQuestionFilters,
    pathId: params.get('pathId')?.trim() || undefined,
    subjectId: params.get('subjectId')?.trim() || undefined,
    search: params.get('search')?.trim() || undefined,
  });
  const linkedKey = (params: URLSearchParams) => JSON.stringify([
    params.get('pathId')?.trim() || '', params.get('subjectId')?.trim() || '',
    params.get('search')?.trim() || '', params.get('skillId')?.trim() || '',
  ]);
  const currentLinkedKey = linkedKey(searchParams);
  const [lastLinkedKey, setLastLinkedKey] = useState(currentLinkedKey);
  const [preservedLinkedKey, setPreservedLinkedKey] = useState<string | null>(null);
  const selectedSkillId = preservedLinkedKey !== null ? '' : searchParams.get('skillId')?.trim() || '';
  const [taxonomy, setTaxonomy] = useState<TaxonomyFull>(EMPTY_TAXONOMY);
  const [filters, setFilters] = useState<QuestionFilters>(() => linkedFilters(searchParams));
  // Reconcile outside URL scope changes before effects derive or issue a request.
  // Clearing a linked skill via the filter bar preserves the newly chosen manual filters.
  if (lastLinkedKey !== currentLinkedKey) {
    setLastLinkedKey(currentLinkedKey);
    if (preservedLinkedKey !== currentLinkedKey) setFilters(linkedFilters(searchParams));
    setPreservedLinkedKey(null);
  }
  function clearLinkedSkill() {
    if (!searchParams.has('skillId')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('skillId');
    setPreservedLinkedKey(linkedKey(next));
    setSearchParams(next, { replace: true });
  }
  const effectiveFilters = useMemo<QuestionFilters>(
    () => ({
      ...filters,
      workflowStatus: reviewOnly ? 'pending_review' : filters.workflowStatus,
      skillIds: selectedSkillId ? [selectedSkillId] : filters.skillIds,
    }),
    [filters, selectedSkillId, reviewOnly],
  );
  const filterScopeKey = JSON.stringify({ ...effectiveFilters, page: 0, limit: 0 });
  const matchingScopeKey = JSON.stringify([filterScopeKey, userId, isAdmin]);
  const [matchingResult, setMatchingResult] = useState<{ scope: string; changed: number } | null>(
    null,
  );
  useEffect(() => setMatchingResult(null), [matchingScopeKey]);

  const [rows, setRows] = useState<QuestionSummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [coverage, setCoverage] = useState({
    questionsTotal: 0,
    approved: 0,
    pendingReview: 0,
    unlinked: 0,
    mainSkillCoverage: 0,
    subSkillCoverage: 0,
  });
  const [pendingReviewInScope, setPendingReviewInScope] = useState<number | null>(null);
  const [busy, setBusy] = useState(true);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  // Retain the legacy bounded teacher table's authorized detail fallback only
  // before the exact scope is chosen. Scoped/continuous rows use one page projection.
  const legacyTeacherTable = !isAdmin && isTeacher && !continuousReview && (!effectiveFilters.pathId || !effectiveFilters.subjectId);
  const requestKey = JSON.stringify([effectiveFilters, reload, userId, isAdmin, legacyTeacherTable]);
  const [confirmedRequest, setConfirmedRequest] = useState('');
  const [failedRequest, setFailedRequest] = useState('');
  const hasCurrentResults = !busy && confirmedRequest === requestKey;
  const currentRequestFailed = !busy && failedRequest === requestKey;

  const [bulkBankId, setBulkBankId] = useState('');
  const [showCollectionManager, setShowCollectionManager] = useState(false);
  const [collectionsVersion, setCollectionsVersion] = useState(0);
  const filterCollections = useQuestionCollections(
    isAdmin ? filters.pathId || '' : '',
    filters.subjectId || '',
    collectionsVersion,
  );

  useEffect(() => {
    const c = new AbortController();
    contentClient
      .taxonomyFull(c.signal)
      .then(setTaxonomy)
      .catch((e) => {
        if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'تعذر تحميل بيانات التصنيف');
      });
    return () => c.abort();
  }, []);

  const tahsiliPath = taxonomy.paths.find(
    (path) => /^(TAH|TAHSILI)$/i.test(path.code) || path.name.trim() === 'التحصيلي',
  );
  const subjects = useMemo(
    () => taxonomy.subjects.filter((s) => !filters.pathId || s.pathId === filters.pathId),
    [taxonomy, filters.pathId],
  );
  const skills = useMemo(() => {
    if (filters.subjectId) {
      return taxonomy.skills.filter((skill) => skill.subjectId === filters.subjectId);
    }
    if (!filters.pathId) return taxonomy.skills;
    const subjectIds = new Set(subjects.map((subject) => subject.id));
    return taxonomy.skills.filter((skill) => subjectIds.has(skill.subjectId));
  }, [taxonomy.skills, subjects, filters.pathId, filters.subjectId]);

  const selectedSkillName = useMemo(() => {
    if (!selectedSkillId) return '';
    return taxonomy.skills.find((s) => s.id === selectedSkillId)?.name || '';
  }, [taxonomy.skills, selectedSkillId]);

  useEffect(() => {
    if (authLoading || (!isAdmin && !isTeacher)) return;
    const c = new AbortController();
    setBusy(true);
    setFailedRequest('');
    setError('');
    Promise.all([
      questionBankClient.list(effectiveFilters, c.signal, isAdmin || Boolean(effectiveFilters.pathId && effectiveFilters.subjectId)),
      questionBankClient.coverage(effectiveFilters, c.signal),
    ])
      .then(async ([page, cov]) => {
        if (c.signal.aborted) return;
        setHasMore(page.hasMore);
        setPendingReviewInScope(cov.pendingReviewInScope ?? (!effectiveFilters.workflowStatus || effectiveFilters.workflowStatus === 'pending_review' ? cov.pendingReview : null));
        setCoverage({
          questionsTotal: cov.questionsTotal,
          approved: cov.approved,
          pendingReview: cov.pendingReview,
          unlinked: cov.unlinked,
          mainSkillCoverage: cov.mainSkillCoverage,
          subSkillCoverage: cov.subSkillCoverage,
        });

        const items = [...page.items];
        if (legacyTeacherTable) {
          // Only the already bounded unscoped legacy table asks staffGet for
          // missing options. Keep its exact version; never blend newer details
          // or reuse a forbidden row's data. No fallback in the new review mode.
          for (let i=0; i<items.length; i+=10) {
            if (c.signal.aborted) return;
            await Promise.all(items.slice(i,i+10).map(async (item,index)=>{
              if (item.options !== undefined) return;
              try {
                const {question} = await questionBankClient.get(item.id,c.signal);
                if (!c.signal.aborted && question.id===item.id && question.currentVersion===item.currentVersion && question.version?.version===item.currentVersion) {
                  items[i+index] = {...item,
                    text:question.version.text || item.text,
                    imageAssetId:question.version.imageAssetId || item.imageAssetId,
                    imageUrl:question.version.imageUrl || item.imageUrl,
                    optionsEmbeddedInImage:question.version.optionsEmbeddedInImage,
                    learnerPresentation:question.learnerPresentation || item.learnerPresentation,
                    options:question.options || item.options,
                  };
                }
              } catch { /* StaffGet enforces assignment/review authority. */ }
            }));
          }
        }
        if (!c.signal.aborted) {
          setRows(items);
          setConfirmedRequest(requestKey);
        }
      })
      .catch((e) => {
        if (c.signal.aborted) return;
        setConfirmedRequest('');
        setFailedRequest(requestKey);
        onRequestFailed();
        setError(e instanceof Error ? e.message : 'تعذر تحميل بنك الأسئلة');
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [authLoading, effectiveFilters, isAdmin, isTeacher, legacyTeacherTable, requestKey]);

  return {
    selectedSkillId,
    clearLinkedSkill,
    taxonomy,
    filters,
    setFilters,
    effectiveFilters,
    filterScopeKey,
    matchingScopeKey,
    matchingResult,
    setMatchingResult,
    rows,
    setRows,
    hasMore,
    coverage,
    pendingReviewInScope,
    busy,
    pending,
    setPending,
    error,
    setError,
    notice,
    setNotice,
    reload,
    setReload,
    hasCurrentResults,
    resultCount: hasCurrentResults
      ? { rowsCount: rows.length, filteredTotal: coverage.questionsTotal, hasMore }
      : null,
    currentRequestFailed,
    bulkBankId,
    setBulkBankId,
    showCollectionManager,
    setShowCollectionManager,
    collectionsVersion,
    setCollectionsVersion,
    filterCollections,
    tahsiliPath,
    subjects,
    skills,
    selectedSkillName,
  };
}
