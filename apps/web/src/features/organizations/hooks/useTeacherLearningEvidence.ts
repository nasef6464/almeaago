import { useEffect, useMemo, useState } from 'react';
import {
  learningEvidenceClient,
  type LearningEvidenceReport,
  type LearningEvidenceStatus,
} from '../../learning/api/learning-client';
import type { TeacherWorkspaceSchool } from '../api/organizations-client';
import type { LearningEvidenceSource } from '../components/teacher/TeacherLearningEvidenceTab';

const EVIDENCE_LIMIT = 30;
const SEARCH_PAUSE_MS = 300;

/**
 * Manages scoped learning evidence filters, pagination, and API fetching for a teacher's selected school.
 */
export function useTeacherLearningEvidence(
  selectedSchool: TeacherWorkspaceSchool | undefined,
  teacherClasses: Array<{ id: string; name: string }>,
  enabled: boolean,
) {
  const [evidenceSource, setEvidenceSource] = useState<LearningEvidenceSource>('school_assessment');
  const [evidenceStatusFilter, setEvidenceStatusFilter] = useState<LearningEvidenceStatus | ''>('');
  const [evidenceClassFilter, setEvidenceClassFilter] = useState<string>('');
  const [evidenceSubjectFilter, setEvidenceSubjectFilter] = useState('');
  const [evidenceSearch, setEvidenceSearch] = useState<string>('');
  const [debouncedSearch,setDebouncedSearch] = useState('');
  const searchPending = evidenceSearch.trim() !== debouncedSearch;
  useEffect(()=>{
    if(!enabled || !searchPending) return;
    const timer=setTimeout(()=>setDebouncedSearch(evidenceSearch.trim()),SEARCH_PAUSE_MS);
    return ()=>clearTimeout(timer);
  },[enabled,evidenceSearch,searchPending]);
  const [evidenceDays, setEvidenceDays] = useState<number>(30);
  const [evidenceResult, setEvidenceReport] = useState<{key:string;report:LearningEvidenceReport}|null>(null);
  const [errorResult,setEvidenceError] = useState<{key:string;message:string}|null>(null);
  const [retry,setRetry] = useState(0);
  const [evidencePagination, setEvidencePagination] = useState({ key: '', page: 1 });

  const evidenceClassId = teacherClasses.some((item) => item.id === evidenceClassFilter) ? evidenceClassFilter : '';

  const evidenceSubjects = useMemo(
    () =>
      Array.from(
        new Map(
          (selectedSchool?.assignments ?? [])
            .filter((item) => item.subjectId && (!evidenceClassId || item.classId === evidenceClassId))
            .map((item) => [item.subjectId, item.subjectName ?? '']),
        ),
      ),
    [selectedSchool, evidenceClassId],
  );

  const evidenceSubjectId = evidenceSubjects.some(([id]) => id === evidenceSubjectFilter)
    ? evidenceSubjectFilter
    : evidenceSubjects[0]?.[0] ?? '';

  const evidenceKey = JSON.stringify([
    selectedSchool?.schoolId,
    evidenceClassId,
    evidenceSubjectId,
    evidenceSource,
    evidenceStatusFilter,
    debouncedSearch,
    evidenceDays,
  ]);

  const evidencePage = evidencePagination.key === evidenceKey ? evidencePagination.page : 1;
  const resultKey = JSON.stringify([evidenceKey,evidencePage]);
  const evidenceReport = enabled && !searchPending && evidenceResult?.key === resultKey ? evidenceResult.report : null;
  const evidenceError = enabled && !searchPending && errorResult?.key === resultKey ? errorResult.message : '';
  const evidenceLoading = Boolean(enabled && selectedSchool?.schoolId && evidenceSubjectId && !evidenceReport && !evidenceError);
  const retryEvidence = ()=>{setEvidenceError(null);setEvidenceReport(null);setRetry(n=>n+1);};

  useEffect(() => {
    if (!enabled || searchPending || !selectedSchool?.schoolId || !evidenceSubjectId) {
      setEvidenceReport(null);
      setEvidenceError(null);
      return;
    }

    const ctrl = new AbortController();
    setEvidenceError(null);
    setEvidenceReport(null);

    learningEvidenceClient
      .get(
        {
          source: evidenceSource,
          schoolId: selectedSchool.schoolId,
          subjectId: evidenceSubjectId,
          classId: evidenceClassId || undefined,
          status: evidenceStatusFilter || undefined,
          search: debouncedSearch || undefined,
          days: evidenceDays,
          page: evidencePage,
          limit: EVIDENCE_LIMIT,
        },
        ctrl.signal,
      )
      .then((res) => {
        if (!ctrl.signal.aborted) {
          setEvidenceReport({key:resultKey,report:res});
        }
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (!ctrl.signal.aborted) {
          setEvidenceReport(null);
          setEvidenceError({key:resultKey,message:err instanceof Error ? err.message : 'تعذر تحميل مؤشرات التعلم والجاهزية'});
        }
      });

    return () => ctrl.abort();
  }, [
    selectedSchool?.schoolId,
    evidenceSource,
    evidenceClassId,
    evidenceSubjectId,
    evidencePage,
    evidenceStatusFilter,
    debouncedSearch,
    evidenceDays,
    resultKey,
    enabled,
    searchPending,
    retry,
  ]);

  return {
    evidenceSource,
    setEvidenceSource,
    evidenceStatusFilter,
    setEvidenceStatusFilter,
    evidenceClassId,
    setEvidenceClassFilter,
    evidenceSubjects,
    evidenceSubjectId,
    setEvidenceSubjectFilter,
    evidenceSearch,
    setEvidenceSearch,
    evidenceDays,
    setEvidenceDays,
    evidenceReport,
    evidenceLoading,
    evidenceError,
    retryEvidence,
    evidencePage,
    setEvidencePage: (nextPage: number) => setEvidencePagination({ key: evidenceKey, page: nextPage }),
  };
}
