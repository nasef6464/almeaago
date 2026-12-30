import { useEffect, useState } from 'react';
import { contentClient } from './api/content-client';
import type { TaxonomyPath } from './api/content-types';
import { pathDescriptorFromTaxonomy } from './pathDescriptor';

/**
 * Resolves a path id to the text the learner presentation rule matches, for
 * screens whose payload carries only the path id (review practice, review
 * library, flashcards). The taxonomy read is deduped by the content client, so
 * several mounted surfaces share one request; a failed read leaves the
 * presentation exactly as stored.
 */
export function usePathDescriptor(pathId?: string | null): string | undefined {
  const id = (pathId ?? '').trim();
  const [paths, setPaths] = useState<TaxonomyPath[] | null>(null);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    contentClient
      .taxonomyCore(controller.signal)
      .then((taxonomy) => {
        if (!controller.signal.aborted) setPaths(taxonomy.paths);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [id]);
  return id ? pathDescriptorFromTaxonomy(paths, id) : undefined;
}
