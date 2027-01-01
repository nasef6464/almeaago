import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../state/AuthProvider';
import { authClient } from '../api/auth-client';
import type { AdminUser, AdminUsersSummary, UserRole } from '../api/auth-types';
import { organizationsClient, type SchoolSummary } from '../../organizations/api/organizations-client';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyCore, TrainerPermissions } from '../../content/api/content-types';
import { DEFAULT_TRAINER_PERMISSIONS } from './usersAdminConstants';
import { clearsParentLinks, parentLinkPatch } from './parentLinkPayload';
import { useConfirmDialog } from '../../../shared/components/ConfirmDialog';

export interface CreateUserFormState {
  name: string;
  email: string;
  password: string;
  nationalId: string;
  phone: string;
  role: UserRole;
  trainerType: string;
  schoolId: string;
  managedPathIds: string[];
  managedSubjectIds: string[];
  permissions: TrainerPermissions;
}

export interface EditUserFormState {
  name: string;
  role: UserRole;
  isActive: boolean;
  schoolId: string;
  managedPathIds: string[];
  managedSubjectIds: string[];
  linkedStudentIds: string[];
  permissions: TrainerPermissions;
}

export function useUsersAdmin(defaultRoleFilter: string) {
  const { getCsrfToken } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>(searchParams.get('role') || defaultRoleFilter);
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);
  const [limit] = useState(25);

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });
  const [summary, setSummary] = useState<AdminUsersSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);

  const [schools, setSchools] = useState<SchoolSummary[]>([]);
  const [taxonomy, setTaxonomy] = useState<TaxonomyCore>({ paths: [], subjects: [] });

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createForm, setCreateForm] = useState<CreateUserFormState>({
    name: '',
    email: '',
    password: '',
    nationalId: '',
    phone: '',
    role: (defaultRoleFilter === 'platform_trainer' || defaultRoleFilter === 'school_teacher'
      ? 'teacher'
      : defaultRoleFilter === 'all'
      ? 'student'
      : defaultRoleFilter) as UserRole,
    trainerType: defaultRoleFilter === 'school_teacher' ? 'school_teacher' : 'platform_trainer',
    schoolId: '',
    managedPathIds: [],
    managedSubjectIds: [],
    permissions: { ...DEFAULT_TRAINER_PERMISSIONS },
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [editForm, setEditForm] = useState<EditUserFormState>({
    name: '',
    role: 'student',
    isActive: true,
    schoolId: '',
    managedPathIds: [],
    managedSubjectIds: [],
    linkedStudentIds: [],
    permissions: { ...DEFAULT_TRAINER_PERMISSIONS },
  });
  const { askConfirm, confirmDialog } = useConfirmDialog();
  const editScopeRequestRef = useRef(0);

  const [deletingUser, setDeletingUser] = useState<AdminUser | null>(null);

  useEffect(() => {
    organizationsClient.allActiveSchools().then((res) => setSchools(res.schools || [])).catch(() => {});
    contentClient
      .taxonomyCore()
      .then((res) => {
        if (res && Array.isArray((res as unknown as { paths?: unknown }).paths)) {
          setTaxonomy(res);
        } else if (
          res &&
          (res as unknown as { core?: TaxonomyCore }).core &&
          Array.isArray((res as unknown as { core: TaxonomyCore }).core.paths)
        ) {
          setTaxonomy((res as unknown as { core: TaxonomyCore }).core);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    const query: {
      page: number;
      limit: number;
      role?: string;
      search?: string;
      isActive?: boolean;
      platformTrainer?: boolean;
    } = {
      page,
      limit,
      search: searchTerm.trim() || undefined,
    };

    if (roleFilter === 'platform_trainer') {
      query.role = 'teacher';
      query.platformTrainer = true;
    } else if (roleFilter === 'school_teacher') {
      query.role = 'teacher';
      query.platformTrainer = false;
    } else if (roleFilter !== 'all') {
      query.role = roleFilter;
    }

    if (activeFilter === 'active') query.isActive = true;
    if (activeFilter === 'inactive') query.isActive = false;

    Promise.all([
      authClient.adminListUsers(query),
      authClient.adminUsersSummary().catch(() => null),
    ])
      .then(([res, summaryRes]) => {
        if (!active) return;
        setUsers(res.users || []);
        setPagination({
          total: res.pagination.total,
          totalPages: Math.max(1, res.pagination.totalPages),
        });
        if (summaryRes) setSummary(summaryRes);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'تعذر تحميل المستخدمين');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeFilter, limit, page, reload, roleFilter, searchTerm]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name || !createForm.email || createForm.password.length < 6) {
      setCreateError('يرجى ملء الاسم والبريد الإلكتروني وكلمة مرور لا تقل عن 6 أحرف.');
      return;
    }
    if (
      createForm.role === 'teacher' &&
      createForm.trainerType === 'platform_trainer' &&
      createForm.managedPathIds.length === 0 &&
      createForm.managedSubjectIds.length === 0
    ) {
      setCreateError('اختر مسارًا أو مادة واحدة على الأقل لمدرب المنصة حتى يُحفظ نوعه في نطاق عمله.');
      return;
    }

    try {
      setIsSubmitting(true);
      setError('');
      setCreateError('');
      const csrf = await getCsrfToken();
      const payload: Record<string, unknown> = {
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        password: createForm.password,
        role: createForm.role,
        nationalId: createForm.nationalId.trim() || undefined,
        phone: createForm.phone.trim() || undefined,
      };

      if (createForm.role === 'teacher') {
        if (createForm.trainerType === 'school_teacher') {
          payload.schoolId = createForm.schoolId || null;
        } else {
          payload.managedPathIds = createForm.managedPathIds;
          payload.managedSubjectIds = createForm.managedSubjectIds;
        }
      } else if (createForm.role === 'school_admin') {
        payload.schoolId = createForm.schoolId || null;
      }

      const created = await authClient.adminCreateUser(payload, csrf);
      if (createForm.role === 'teacher' && createForm.trainerType === 'platform_trainer' && created?.user?.id) {
        await contentClient.setTrainerScope(
          created.user.id,
          {
            pathIds: createForm.managedPathIds,
            subjectIds: createForm.managedSubjectIds,
            permissions: createForm.permissions,
          },
          csrf,
        );
      }
      setNotice('تم إنشاء المستخدم بنجاح.');
      setIsCreateOpen(false);
      setCreateForm({
        name: '',
        email: '',
        password: '',
        nationalId: '',
        phone: '',
        role: 'student',
        trainerType: 'platform_trainer',
        schoolId: '',
        managedPathIds: [],
        managedSubjectIds: [],
        permissions: { ...DEFAULT_TRAINER_PERMISSIONS },
      });
      setReload((x) => x + 1);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'تعذر إنشاء المستخدم');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    if (
      editForm.role === 'parent' &&
      clearsParentLinks(editingUser.linkedStudentIds, editForm.linkedStudentIds) &&
      !(await askConfirm({
        title: 'فك ربط جميع الأبناء',
        description: `سيتم فك ربط جميع أبناء ${editingUser.name}. هل تريد المتابعة؟`,
        confirmLabel: 'فك الربط',
      }))
    ) {
      return;
    }
    try {
      setIsSubmitting(true);
      setError('');
      const csrf = await getCsrfToken();
      await authClient.adminUpdateUser(
        editingUser.id,
        {
          name: editForm.name,
          role: editForm.role,
          isActive: editForm.isActive,
          schoolId: editForm.schoolId || null,
          managedPathIds: editForm.managedPathIds,
          managedSubjectIds: editForm.managedSubjectIds,
          ...parentLinkPatch(editForm.role, editingUser.linkedStudentIds, editForm.linkedStudentIds),
        },
        csrf,
      );
      if (editForm.role === 'teacher') {
        await contentClient.setTrainerScope(
          editingUser.id,
          {
            pathIds: editForm.managedPathIds,
            subjectIds: editForm.managedSubjectIds,
            permissions: editForm.permissions,
          },
          csrf,
        );
      }
      setNotice('تم تحديث بيانات المستخدم بنجاح.');
      closeEdit();
      setReload((x) => x + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث بيانات المستخدم');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleStatus = async (targetUser: AdminUser) => {
    try {
      const csrf = await getCsrfToken();
      await authClient.adminUpdateUser(targetUser.id, { isActive: !targetUser.isActive }, csrf);
      setNotice(targetUser.isActive ? `تم إيقاف حساب ${targetUser.name}.` : `تم تفعيل حساب ${targetUser.name}.`);
      setReload((x) => x + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تغيير حالة الحساب');
    }
  };

  const handleDelete = async () => {
    if (!deletingUser) return;
    try {
      setIsSubmitting(true);
      const csrf = await getCsrfToken();
      await authClient.adminDeleteUser(deletingUser.id, csrf);
      setNotice(`تم حذف حساب ${deletingUser.name} بنجاح.`);
      setDeletingUser(null);
      setReload((x) => x + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف المستخدم');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openCreate = () => {
    setCreateError('');
    setIsCreateOpen(true);
  };

  const openEdit = (u: AdminUser) => {
    const requestId = ++editScopeRequestRef.current;
    setEditingUser(u);
    setEditForm({
      name: u.name,
      role: u.role,
      isActive: u.isActive,
      schoolId: u.schoolId || '',
      managedPathIds: u.managedPathIds || [],
      managedSubjectIds: u.managedSubjectIds || [],
      linkedStudentIds: u.linkedStudentIds || [],
      permissions: { ...DEFAULT_TRAINER_PERMISSIONS },
    });
    if (u.role === 'teacher') {
      contentClient
        .getTrainerScope(u.id)
        .then(({ scope }) => {
          if (editScopeRequestRef.current !== requestId) return;
          setEditForm((cur) => ({
            ...cur,
            managedPathIds: scope.pathIds?.length ? scope.pathIds : cur.managedPathIds,
            managedSubjectIds: scope.subjectIds?.length ? scope.subjectIds : cur.managedSubjectIds,
            permissions: scope.permissions ? { ...DEFAULT_TRAINER_PERMISSIONS, ...scope.permissions } : cur.permissions,
          }));
        })
        .catch(() => {});
    }
  };

  const closeEdit = () => {
    ++editScopeRequestRef.current;
    setEditingUser(null);
  };

  return {
    setSearchParams,
    searchTerm,
    setSearchTerm,
    roleFilter,
    setRoleFilter,
    activeFilter,
    setActiveFilter,
    page,
    setPage,
    users,
    pagination,
    summary,
    loading,
    error,
    notice,
    setReload,
    schools,
    taxonomy,
    isCreateOpen,
    setIsCreateOpen,
    createError,
    createForm,
    setCreateForm,
    isSubmitting,
    editingUser,
    editForm,
    setEditForm,
    deletingUser,
    setDeletingUser,
    handleCreate,
    handleUpdate,
    toggleStatus,
    handleDelete,
    openCreate,
    openEdit,
    closeEdit,
    confirmDialog,
  };
}
