import { useEffect, useState } from 'react';
import { contentClient } from '../../../content/api/content-client';
import type { TaxonomySkill } from '../../../content/api/content-types';
import { questionBankClient, type CollectionLabel } from '../../../questionbank/api/questionbank-client';
import { directorFilterKey, EMPTY_DIRECTOR_FILTER, type DirectorBankSurface, type DirectorPickerFilter, toggleDirectorSkill } from './directorPickerLogic';

export function useDirectorBankFilters(enabled: boolean, pathId: string, subjectId: string, sectionId: string, surface: DirectorBankSurface) {
  const key = directorFilterKey(pathId, subjectId, sectionId, surface);
  const catalogKey = JSON.stringify([pathId, subjectId, surface]);
  const [filters, setFilters] = useState<Record<string, DirectorPickerFilter>>({});
  const filter = enabled ? filters[key] ?? EMPTY_DIRECTOR_FILTER : EMPTY_DIRECTOR_FILTER;
  const [taxonomy, setTaxonomy] = useState<{ skills: TaxonomySkill[]; error: boolean } | null>(null);
  const [catalog, setCatalog] = useState<{ key: string; banks: CollectionLabel[]; error: boolean } | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    contentClient.taxonomyFull(controller.signal)
      .then(result => { if (!controller.signal.aborted) setTaxonomy({ skills: result.skills || [], error: false }); })
      .catch(() => { if (!controller.signal.aborted) setTaxonomy({ skills: [], error: true }); });
    return () => controller.abort();
  }, [enabled, retry]);
  useEffect(() => {
    if (!enabled || !pathId || !subjectId) return;
    const controller = new AbortController();
    questionBankClient.collectionCatalog(pathId, subjectId, surface, controller.signal)
      .then(result => { if (!controller.signal.aborted) setCatalog({ key: catalogKey, banks: result.items || [], error: false }); })
      .catch(() => { if (!controller.signal.aborted) setCatalog({ key: catalogKey, banks: [], error: true }); });
    return () => controller.abort();
  }, [enabled, pathId, subjectId, surface, catalogKey, retry]);
  const update = (change: (previous: DirectorPickerFilter) => DirectorPickerFilter) => {
    setFilters(previous => ({ ...previous, [key]: change(previous[key] ?? EMPTY_DIRECTOR_FILTER) }));
  };
  return {
    filter,
    skills: taxonomy?.skills.filter(skill => skill.subjectId === subjectId) || [],
    skillsLoading: enabled && !taxonomy,
    skillsError: taxonomy?.error ?? false,
    banks: catalog?.key === catalogKey ? catalog.banks : [],
    banksLoading: enabled && Boolean(pathId && subjectId) && catalog?.key !== catalogKey,
    banksError: catalog?.key === catalogKey && catalog.error,
    retry: () => { setTaxonomy(null);setCatalog(null);setRetry(value => value + 1); },
    setBank: (collectionId: string) => update(previous => ({ ...previous, collectionId })),
    setDifficulty: (difficulty: DirectorPickerFilter['difficulty']) => update(previous => ({ ...previous, difficulty })),
    toggleSkill: (id: string) => update(previous => ({ ...previous, skillIds: toggleDirectorSkill(previous.skillIds, id) })),
    clear: () => update(() => EMPTY_DIRECTOR_FILTER),
  };
}
