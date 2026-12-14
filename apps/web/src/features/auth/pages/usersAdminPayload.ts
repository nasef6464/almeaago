// Payload builders for the platform-admin users page (school chain slice).
// Kept pure so the exact fields sent per role are unit-testable: the backend
// treats an absent schoolId/groupIds/linkedStudentIds on update as "leave
// unchanged", while an explicit null/empty clears the link. Sending only
// what actually changed is what prevents a name-only edit from silently
// wiping school memberships and supervisor scopes.

export interface CreateUserFormState {
  name: string;
  email: string;
  password: string;
  nationalId: string;
  phone: string;
  role: string;
  trainerType: string;
  schoolId: string;
  groupIds: string[];
  linkedStudentIds: string[];
  managedPathIds: string[];
  managedSubjectIds: string[];
}

export interface EditUserFormState {
  name: string;
  role: string;
  isActive: boolean;
  schoolId: string;
  groupIds: string[];
  linkedStudentIds: string[];
  managedPathIds: string[];
  managedSubjectIds: string[];
}

export interface EditableUserSnapshot {
  role: string;
  schoolId?: string;
  groupIds?: string[];
  linkedStudentIds?: string[];
  managedPathIds?: string[];
  managedSubjectIds?: string[];
}

export type SchoolScopeListStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * A supervisor's empty class list means whole-school scope and a parent's
 * empty student list means no linked children, so neither list may be saved
 * from an unloaded or failed state. Only a successfully loaded list makes
 * an empty selection an intentional choice.
 */
export function schoolScopeSaveBlocker(input: {
  role: string;
  schoolId: string;
  classesStatus: SchoolScopeListStatus;
  studentsStatus: SchoolScopeListStatus;
}): string | null {
  if (!input.schoolId) return null;
  if (input.role === 'supervisor' && input.classesStatus !== 'ready') {
    return input.classesStatus === 'error'
      ? 'تعذر تحميل فصول الإشراف؛ أعد المحاولة قبل الحفظ حتى لا يتحول النطاق إلى المدرسة كاملة بالخطأ.'
      : 'انتظر تحميل فصول الإشراف قبل الحفظ حتى لا يتحول النطاق إلى المدرسة كاملة بالخطأ.';
  }
  if (input.role === 'parent' && input.studentsStatus !== 'ready') {
    return input.studentsStatus === 'error'
      ? 'تعذر تحميل قائمة الأبناء؛ أعد المحاولة قبل الحفظ حتى لا يُحذف ربط ولي الأمر بالخطأ.'
      : 'انتظر تحميل قائمة الأبناء قبل الحفظ حتى لا يُحذف ربط ولي الأمر بالخطأ.';
  }
  return null;
}

/** Roles that belong to a school and therefore carry a schoolId. */
export const SCHOOL_ROLES = ['student', 'supervisor', 'parent', 'school_admin'] as const;

export function isSchoolRole(role: string): boolean {
  return (SCHOOL_ROLES as readonly string[]).includes(role);
}

export function buildCreateUserPayload(form: CreateUserFormState): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: form.name.trim(),
    email: form.email.trim(),
    password: form.password,
    role: form.role,
    nationalId: form.nationalId.trim() || undefined,
    phone: form.phone.trim() || undefined,
  };

  if (form.role === 'teacher') {
    if (form.trainerType === 'school_teacher') {
      payload.schoolId = form.schoolId || null;
    } else {
      payload.managedPathIds = form.managedPathIds;
      payload.managedSubjectIds = form.managedSubjectIds;
    }
    return payload;
  }

  if (isSchoolRole(form.role)) {
    payload.schoolId = form.schoolId || null;
  }
  if (form.role === 'supervisor') {
    // Empty array is meaningful: supervisor scope = the whole school.
    payload.groupIds = form.groupIds;
  }
  if (form.role === 'parent') {
    payload.linkedStudentIds = form.linkedStudentIds;
  }
  return payload;
}

function sameIdSet(a: string[] = [], b: string[] = []): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}

export function buildUpdateUserPayload(
  original: EditableUserSnapshot,
  form: EditUserFormState,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: form.name,
    role: form.role,
    isActive: form.isActive,
  };

  const originalSchoolId = original.schoolId || '';
  const schoolChanged = form.schoolId !== originalSchoolId;
  // Only send schoolId when it actually changed (or the role moved into/out
  // of the school roles). An unchanged edit must omit the field entirely so
  // the backend leaves memberships and scopes untouched.
  if (schoolChanged || isSchoolRole(form.role) !== isSchoolRole(original.role)) {
    payload.schoolId = form.schoolId || null;
  }

  if (form.role === 'supervisor' && (schoolChanged || !sameIdSet(original.groupIds, form.groupIds))) {
    payload.groupIds = form.groupIds;
  }
  if (form.role === 'parent' && (schoolChanged || !sameIdSet(original.linkedStudentIds, form.linkedStudentIds))) {
    payload.linkedStudentIds = form.linkedStudentIds;
  }
  if (form.role === 'teacher') {
    payload.managedPathIds = form.managedPathIds;
    payload.managedSubjectIds = form.managedSubjectIds;
  }
  return payload;
}
