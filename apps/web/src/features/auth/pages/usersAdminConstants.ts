import type { TrainerPermissions } from '../../content/api/content-types';

export const DEFAULT_TRAINER_PERMISSIONS: TrainerPermissions = {
  manageTaxonomy: false,
  manageSkills: false,
  manageFoundation: false,
  manageCourses: false,
  manageLessons: false,
  manageLibrary: false,
  manageQuestions: false,
  manageAssessments: false,
  canDelete: false,
  canPublish: false,
};

export const TRAINER_PERMISSION_ITEMS: Array<{ key: keyof TrainerPermissions; label: string }> = [
  { key: 'manageCourses', label: 'إدارة الدورات' },
  { key: 'manageLessons', label: 'إدارة الدروس' },
  { key: 'manageFoundation', label: 'إدارة مواضيع التأسيس' },
  { key: 'manageLibrary', label: 'إدارة المكتبة' },
  { key: 'manageQuestions', label: 'إدارة بنك الأسئلة' },
  { key: 'manageAssessments', label: 'إدارة الاختبارات والتدريبات' },
  { key: 'manageSkills', label: 'إدارة المهارات' },
  { key: 'manageTaxonomy', label: 'إدارة المسارات والمواد' },
  { key: 'canDelete', label: 'السماح بالحذف' },
  { key: 'canPublish', label: 'اعتماد وإرجاع الأسئلة المسندة' },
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
