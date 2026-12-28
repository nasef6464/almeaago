import { apiFetch } from '../../../shared/api/http';
import { runTaxonomyMutation } from '../../content/api/taxonomy-cache';
export type TaxonomyStatus = 'active' | 'inactive' | 'archived';

// Known path display settings stay typed; the index signature keeps future or
// stored keys (for example stageSelection: 'optional' from older forms) intact.
export interface PathDisplaySettings {
  stageSelection?: string;
  stageLabel?: string;
  studentTemplate?: string;
  showSubjectCards?: boolean;
  showMockExamCard?: boolean;
  showPackageCard?: boolean;
  [key: string]: unknown;
}

export interface SubjectDisplaySettings {
  showCourses?: boolean;
  showSkills?: boolean;
  lockSkillsForNonSubscribers?: boolean;
  showBanks?: boolean;
  lockBanksForNonSubscribers?: boolean;
  showTests?: boolean;
  showSubjectMocks?: boolean;
  lockTestsForNonSubscribers?: boolean;
  showLibrary?: boolean;
  lockLibraryForNonSubscribers?: boolean;
  [key: string]: unknown;
}

export interface PathDisplayInput {
  showSubjectCards?: boolean;
  showMockExamCard?: boolean;
  showPackageCard?: boolean;
  showInHome?: boolean;
  showInNavbar?: boolean;
  settings?: PathDisplaySettings;
}

export interface SubjectDisplayInput {
  icon?: string;
  color?: string;
}

export interface AdminTaxonomyPath {
  isVisible?: boolean;
  id: string;
  code: string;
  name: string;
  parentPathId?: string;
  description: string;
  sortOrder: number;
  status: TaxonomyStatus;
  color?: string;
  icon?: string;
  iconUrl?: string;
  iconStyle?: string;
  showInHome?: boolean;
  showInNavbar?: boolean;
  showSubjectCards?: boolean;
  showMockExamCard?: boolean;
  showPackageCard?: boolean;
  settings?: PathDisplaySettings;
}

export interface AdminTaxonomyLevel {
  isVisible?: boolean;
  id: string;
  pathId: string;
  code: string;
  name: string;
  sortOrder: number;
  status: TaxonomyStatus;
  icon?: string;
  iconUrl?: string;
}

export interface AdminTaxonomySubject {
  isVisible?: boolean;
  id: string;
  pathId: string;
  levelId?: string;
  code: string;
  name: string;
  sortOrder: number;
  status: TaxonomyStatus;
  color?: string;
  icon?: string;
  iconUrl?: string;
  iconStyle?: string;
  settings?: SubjectDisplaySettings;
}

export interface AdminTaxonomySkill {
  id: string;
  subjectId: string;
  parentSkillId?: string;
  code: string;
  name: string;
  description: string;
  kind: 'main' | 'sub';
  sortOrder: number;
  status: TaxonomyStatus;
}

export interface AdminTaxonomyBootstrap {
  snapshot?: string;
  paths: AdminTaxonomyPath[];
  levels: AdminTaxonomyLevel[];
  subjects: AdminTaxonomySubject[];
  skills: AdminTaxonomySkill[];
}


async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, {
    ...init,
    credentials: 'include',
    headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const message = body !== null && typeof body === 'object' && !Array.isArray(body) &&
      'message' in body && typeof body.message === 'string' && body.message.trim()
      ? body.message : 'تعذر تنفيذ طلب التصنيف';
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

// Every taxonomy write goes through the invalidation runner: the
// `almeaa:taxonomy-updated` event fires only after the server accepted it.
function mutation(path: string, method: 'POST' | 'PATCH', body: unknown, csrf: string) {
  return runTaxonomyMutation(() =>
    request<unknown>(path, { method, headers: { 'X-CSRF-Token': csrf }, body: JSON.stringify(body) }),
  );
}

export interface BulkDeleteResult {
  deletedIds: string[];
  blocked: Array<{ id: string; reason: string }>;
}

export const taxonomyAdminClient = {
  deleteRecord(type: 'path' | 'level' | 'subject' | 'skill' | 'skill_section', id: string, csrf: string) {
    const plural = {
      path: 'paths',
      level: 'levels',
      subject: 'subjects',
      skill: 'skills',
      skill_section: 'skill-sections',
    }[type];
    return runTaxonomyMutation(() => request<{deleted: boolean}>(`/api/v1/taxonomy/admin/${plural}/${encodeURIComponent(id)}`, {
      method: 'DELETE', headers: { 'X-CSRF-Token': csrf },
    }));
  },
  bulkDelete(type: 'path' | 'level' | 'subject' | 'skill' | 'skill_section', ids: string[], csrf: string) {
    return runTaxonomyMutation(() => request<BulkDeleteResult>(`/api/v1/taxonomy/admin/bulk-delete/${encodeURIComponent(type)}`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrf },
      body: JSON.stringify({ ids }),
    }));
  },
  bootstrap(signal?: AbortSignal) {
    return request<AdminTaxonomyBootstrap>('/api/v1/taxonomy/admin/bootstrap', { signal });
  },
  createPath(
    input: {
      code: string;
      name: string;
      parentPathId?: string;
      description?: string;
      sortOrder?: number;
      color?: string;
      icon?: string;
      iconUrl?: string;
      iconStyle?: string;
      showInHome?: boolean;
      showInNavbar?: boolean;
      showSubjectCards?: boolean;
      showMockExamCard?: boolean;
      showPackageCard?: boolean;
      settings?: PathDisplaySettings;
    },
    csrf: string
  ) {
    return mutation('/api/v1/taxonomy/admin/paths', 'POST', input, csrf);
  },
  updatePath(
    id: string,
    input: Partial<{
      isVisible: boolean;
      name: string;
      parentPathId: string;
      description: string;
      sortOrder: number;
      status: TaxonomyStatus;
      color: string;
      icon: string;
      iconUrl: string;
      iconStyle: string;
      showInHome: boolean;
      showInNavbar: boolean;
      showSubjectCards: boolean;
      showMockExamCard: boolean;
      showPackageCard: boolean;
      settings: PathDisplaySettings;
    }>,
    csrf: string
  ) {
    return mutation(`/api/v1/taxonomy/admin/paths/${encodeURIComponent(id)}`, 'PATCH', input, csrf);
  },
  createLevel(
    input: {
      pathId: string;
      code: string;
      name: string;
      sortOrder?: number;
      icon?: string;
      iconUrl?: string;
    },
    csrf: string
  ) {
    return mutation('/api/v1/taxonomy/admin/levels', 'POST', input, csrf);
  },
  updateLevel(
    id: string,
    input: Partial<{
      isVisible: boolean;
      name: string;
      sortOrder: number;
      status: TaxonomyStatus;
      icon: string;
      iconUrl: string;
    }>,
    csrf: string
  ) {
    return mutation(`/api/v1/taxonomy/admin/levels/${encodeURIComponent(id)}`, 'PATCH', input, csrf);
  },
  createSubject(
    input: {
      pathId: string;
      levelId?: string;
      code: string;
      name: string;
      sortOrder?: number;
      color?: string;
      icon?: string;
      iconUrl?: string;
      iconStyle?: string;
    },
    csrf: string
  ) {
    return mutation('/api/v1/taxonomy/admin/subjects', 'POST', input, csrf);
  },
  updateSubject(
    id: string,
    input: Partial<{
      isVisible: boolean;
      name: string;
      levelId: string;
      sortOrder: number;
      status: TaxonomyStatus;
      color: string;
      icon: string;
      iconUrl: string;
      iconStyle: string;
      settings: SubjectDisplaySettings;
    }>,
    csrf: string
  ) {
    return mutation(`/api/v1/taxonomy/admin/subjects/${encodeURIComponent(id)}`, 'PATCH', input, csrf);
  },
  createSkill(
    input: {
      subjectId: string;
      parentSkillId?: string;
      code: string;
      name: string;
      description?: string;
      kind?: 'main' | 'sub';
      sortOrder?: number;
    },
    csrf: string
  ) {
    return mutation('/api/v1/taxonomy/admin/skills', 'POST', input, csrf);
  },
  updateSkill(
    id: string,
    input: Partial<{
      name: string;
      parentSkillId: string;
      description: string;
      sortOrder: number;
      status: TaxonomyStatus;
    }>,
    csrf: string
  ) {
    return mutation(`/api/v1/taxonomy/admin/skills/${encodeURIComponent(id)}`, 'PATCH', input, csrf);
  },
};
