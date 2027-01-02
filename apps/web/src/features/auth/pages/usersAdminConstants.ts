import type { TrainerPermissions } from '../../content/api/content-types';

export const DEFAULT_TRAINER_PERMISSIONS: TrainerPermissions = {
  manageTaxonomy: false,
  manageSkills: false,
  manageFoundation: false,
  manageCourses: true,
  manageLessons: true,
  manageLibrary: true,
  manageQuestions: true,
  manageAssessments: true,
  canDelete: false,
  canPublish: false,
};

// Only flags with a real server-side trainer counterpart are offered here,
// labeled by what they actually gate (see
// docs/trainer-permissions-inventory-2027-01-01.md). Taxonomy, skills and
// foundation topics are platform-admin-only, so
// manageTaxonomy/manageSkills/manageFoundation are not grantable toggles
// (the fields stay in the payload, always false, for compatibility).
// The manage* flags below do NOT gate creating/editing content — authoring
// is gated server-side by path/subject scope and ownership. They gate
// deletion (together with canDelete), and manageQuestions additionally
// gates question-bank review approval together with canPublish. Publishing
// a course or an assessment remains an admin action.
export const TRAINER_PERMISSION_ITEMS: Array<{ key: keyof TrainerPermissions; label: string }> = [
  { key: 'manageCourses', label: 'حذف الدورات (مع السماح بالحذف)' },
  { key: 'manageLessons', label: 'حذف الدروس (مع السماح بالحذف)' },
  { key: 'manageLibrary', label: 'حذف عناصر المكتبة (مع السماح بالحذف)' },
  { key: 'manageQuestions', label: 'حذف/أرشفة أسئلة بنك الأسئلة ومراجعتها' },
  { key: 'manageAssessments', label: 'حذف الاختبارات والتدريبات (مع السماح بالحذف)' },
  { key: 'canDelete', label: 'السماح بالحذف' },
  { key: 'canPublish', label: 'اعتماد أسئلة بنك الأسئلة (مع إدارة بنك الأسئلة)' },
];

export const roleLabels: Record<string, string> = {
  all: 'كافة الأدوار',
  student: 'طالب',
  teacher: 'معلم / مدرب',
  school_teacher: 'معلم مدرسة',
  platform_trainer: 'مدرب منصة',
  supervisor: 'مشرف',
  school_admin: 'مدير مدرسة',
  parent: 'ولي أمر',
  admin: 'مدير المنصة',
};
