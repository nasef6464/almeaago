import type { MutableRefObject } from 'react';

import type { TaxonomyStatus } from '../../api/taxonomy-admin-client';

export type TaxonomyEntityType = 'path' | 'level' | 'subject' | 'skill';
export type TaxonomyVisibilityEntityType = 'path' | 'level' | 'subject';
export type TaxonomyPathSettingKey =
  | 'showInNavbar'
  | 'showSubjectCards'
  | 'showMockExamCard'
  | 'showPackageCard';

export interface TaxonomyDeleteConfirm {
  open: boolean;
  type: TaxonomyEntityType;
  id: string;
  name: string;
  action?: 'delete';
}

export type TaxonomyRunFn = (
  key: string,
  action: (csrf: string) => Promise<void>,
  success: string,
) => Promise<boolean>;

export interface TaxonomyStatusActionClient {
  updatePath(id: string, input: Partial<{ status: TaxonomyStatus; isVisible: boolean } & Record<TaxonomyPathSettingKey, boolean>>, csrf: string): Promise<unknown>;
  updateLevel(id: string, input: Partial<{ status: TaxonomyStatus; isVisible: boolean }>, csrf: string): Promise<unknown>;
  updateSubject(id: string, input: Partial<{ status: TaxonomyStatus; isVisible: boolean }>, csrf: string): Promise<unknown>;
  updateSkill(id: string, input: Partial<{ status: TaxonomyStatus }>, csrf: string): Promise<unknown>;
  deleteRecord(type: TaxonomyEntityType, id: string, csrf: string): Promise<unknown>;
}

export interface TaxonomyStatusActionLabels {
  statusLabels: Record<TaxonomyStatus, string>;
  deleteTypeLabel: (type: TaxonomyEntityType) => string;
}

export interface TaxonomyStatusActionDeps {
  client: TaxonomyStatusActionClient;
  run: TaxonomyRunFn;
  labels: TaxonomyStatusActionLabels;
  inFlight: MutableRefObject<boolean>;
  deleteConfirm: TaxonomyDeleteConfirm | null;
  setDeleteConfirm: (next: TaxonomyDeleteConfirm | null) => void;
  setNotice: (message: string) => void;
  setSelectedSubjectId: (next: string | null) => void;
}

export function executePatchStatus(
  deps: Pick<TaxonomyStatusActionDeps, 'client' | 'run' | 'labels'>,
  type: TaxonomyEntityType,
  id: string,
  status: TaxonomyStatus,
): Promise<boolean> {
  return deps.run(
    `status-${type}-${id}`,
    (csrf) => {
      switch (type) {
        case 'path':
          return deps.client.updatePath(id, { status }, csrf).then(() => undefined);
        case 'level':
          return deps.client.updateLevel(id, { status }, csrf).then(() => undefined);
        case 'subject':
          return deps.client.updateSubject(id, { status }, csrf).then(() => undefined);
        case 'skill':
          return deps.client.updateSkill(id, { status }, csrf).then(() => undefined);
      }
    },
    `تم تحديث الحالة إلى «${deps.labels.statusLabels[status]}».`,
  );
}

export function executeToggleVisibility(
  deps: Pick<TaxonomyStatusActionDeps, 'client' | 'run'>,
  type: TaxonomyVisibilityEntityType,
  id: string,
  isVisible?: boolean,
): Promise<boolean> {
  const next = isVisible === false;
  return deps.run(
    `visibility-${type}-${id}`,
    (csrf) => {
      switch (type) {
        case 'path':
          return deps.client.updatePath(id, { isVisible: next }, csrf).then(() => undefined);
        case 'level':
          return deps.client.updateLevel(id, { isVisible: next }, csrf).then(() => undefined);
        case 'subject':
          return deps.client.updateSubject(id, { isVisible: next }, csrf).then(() => undefined);
      }
    },
    next
      ? 'تم تفعيل الظهور؛ يشترط أن يكون العنصر والعناصر الأعلى منه نشطة وظاهرة.'
      : 'تم إخفاء العنصر من الموقع.',
  );
}

export function executeTogglePathSetting(
  deps: Pick<TaxonomyStatusActionDeps, 'client' | 'run'>,
  pathId: string,
  key: TaxonomyPathSettingKey,
  currentVal?: boolean,
): Promise<boolean> {
  const nextVal = currentVal === false;
  return deps.run(
    `toggle-${key}`,
    (csrf) => deps.client.updatePath(pathId, { [key]: nextVal }, csrf).then(() => undefined),
    'تم تحديث إعدادات المسار.',
  );
}

export async function executeArchiveDeleteTarget(deps: TaxonomyStatusActionDeps): Promise<boolean> {
  const target = deps.deleteConfirm;
  if (!target || deps.inFlight.current) return false;
  const typeLabel = deps.labels.deleteTypeLabel(target.type);
  deps.inFlight.current = true;
  try {
    const saved = await executePatchStatus(deps, target.type, target.id, 'archived');
    if (saved) {
      deps.setDeleteConfirm(null);
      deps.setNotice(`تمت أرشفة ${typeLabel} بنجاح`);
    }
    return saved;
  } finally {
    deps.inFlight.current = false;
  }
}

export async function executeConfirmDeleteTarget(deps: TaxonomyStatusActionDeps): Promise<boolean> {
  const target = deps.deleteConfirm;
  if (!target || deps.inFlight.current) return false;
  const typeLabel = deps.labels.deleteTypeLabel(target.type);
  deps.inFlight.current = true;
  try {
    if (target.action === 'delete') {
      const saved = await deps.run(
        `delete-${target.type}-${target.id}`,
        (csrf) => deps.client.deleteRecord(target.type, target.id, csrf).then(() => undefined),
        `تم حذف ${typeLabel} نهائيًا.`,
      );
      if (saved) {
        deps.setDeleteConfirm(null);
        if (target.type === 'subject') deps.setSelectedSubjectId(null);
      }
      return saved;
    }
    const saved = await executePatchStatus(deps, target.type, target.id, 'archived');
    if (saved) {
      deps.setDeleteConfirm(null);
      deps.setNotice(`تمت أرشفة ${typeLabel} بنجاح`);
    }
    return saved;
  } finally {
    deps.inFlight.current = false;
  }
}
