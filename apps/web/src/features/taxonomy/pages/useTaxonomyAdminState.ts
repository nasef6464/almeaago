import { useCallback, useEffect, useMemo, useState } from 'react';

import { useAuth } from '../../auth/state/AuthProvider';
import {
  taxonomyAdminClient,
  type AdminTaxonomyBootstrap,
  type AdminTaxonomyPath,
} from '../api/taxonomy-admin-client';
import { commerceClient } from '../../commerce/api/commerce-client';
import type { CommerceProduct } from '../../commerce/api/commerce-types';
import { contentClient } from '../../content/api/content-client';
import type { CourseSummary, LibrarySummary } from '../../content/api/content-types';
import { assessmentClient } from '../../assessment/api/assessment-client';
import type { AssessmentSummary } from '../../assessment/api/assessment-types';
import {
  type PathsManagerPathTab,
  type PathsManagerSubjectTab,
  replacePathsManagerUrlState,
  resolvePathsManagerUrlState,
} from '../components/pathsManagerUrlState';
import { buildPathReadinessSummary } from '../components/pathReadiness';
import { useTaxonomyEntityModals } from './taxonomy-admin/useTaxonomyEntityModals';
import { useTaxonomyFoundationWorkspace } from './taxonomy-admin/useTaxonomyFoundationWorkspace';
import { useTaxonomyLinkedResources } from './taxonomy-admin/useTaxonomyLinkedResources';
import { useTaxonomyStatusActions } from './taxonomy-admin/useTaxonomyStatusActions';

const EMPTY: AdminTaxonomyBootstrap = { paths: [], levels: [], subjects: [], skills: [] };

export function useTaxonomyAdminState() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();

  // Keep the first 10 useState declarations in order for parity SSR fixtures.
  const [data, setData] = useState<AdminTaxonomyBootstrap>(EMPTY);
  const [busy, setBusy] = useState(true);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);

  const initialUrlState = resolvePathsManagerUrlState();
  const [selectedPathId, setSelectedPathId] = useState<string | null>(initialUrlState.selectedPathId);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(initialUrlState.selectedSubjectId);
  const [pathTab, setPathTab] = useState<PathsManagerPathTab>(initialUrlState.pathTab);
  const [subjectTab, setSubjectTab] = useState<PathsManagerSubjectTab>(initialUrlState.subjectTab);

  // Additional data for readiness & tabs
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [packages, setPackages] = useState<CommerceProduct[]>([]);
  const [assessments, setAssessments] = useState<AssessmentSummary[]>([]);
  const [libraryItems, setLibraryItems] = useState<LibrarySummary[]>([]);

  // Search & Filter State
  const [pathSearch, setPathSearch] = useState('');
  const [pathStatusFilter, setPathStatusFilter] = useState<'all' | 'active' | 'inactive' | 'archived'>('all');
  const [subjectSearch, setSubjectSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [skillSearch, setSkillSearch] = useState('');
  const [skillKindFilter, setSkillKindFilter] = useState<'all' | 'main' | 'sub'>('all');

  const isAdmin = user?.roles.includes('admin') ?? false;

  useEffect(() => {
    replacePathsManagerUrlState({ selectedPathId, selectedSubjectId, pathTab, subjectTab });
  }, [pathTab, selectedPathId, selectedSubjectId, subjectTab]);

  useEffect(() => {
    if (authLoading || !user || !isAdmin) return;
    const c = new AbortController();
    setBusy(true);
    setError('');

    Promise.all([
      taxonomyAdminClient.bootstrap(c.signal),
      contentClient.courses({ limit: 100 }, c.signal).catch(() => ({ items: [] as CourseSummary[], page: 1, limit: 100, hasMore: false })),
      commerceClient.products(1, 100, 'package', '', c.signal).catch(() => ({ items: [] as CommerceProduct[], page: 1, limit: 100, hasMore: false })),
      assessmentClient.list({ limit: 100 }, c.signal).catch(() => ({ items: [] as AssessmentSummary[], page: 1, limit: 100, hasMore: false })),
      contentClient.library({ limit: 100 }, c.signal).catch(() => ({ items: [] as LibrarySummary[], page: 1, limit: 100, hasMore: false })),
    ])
      .then(([nextTaxonomy, coursesRes, commerceRes, assessmentsRes, libraryRes]) => {
        setData(nextTaxonomy);
        setCourses(coursesRes.items || []);
        setPackages(commerceRes.items || []);
        setAssessments(assessmentsRes.items || []);
        setLibraryItems(libraryRes.items || []);
        setSelectedPathId((current) => {
          if (current && nextTaxonomy.paths.some((x: AdminTaxonomyPath) => x.id === current)) return current;
          return nextTaxonomy.paths[0]?.id || null;
        });
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'تعذر تحميل التصنيف');
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });

    return () => c.abort();
  }, [authLoading, isAdmin, reload, user]);

  const selectedPath = useMemo(() => data.paths.find((x) => x.id === selectedPathId) || null, [data.paths, selectedPathId]);
  const levels = useMemo(() => data.levels.filter((x) => x.pathId === selectedPathId), [data.levels, selectedPathId]);
  const subjects = useMemo(() => data.subjects.filter((x) => x.pathId === selectedPathId), [data.subjects, selectedPathId]);
  const selectedSubject = useMemo(() => subjects.find((x) => x.id === selectedSubjectId) || null, [subjects, selectedSubjectId]);
  const subjectSkills = useMemo(() => data.skills.filter((x) => x.subjectId === selectedSubjectId), [data.skills, selectedSubjectId]);

  const filteredPaths = useMemo(() => {
    const q = pathSearch.trim().toLowerCase();
    return data.paths.filter((p) =>
      (!q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)) &&
      (pathStatusFilter === 'all' || p.status === pathStatusFilter)
    );
  }, [data.paths, pathSearch, pathStatusFilter]);

  const filteredSubjects = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();
    return subjects.filter((s) =>
      (!q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)) &&
      (levelFilter === 'all' || (levelFilter === 'none' ? !s.levelId : s.levelId === levelFilter))
    );
  }, [subjects, subjectSearch, levelFilter]);

  const filteredSkills = useMemo(() => {
    const q = skillSearch.trim().toLowerCase();
    return subjectSkills.filter((sk) =>
      (!q || sk.name.toLowerCase().includes(q) || sk.code.toLowerCase().includes(q)) &&
      (skillKindFilter === 'all' || sk.kind === skillKindFilter)
    );
  }, [subjectSkills, skillSearch, skillKindFilter]);

  const readinessSummary = useMemo(
    () => (selectedPath ? buildPathReadinessSummary({ pathId: selectedPath.id, subjects, courses }) : null),
    [courses, selectedPath, subjects]
  );

  const run = useCallback(async (key: string, action: (csrf: string) => Promise<void>, success: string) => {
    setPending(key);
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      await action(csrf);
      setNotice(success);
      setReload((x) => x + 1);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تنفيذ عملية التصنيف');
      return false;
    } finally {
      setPending('');
    }
  }, [getCsrfToken]);

  const entityModals = useTaxonomyEntityModals({
    pathsCount: data.paths.length,
    levels,
    subjectsCount: subjects.length,
    subjectSkillsCount: subjectSkills.length,
    selectedPath,
    selectedSubject,
    run,
    setError,
  });

  const foundation = useTaxonomyFoundationWorkspace({
    selectedPathId,
    selectedSubjectId,
    subjectTab,
  });

  const linkedResources = useTaxonomyLinkedResources({
    selectedPath,
    selectedSubject,
    userId: user?.id || '',
    getCsrfToken,
    run,
    setBusy,
    setError,
    setNotice,
    setReload,
  });

  const statusActions = useTaxonomyStatusActions({
    selectedPathId,
    run,
    setError,
    setNotice,
    setSelectedSubjectId,
  });

  return {
    data, setData, busy, setBusy, pending, setPending, error, setError, notice, setNotice, reload, setReload,
    selectedPathId, setSelectedPathId, selectedSubjectId, setSelectedSubjectId, pathTab, setPathTab, subjectTab, setSubjectTab,
    courses, setCourses, packages, setPackages, assessments, setAssessments, libraryItems, setLibraryItems,
    pathSearch, setPathSearch, pathStatusFilter, setPathStatusFilter,
    subjectSearch, setSubjectSearch, levelFilter, setLevelFilter,
    skillSearch, setSkillSearch, skillKindFilter, setSkillKindFilter,
    ...entityModals,
    ...foundation,
    ...linkedResources,
    ...statusActions,
    initialUrlState, isAdmin, selectedPath, levels, subjects, selectedSubject, subjectSkills,
    filteredPaths, filteredSubjects, filteredSkills, readinessSummary,
    run, user, authLoading, getCsrfToken,
  };
}
