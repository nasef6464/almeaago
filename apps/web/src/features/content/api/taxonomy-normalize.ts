import type { TaxonomyCore, TaxonomyFull } from './content-types';

// A partial bootstrap payload (older cached response, phase mismatch, or a
// test double) must degrade to empty lists, never crash every screen that
// filters paths/subjects/skills. Normalize once at the client boundary,
// instead of guarding each consumer.
export function normalizeTaxonomyCore(value: TaxonomyCore): TaxonomyCore {
  return {
    paths: Array.isArray(value?.paths) ? value.paths : [],
    levels: Array.isArray(value?.levels) ? value.levels : [],
    subjects: Array.isArray(value?.subjects) ? value.subjects : [],
  };
}

export function normalizeTaxonomyFull(value: TaxonomyFull): TaxonomyFull {
  return {
    ...normalizeTaxonomyCore(value),
    sections: Array.isArray(value?.sections) ? value.sections : [],
    skills: Array.isArray(value?.skills) ? value.skills : [],
  };
}
