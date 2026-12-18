import { useEffect, useMemo, useState } from 'react';
import type { TaxonomyFull, TrainerScope } from '../../../content/api/content-types';

export type TrainerScopeState = ReturnType<typeof useTrainerScopeState>;

export function useTrainerScopeState() {
  const [trainerScope, setTrainerScope] = useState<TrainerScope | null>(null);

  const [taxonomy, setTaxonomy] = useState<TaxonomyFull | null>(null);

  const scopedPaths = useMemo(() => {
      const all = taxonomy?.paths ?? [];
      if (!trainerScope || trainerScope.pathIds.length === 0) return all;
      const allowed = new Set(trainerScope.pathIds);
      const filtered = all.filter((p) => allowed.has(p.id));
      return filtered.length > 0 ? filtered : all;
    }, [taxonomy?.paths, trainerScope]);

  const [selectedPathId, setSelectedPathId] = useState('');

  const [selectedSubjectId, setSelectedSubjectId] = useState('');

  const scopedSubjects = useMemo(() => {
      const all = (taxonomy?.subjects ?? []).filter((s) => !selectedPathId || s.pathId === selectedPathId);
      if (!trainerScope || trainerScope.subjectIds.length === 0) return all;
      const allowed = new Set(trainerScope.subjectIds);
      const filtered = all.filter((s) => allowed.has(s.id));
      return filtered.length > 0 ? filtered : all;
    }, [taxonomy?.subjects, selectedPathId, trainerScope]);

  const subjectSkills = useMemo(() => {
      return (taxonomy?.skills ?? []).filter(
        (sk) => (!selectedSubjectId || sk.subjectId === selectedSubjectId) && sk.kind === 'main',
      );
    }, [taxonomy?.skills, selectedSubjectId]);

  useEffect(() => {
      if (scopedPaths.length > 0 && !scopedPaths.some((p) => p.id === selectedPathId)) {
        setSelectedPathId(scopedPaths[0].id);
      }
    }, [scopedPaths, selectedPathId]);

  useEffect(() => {
      if (scopedSubjects.length > 0 && !scopedSubjects.some((s) => s.id === selectedSubjectId)) {
        setSelectedSubjectId(scopedSubjects[0].id);
      }
    }, [scopedSubjects, selectedSubjectId]);

  return {
    trainerScope,
    setTrainerScope,
    taxonomy,
    setTaxonomy,
    scopedPaths,
    selectedPathId,
    setSelectedPathId,
    selectedSubjectId,
    setSelectedSubjectId,
    scopedSubjects,
    subjectSkills,
  };
}
