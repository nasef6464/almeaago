import { apiFetch } from '../../../../shared/api/http';
import { useEffect, useState, useMemo } from 'react';
import { mapAssessmentSummary, type AssessmentSummaryPayload } from '../supervisorTestsManagerLogic';
import type { SupervisorTestsScope } from './supervisorTestsTypes';
import type { SupervisorUiState } from './useSupervisorUiState';
import type { SupervisorComposeState } from './useSupervisorComposeState';
import type { AssessmentItem } from './supervisorTestsTypes';

export type SupervisorTestsTabFilter = 'all' | 'drill' | 'test' | 'mock';
export type SupervisorTestsScoreFilter = 'all' | 'weak' | 'average' | 'strong';
export type SupervisorTestsStatusFilter = 'all' | 'approved' | 'rejected';

export function isSupervisorTestsScoreFilter(value: string): value is SupervisorTestsScoreFilter {
  return value === 'all' || value === 'weak' || value === 'average' || value === 'strong';
}

export function isSupervisorTestsStatusFilter(value: string): value is SupervisorTestsStatusFilter {
  return value === 'all' || value === 'approved' || value === 'rejected';
}

export type SupervisorTestsDataState = ReturnType<typeof useSupervisorTestsDataState>;

export function useSupervisorTestsDataState(scope: SupervisorTestsScope, ui: SupervisorUiState, compose: SupervisorComposeState) {
  const { schoolId, classes, roleMode } = scope;
  const { reloadTick } = ui;
  const { taxonomyPaths, taxonomySubjects } = compose;

  const [assessments, setAssessments] = useState<AssessmentItem[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState('');

  const [tabFilter, setTabFilter] = useState<SupervisorTestsTabFilter>('all');

  const [pathFilter, setPathFilter] = useState<string>('all');

  const [subjectFilter, setSubjectFilter] = useState<string>('all');

  const [gradeFilter, setGradeFilter] = useState<string>('all');

  const [classFilter, setClassFilter] = useState<string>('all');

  const [scoreFilter, setScoreFilter] = useState<SupervisorTestsScoreFilter>('all');

  const [statusFilter, setStatusFilter] = useState<SupervisorTestsStatusFilter>('all');

  const [searchQuery, setSearchQuery] = useState('');

  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  useEffect(() => {
      if (roleMode === 'teacher' && !schoolId) {
        setAssessments([]);
        setError('');
        setLoading(false);
        return;
      }
      const controller = new AbortController();
      const fetchAssessments = async () => {
        setLoading(true);
        setError('');
        setAssessments([]);
        try {
          const params = new URLSearchParams({ limit: '100' });
          if (roleMode === 'teacher' && schoolId) {
            params.set('ownerSchoolId', schoolId);
          } else if (roleMode !== 'teacher' && schoolId) {
            params.set('schoolId', schoolId);
          }
          const res = await apiFetch(`/api/v1/assessments?${params.toString()}`, {
            credentials: 'include',
            headers: { Accept: 'application/json' },
            signal: controller.signal,
          });
          if (!res.ok) throw new Error('تعذر تحميل قائمة الاختبارات');
          const data = (await res.json()) as { items?: AssessmentSummaryPayload[] };
          if (controller.signal.aborted) return;
          const items: AssessmentItem[] = (data.items || []).map((it) => mapAssessmentSummary(it));
          setAssessments(items);
        } catch (err: unknown) {
          if (controller.signal.aborted) return;
          setAssessments([]);
          setError(err instanceof Error ? err.message : 'تعذر تحميل قائمة الاختبارات');
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      };

      void fetchAssessments();
      return () => controller.abort();
    }, [roleMode, schoolId, reloadTick]);

  const gradeOptions = useMemo(
      () => Array.from(new Set(assessments.map((a) => a.gradeName).filter((g): g is string => Boolean(g)))),
      [assessments],
    );

  const filtered = useMemo(() => {
      return assessments.filter((q) => {
        // 1. Kind / Tab filter
        if (tabFilter === 'mock' && q.kind !== 'mock' && !q.title.includes('محاكي')) return false;
        if (tabFilter === 'drill' && q.kind !== 'drill' && !q.title.includes('تدريب')) return false;
        if (tabFilter === 'test' && q.kind !== 'normal' && !q.title.includes('اختبار') && (q.kind === 'mock' || q.kind === 'drill')) return false;

        // 2. Path filter
        if (pathFilter !== 'all') {
          const selectedPath = taxonomyPaths.find((p) => p.id === pathFilter);
          const matchesId = q.pathId === pathFilter;
          const matchesName = selectedPath
            ? (q.pathName || '').includes(selectedPath.name) || q.title.includes(selectedPath.name)
            : (q.pathName || '').includes(pathFilter) || q.title.includes(pathFilter);
          if (!matchesId && !matchesName) return false;
        }

        // 3. Subject filter
        if (subjectFilter !== 'all') {
          const selectedSubject = taxonomySubjects.find((s) => s.id === subjectFilter);
          const matchesId = q.subjectId === subjectFilter;
          const sName = (q.subjectName || '').toLowerCase();
          const sTitle = q.title.toLowerCase();
          const sf = (selectedSubject?.name || subjectFilter).toLowerCase();
          if (!matchesId && !sName.includes(sf) && !sTitle.includes(sf)) return false;
        }

        // 4. Grade filter
        if (gradeFilter !== 'all') {
          const gName = (q.gradeName || '').toLowerCase();
          const gTitle = q.title.toLowerCase();
          const gf = gradeFilter.toLowerCase();
          if (!gName.includes(gf) && !gTitle.includes(gf)) return false;
        }

        // 5. Class filter
        if (classFilter !== 'all') {
          const targetClass = classes.find((c) => c.id === classFilter);
          const matchById = q.targetGroupIds?.includes(classFilter);
          const matchByName = targetClass && (q.className?.includes(targetClass.name) || q.title.includes(targetClass.name));
          if (!matchById && !matchByName && q.className !== classFilter) return false;
        }

        // 6. Performance Score filter
        const avg = q.stats?.avgScore;
        if (scoreFilter !== 'all' && avg == null) return false;
        const score = avg ?? 0;
        if (scoreFilter === 'weak' && score >= 60) return false;
        if (scoreFilter === 'average' && (score < 60 || score >= 75)) return false;
        if (scoreFilter === 'strong' && score < 75) return false;

        // 7. Workflow Status filter
        if (statusFilter !== 'all' && q.workflowStatus !== statusFilter) return false;

        // 8. Search query
        if (searchQuery.trim()) {
          const query = searchQuery.trim().toLowerCase();
          const matchTitle = q.title.toLowerCase().includes(query);
          const matchCode = q.code.toLowerCase().includes(query);
          const matchSubject = (q.subjectName || '').toLowerCase().includes(query);
          const matchPath = (q.pathName || '').toLowerCase().includes(query);
          const matchClass = (q.className || '').toLowerCase().includes(query);
          const matchGrade = (q.gradeName || '').toLowerCase().includes(query);
          if (!matchTitle && !matchCode && !matchSubject && !matchPath && !matchClass && !matchGrade) return false;
        }

        return true;
      });
    }, [assessments, tabFilter, pathFilter, subjectFilter, gradeFilter, classFilter, scoreFilter, statusFilter, searchQuery, classes, taxonomyPaths, taxonomySubjects]);

  const stats = useMemo(() => ({ total: assessments.length }), [assessments]);

  const resetFilters = () => {
      setTabFilter('all');
      setPathFilter('all');
      setSubjectFilter('all');
      setGradeFilter('all');
      setClassFilter('all');
      setScoreFilter('all');
      setStatusFilter('all');
      setSearchQuery('');
    };

  const hasActiveFilters =
      tabFilter !== 'all' ||
      pathFilter !== 'all' ||
      subjectFilter !== 'all' ||
      gradeFilter !== 'all' ||
      classFilter !== 'all' ||
      scoreFilter !== 'all' ||
      statusFilter !== 'all' ||
      searchQuery.trim() !== '';

  return {
    assessments,
    setAssessments,
    loading,
    setLoading,
    error,
    setError,
    tabFilter,
    setTabFilter,
    pathFilter,
    setPathFilter,
    subjectFilter,
    setSubjectFilter,
    gradeFilter,
    setGradeFilter,
    classFilter,
    setClassFilter,
    scoreFilter,
    setScoreFilter,
    statusFilter,
    setStatusFilter,
    searchQuery,
    setSearchQuery,
    viewMode,
    setViewMode,
    gradeOptions,
    filtered,
    stats,
    resetFilters,
    hasActiveFilters,
  };
}
