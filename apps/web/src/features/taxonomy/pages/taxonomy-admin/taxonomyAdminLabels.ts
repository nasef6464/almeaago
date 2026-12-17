import type { TaxonomyStatus } from '../../api/taxonomy-admin-client';

export const statusLabels: Record<TaxonomyStatus, string> = {
  active: 'نشط',
  inactive: 'غير نشط',
  archived: 'مؤرشف',
};

export function taxonomyDeleteTypeLabel(type: 'path' | 'level' | 'subject' | 'skill') {
  return type === 'path' ? 'المسار' : type === 'level' ? 'المرحلة' : type === 'subject' ? 'المادة' : 'المهارة';
}
