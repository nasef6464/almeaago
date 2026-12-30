import type { TaxonomyPath } from './api/content-types';

export interface PathIdentity {
  id: string;
  code?: string;
  name?: string;
}

/**
 * The path text the learner presentation rule matches against (code and name
 * together), or undefined when the id is unknown. Surfaces that only hold a
 * path id resolve it here so Qudurat and Tahsili questions keep the same
 * option letters and math direction they have on the attempt screen.
 */
export function pathDescriptorFromTaxonomy(
  paths: readonly PathIdentity[] | null | undefined,
  pathId?: string | null,
): string | undefined {
  const id = (pathId ?? '').trim();
  if (!id || !paths?.length) return undefined;
  const path = paths.find((item) => item.id === id);
  if (!path) return undefined;
  const descriptor = `${path.code ?? ''} ${path.name ?? ''}`.trim();
  return descriptor || undefined;
}

/** Convenience for a taxonomy object as returned by the content API. */
export function pathDescriptorFromPaths(
  paths: readonly TaxonomyPath[] | null | undefined,
  pathId?: string | null,
): string | undefined {
  return pathDescriptorFromTaxonomy(paths, pathId);
}
