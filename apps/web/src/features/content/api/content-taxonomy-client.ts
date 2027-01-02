import type { TaxonomyCore, TaxonomyFull } from './content-types';
import { request } from './content-request';
import { dedupeGet } from './taxonomy-cache';
import { normalizeTaxonomyCore, normalizeTaxonomyFull } from './taxonomy-normalize';

// Taxonomy bootstrap GETs are shared by most screens: coalesce concurrent
// callers and keep a short-lived cache that is invalidated by the
// `almeaa:taxonomy-updated` event after taxonomy admin mutations.
export const taxonomyContentClient = {
  taxonomyCore(signal?: AbortSignal) {
    return dedupeGet<TaxonomyCore>(
      'taxonomy:core',
      ({ signal: sharedSignal }) =>
        request<TaxonomyCore>('/api/v1/taxonomy/bootstrap?phase=core', { signal: sharedSignal })
          .then(normalizeTaxonomyCore),
      { signal },
    );
  },

  taxonomyFull(signal?: AbortSignal) {
    return dedupeGet<TaxonomyFull>(
      'taxonomy:full',
      ({ signal: sharedSignal }) =>
        request<TaxonomyFull>('/api/v1/taxonomy/bootstrap?phase=full', { signal: sharedSignal })
          .then(normalizeTaxonomyFull),
      { signal },
    );
  },
};
