import { useEffect, useMemo, useState } from 'react';
import { taxonomyAdminClient, type AdminTaxonomyBootstrap } from '../../taxonomy/api/taxonomy-admin-client';
import { buildFactoryTaxonomyScope } from '../utils/factoryContract';

/** Read the existing authoritative bootstrap once per scoped import entry. */
export function useFactoryImportTaxonomy(pathId?: string, subjectId?: string) {
  const [adminTaxonomy, setAdminTaxonomy] = useState<AdminTaxonomyBootstrap | null>(null);
  useEffect(() => {
    let active = true;
    taxonomyAdminClient.bootstrap()
      .then(bootstrap => { if (active) setAdminTaxonomy(bootstrap); })
      .catch(() => { if (active) setAdminTaxonomy(null); });
    return () => { active = false; };
  }, [pathId, subjectId]);
  const scope = useMemo(() => {
    if (!adminTaxonomy || !pathId || !subjectId) return null;
    try { return buildFactoryTaxonomyScope(adminTaxonomy, pathId, subjectId); }
    catch { return null; }
  }, [adminTaxonomy, pathId, subjectId]);
  return { snapshot: adminTaxonomy?.snapshot ?? '', skills: scope?.skills ?? [] };
}
