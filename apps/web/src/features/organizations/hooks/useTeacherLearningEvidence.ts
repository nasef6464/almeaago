import { useEffect, useMemo, useState } from 'react';
import {
  learningEvidenceClient,
  type LearningEvidenceReport,
  type LearningEvidenceStatus,
} from '../../learning/api/learning-client';
import type { TeacherWorkspaceSchool } from '../api/organizations-client';
import type { LearningEvidenceSource } from '../components/teacher/TeacherLearningEvidenceTab';

const EVIDENCE_LIMIT = 30;

/**
 * Manages scoped learning evidence filters, pagination, and API fetching for a teacher's selected school.
 */
export function useTeacherLearningEvidence(
  selectedSchool: TeacherWorkspaceSchool | undefined,
  teacherClasses: Array<{ id: string; name: string }>,
) {
  const [evidenceSource, setEvidenceSource] = useState<LearningEvidenceSource>('school_assessment');
  const [evidenceStatusFilter, setEvidenceStatusFilter] = useState<LearningEvidenceStatus | ''>('');
  const [evidenceClassFilter, setEvidenceClassFilter] = useState<string>('');
  const [evidenceSubjectFilter, setEvidenceSubjectFilter] = useState('');
  const [evidenceSearch, setEvidenceSearch] = useState<string>('');
  const [evidenceDays, setEvidenceDays] = useState<number>(30);
  const [evidenceResult, setEvidenceReport] = useState<{key:string;report:LearningEvidenceReport}|null>(null);
  const [evidenceLoading, setEvidenceLoading] = useState<boolean>(false);
  const [evidenceError, setEvidenceError] = useState<string>('');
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
    evidenceSearch,
    evidenceDays,
  ]);

  const evidencePage = evidencePagination.key === evidenceKey ? evidencePagination.page : 1;
  const resultKey = JSON.stringify([evidenceKey,evidencePage]);
  const evidenceReport = evidenceResult?.key === resultKey ? evidenceResult.report : null;

  useEffect(() => {
    if (!selectedSchool?.schoolId || !evidenceSubjectId) {
      setEvidenceReport(null);
      setEvidenceError('');
      setEvidenceLoading(false);
      return;
    }

    const ctrl = new AbortController();
    setEvidenceLoading(true);
    setEvidenceError('');
    setEvidenceReport(null);

    learningEvidenceClient
      .get(
        {
          source: evidenceSource,
          schoolId: selectedSchool.schoolId,
          subjectId: evidenceSubjectId,
          classId: evidenceClassId || undefined,
          status: evidenceStatusFilter || undefined,
          search: evidenceSearch || undefined,
          days: evidenceDays,
          page: evidencePage,
          limit: EVIDENCE_LIMIT,
        },
        ctrl.signal,
      )
      .then((res) => {
        if (!ctrl.signal.aborted) {
          setEvidenceReport({key:resultKey,report:res});
          setEvidenceLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (!ctrl.signal.aborted) {
          setEvidenceReport(null);
          setEvidenceError(err instanceof Error ? err.message : 'تعذر تحميل مؤشرات التعلم والجاهزية');
          setEvidenceLoading(false);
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
    evidenceSearch,
    evidenceDays,
    resultKey,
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
    evidencePage,
    setEvidencePage: (nextPage: number) => setEvidencePagination({ key: evidenceKey, page: nextPage }),
  };
}
