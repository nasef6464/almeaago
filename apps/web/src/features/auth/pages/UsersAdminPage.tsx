import { Plus, RefreshCcw, Search, Users } from 'lucide-react';
import { AdminTablePageSkeleton } from '../../../components/ui/Skeleton';
import { CreateUserModal } from '../components/CreateUserModal';
import { DeleteUserModal } from '../components/DeleteUserModal';
import { EditUserModal } from '../components/EditUserModal';
import { UsersAdminTable } from '../components/UsersAdminTable';
import { useUsersAdmin } from './useUsersAdmin';

interface UsersAdminPageProps {
  defaultRoleFilter?: string;
  pageTitle?: string;
}

export function UsersAdminPage({ defaultRoleFilter = 'all', pageTitle }: UsersAdminPageProps) {
  const {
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
  } = useUsersAdmin(defaultRoleFilter);

  const title =
    pageTitle ||
    (defaultRoleFilter === 'platform_trainer' || defaultRoleFilter === 'school_teacher'
      ? 'إدارة المدربين والمعلمين'
      : 'إدارة المستخدمين');

  if (loading && !summary && users.length === 0) {
    return (
      <main dir="rtl" className="mx-auto max-w-7xl space-y-6 pb-16 font-sans">
        <AdminTablePageSkeleton
          title={title}
          subtitle="إدارة حسابات الطلاب، المعلمين والمدربين، مدراء المدارس، والمشرفين والتحكم بصلاحيات الوصول."
          columns={6}
          rows={8}
          columnWidths={['w-36', 'w-24', 'w-28', 'w-24', 'w-16', 'w-20']}
        />
      </main>
    );
  }

  return (
    <main dir="rtl" className="mx-auto max-w-7xl space-y-6 pb-16 font-sans">
      <header className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6 text-white shadow-xl sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-black text-indigo-200">
              <Users size={14} className="text-amber-400" />
              <span>USER & ROLE MANAGEMENT</span>
            </div>
            <h1 className="mt-2 text-2xl font-black sm:text-3xl">{title}</h1>
            <p className="mt-1 text-xs font-bold text-indigo-200 sm:text-sm">
              إدارة حسابات الطلاب، المعلمين والمدربين، مدراء المدارس، والمشرفين والتحكم بصلاحيات الوصول.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setReload((x) => x + 1)}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-black text-white hover:bg-white/20 transition"
            >
              <RefreshCcw size={15} />
              <span>تحديث</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-black text-slate-950 shadow-md hover:bg-amber-400 transition"
            >
              <Plus size={16} />
              <span>إضافة مستخدم جديد</span>
            </button>
          </div>
        </div>
      </header>

      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 font-bold text-rose-700">{error}</div>}
      {notice && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 font-bold text-emerald-700">{notice}</div>}

      {summary && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-xs">
            <span className="text-[11px] font-bold text-slate-400">إجمالي الحسابات</span>
            <div className="mt-1 text-2xl font-black text-slate-900">{summary.total}</div>
          </div>
          <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-xs">
            <span className="text-[11px] font-bold text-slate-400">الطلاب</span>
            <div className="mt-1 text-2xl font-black text-indigo-600">{summary.byRole['student'] || 0}</div>
          </div>
          <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-xs">
            <span className="text-[11px] font-bold text-slate-400">المعلمون والمدربون</span>
            <div className="mt-1 text-2xl font-black text-emerald-600">{summary.byRole['teacher'] || 0}</div>
          </div>
          <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-xs">
            <span className="text-[11px] font-bold text-slate-400">أولياء الأمور</span>
            <div className="mt-1 text-2xl font-black text-amber-600">{summary.byRole['parent'] || 0}</div>
          </div>
          <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-xs">
            <span className="text-[11px] font-bold text-slate-400">حسابات متوقفة</span>
            <div className="mt-1 text-2xl font-black text-rose-600">{summary.inactive}</div>
          </div>
        </section>
      )}

      <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute right-3.5 top-3 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="ابحث بالاسم، البريد الإلكتروني، رقم الجوال أو الهوية..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-2xl border border-gray-200 bg-slate-50 py-2.5 pl-4 pr-11 text-xs font-bold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-hidden"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="تصفية حسب الدور"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-black text-slate-700 shadow-xs focus:border-indigo-500 focus:outline-hidden"
            >
              <option value="all">كافة الأدوار</option>
              <option value="student">الطلاب</option>
              <option value="teacher">كافة المعلمين والمدربين</option>
              <option value="platform_trainer">مدربو المنصة فقط</option>
              <option value="school_teacher">معلمو المدارس فقط</option>
              <option value="supervisor">المشرفون</option>
              <option value="school_admin">مدراء المدارس</option>
              <option value="parent">أولياء الأمور</option>
              <option value="admin">مدراء المنصة</option>
            </select>
            <select
              aria-label="تصفية حسب الحالة"
              value={activeFilter}
              onChange={(e) => {
                setActiveFilter(e.target.value as 'all' | 'active' | 'inactive');
                setPage(1);
              }}
              className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-black text-slate-700 shadow-xs focus:border-indigo-500 focus:outline-hidden"
            >
              <option value="all">كل الحالات</option>
              <option value="active">الحسابات النشطة</option>
              <option value="inactive">الحسابات المتوقفة</option>
            </select>
          </div>
        </div>
      </section>

      <UsersAdminTable
        loading={loading}
        users={users}
        schools={schools}
        taxonomy={taxonomy}
        page={page}
        pagination={pagination}
        onPageChange={setPage}
        onToggleStatus={(target) => void toggleStatus(target)}
        onOpenEdit={openEdit}
        onRequestDelete={setDeletingUser}
      />

      <CreateUserModal
        open={isCreateOpen}
        createForm={createForm}
        setCreateForm={setCreateForm}
        createError={createError}
        isSubmitting={isSubmitting}
        schools={schools}
        taxonomy={taxonomy}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={handleCreate}
      />

      <EditUserModal
        editingUser={editingUser}
        editForm={editForm}
        setEditForm={setEditForm}
        isSubmitting={isSubmitting}
        schools={schools}
        taxonomy={taxonomy}
        onClose={closeEdit}
        onSubmit={handleUpdate}
      />

      {confirmDialog}
      <DeleteUserModal
        deletingUser={deletingUser}
        isSubmitting={isSubmitting}
        onClose={() => setDeletingUser(null)}
        onConfirm={() => void handleDelete()}
      />
    </main>
  );
}
