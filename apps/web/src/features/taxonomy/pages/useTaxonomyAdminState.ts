import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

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
import { readScopedPages } from '../components/readScopedPages';
import { buildPathReadinessSummary } from '../components/pathReadiness';
import { useTaxonomyEntityModals } from './taxonomy-admin/useTaxonomyEntityModals';
import { useTaxonomyFoundationWorkspace } from './taxonomy-admin/useTaxonomyFoundationWorkspace';
import { useTaxonomyLinkedResources } from './taxonomy-admin/useTaxonomyLinkedResources';
import { useTaxonomyStatusActions } from './taxonomy-admin/useTaxonomyStatusActions';
import type { TaxonomyPathSettingKey, TaxonomyRunOptions } from './taxonomy-admin/taxonomyStatusActionExecutor';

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

  // The four inventories are committed together for the exact account/path/reload.
  const [resourceState, setResourceState] = useState<{ key:string; courses:CourseSummary[]; packages:CommerceProduct[]; assessments:AssessmentSummary[]; libraryItems:LibrarySummary[]; errors:{courses:string;packages:string;assessments:string;library:string} } | null>(null);

  // Search & Filter State
  const [pathSearch, setPathSearch] = useState('');
  const [pathStatusFilter, setPathStatusFilter] = useState<'all' | 'active' | 'inactive' | 'archived'>('all');
  const [subjectSearch, setSubjectSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [skillSearch, setSkillSearch] = useState('');
  const [skillKindFilter, setSkillKindFilter] = useState<'all' | 'main' | 'sub'>('all');

  const isAdmin = user?.roles.includes('admin') ?? false;
  const actorKey = isAdmin ? user?.id || user?.email || '' : '';
  const mutationScope = useRef({actor:actorKey});
  if (mutationScope.current.actor !== actorKey) mutationScope.current = {actor:actorKey};
  const mounted = useRef(true);
  const mutationInFlight = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);


  useEffect(() => {
    replacePathsManagerUrlState({ selectedPathId, selectedSubjectId, pathTab, subjectTab });
  }, [pathTab, selectedPathId, selectedSubjectId, subjectTab]);

  useEffect(() => {
    if (authLoading || !user || !isAdmin) return;
    const c = new AbortController();
    setBusy(true);
    setError('');

    taxonomyAdminClient.bootstrap(c.signal)
      .then((nextTaxonomy) => {
        if (c.signal.aborted) return;
        setData(nextTaxonomy);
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

  const resourceScope=JSON.stringify([user?.id || '', selectedPathId, reload]);
  const resourceGeneration=useRef({scope:resourceScope,n:0});
  if(resourceGeneration.current.scope!==resourceScope)resourceGeneration.current={scope:resourceScope,n:resourceGeneration.current.n+1};
  const resourceKey=JSON.stringify([resourceScope,resourceGeneration.current.n]);
  const scopedResources = resourceState?.key === resourceKey ? resourceState : null;
  const resourcesLoading = Boolean(selectedPathId && isAdmin && !scopedResources);
  const resourceErrors=scopedResources?.errors;
  const resourceError = resourceErrors ? Object.values(resourceErrors).filter(Boolean).join('، ') : '';
  const courses = scopedResources?.courses || [];
  const packages = scopedResources?.packages || [];
  const assessments = scopedResources?.assessments || [];
  const libraryItems = scopedResources?.libraryItems || [];
  useEffect(() => {
    if (authLoading || !user?.id || !isAdmin || !selectedPathId) return;
    const c = new AbortController();
    const pathId = selectedPathId;
    setResourceState(null);
    const exact = <T extends {pathId:string}>(rows:T[]) => {
      if(rows.some(row=>row.pathId!==pathId))throw new Error('النتائج خارج المسار المحدد.');
      return rows;
    };
    Promise.allSettled([
      readScopedPages(page => contentClient.courses({pathId, page, limit:100},c.signal),c.signal).then(exact),
      readScopedPages(page => commerceClient.products(page,100,'package','',c.signal,pathId),c.signal),
      readScopedPages(page => assessmentClient.list({pathId,page,limit:100},c.signal),c.signal).then(exact),
      readScopedPages(page => contentClient.library({pathId,page,limit:100},c.signal),c.signal).then(exact),
    ]).then(([courses, packages, assessments, library]) => {
      if (c.signal.aborted) return;
      const items=<T,>(result:PromiseSettledResult<T[]>):T[]=>result.status==='fulfilled'?result.value:[];
      const error=(result:PromiseSettledResult<unknown>,label:string)=>result.status==='rejected'?`تعذر تحميل ${label}`:'';
      setResourceState({key:resourceKey,courses:items(courses),packages:items(packages),assessments:items(assessments),libraryItems:items(library),errors:{courses:error(courses,'الدورات'),packages:error(packages,'الباقات'),assessments:error(assessments,'الاختبارات'),library:error(library,'المكتبة')}});
    });
    return () => c.abort();
  }, [authLoading,isAdmin,user?.id,selectedPathId,resourceKey]);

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
    () => (selectedPath && scopedResources && !resourceError ? buildPathReadinessSummary({ pathId: selectedPath.id, subjects, courses, packages, quizzes:assessments, libraryItems }) : null),
    [courses, packages, assessments, libraryItems, selectedPath, subjects, scopedResources, resourceError]
  );

  const run = useCallback(async (key: string, action: (csrf: string) => Promise<void>, success: string, options?: TaxonomyRunOptions) => {
    const scope = mutationScope.current;
    if (!mounted.current || !scope.actor || mutationInFlight.current) return false;
    mutationInFlight.current = true;
    const current = () => mounted.current && mutationScope.current === scope;
    setPending(key);
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      if (!current()) return false;
      await action(csrf);
      if (!current()) return false;
      options?.onConfirmed?.();
      setNotice(success);
      if (options?.refresh !== false) {
        // Do not re-enable controls from a stale bootstrap before the reload.
        setBusy(true);
        setReload((x) => x + 1);
      }
      return true;
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : 'تعذر تنفيذ عملية التصنيف');
      return false;
    } finally {
      mutationInFlight.current = false;
      if (mounted.current) setPending('');
    }
  }, [getCsrfToken]);

  const applyPathSetting = useCallback((pathId: string, key: TaxonomyPathSettingKey, value: boolean) => {
    setData(previous => ({
      ...previous,
      // The server merge only wrote this top-level presentation flag. Preserve
      // all other settings, including unrelated nested legacy settings.
      paths: previous.paths.map(path => path.id === pathId ? {...path,[key]:value} : path),
    }));
  }, []);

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
    subjects,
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
    applyPathSetting,
    run,
    setError,
    setNotice,
    setSelectedSubjectId,
  });

  return {
    data, setData, busy, setBusy, pending, setPending, error, setError, notice, setNotice, reload, setReload,
    selectedPathId, setSelectedPathId, selectedSubjectId, setSelectedSubjectId, pathTab, setPathTab, subjectTab, setSubjectTab,
    courses, packages, assessments, libraryItems, resourcesLoading, resourceError, resourceErrors,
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
