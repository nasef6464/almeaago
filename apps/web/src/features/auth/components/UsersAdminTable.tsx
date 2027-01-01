import { Building2, Edit2, Trash2, UserCheck, Users, UserX } from 'lucide-react';
import { DataTable, type DataTableColumn } from '../../../shared/components/DataTable';
import { SkeletonTable } from '../../../components/ui/Skeleton';
import type { TaxonomyCore } from '../../content/api/content-types';
import type { SchoolSummary } from '../../organizations/api/organizations-client';
import type { AdminUser } from '../api/auth-types';

interface UsersAdminTableProps {
  loading: boolean;
  users: AdminUser[];
  schools: SchoolSummary[];
  taxonomy: TaxonomyCore;
  page: number;
  pagination: { total: number; totalPages: number };
  onPageChange: (updater: (page: number) => number) => void;
  onToggleStatus: (user: AdminUser) => void;
  onOpenEdit: (user: AdminUser) => void;
  onRequestDelete: (user: AdminUser) => void;
}

function resolveBadge(u: AdminUser) {
  switch (u.role) {
    case 'admin':
      return <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-black text-rose-700">مدير المنصة</span>;
    case 'supervisor':
      return <span className="rounded-full bg-purple-50 px-2.5 py-1 text-xs font-black text-purple-700">مشرف</span>;
    case 'school_admin':
      return <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-black text-indigo-700">مدير مدرسة</span>;
    case 'teacher': {
      const isPlatform = (u.managedPathIds?.length || 0) > 0 || (u.managedSubjectIds?.length || 0) > 0;
      const isSchool = Boolean(u.schoolId);
      if (isPlatform && isSchool) {
        return <span className="rounded-full bg-purple-100 px-2.5 py-1 text-xs font-black text-purple-800">مدرب منصة + معلم مدرسة</span>;
      }
      if (isPlatform) {
        return <span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-black text-sky-700">مدرب منصة</span>;
      }
      if (isSchool) {
        return <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-700">معلم مدرسة</span>;
      }
      return <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-black text-slate-600">معلم / مدرب بلا نطاق</span>;
    }
    case 'parent':
      return <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-black text-amber-700">ولي أمر</span>;
    case 'student':
    default:
      return <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">طالب</span>;
  }
}

export function UsersAdminTable({
  loading,
  users,
  schools,
  taxonomy,
  page,
  pagination,
  onPageChange,
  onToggleStatus,
  onOpenEdit,
  onRequestDelete,
}: UsersAdminTableProps) {
  const columns: DataTableColumn<AdminUser>[] = [
    {
      id: 'user', header: 'المستخدم', className: 'p-4', headerClassName: 'p-4 font-black',
      cell: (u) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 font-black text-indigo-700">
            {u.name.slice(0, 1)}
          </div>
          <div>
            <span className="font-black text-slate-900 block">{u.name}</span>
            <span className="text-[11px] text-slate-400 font-mono">{u.email}</span>
          </div>
        </div>
      ),
    },
    { id: 'role', header: 'الدور والتصنيف', className: 'p-4', headerClassName: 'p-4 font-black', cell: (u) => resolveBadge(u) },
    {
      id: 'scope', header: 'الانتماء / النطاق', className: 'p-4', headerClassName: 'p-4 font-black',
      cell: (u) => {
        const schoolName = schools.find((school) => school.id === u.schoolId)?.name;
        const managedPaths = (taxonomy?.paths || [])
          .filter((path) => u.managedPathIds?.includes(path.id))
          .map((path) => path.name);
        return schoolName ? (
          <span className="inline-flex items-center gap-1 text-slate-700 font-bold">
            <Building2 size={13} className="text-indigo-500" />
            {schoolName}
          </span>
        ) : managedPaths.length > 0 ? (
          <span className="text-[11px] text-indigo-700 font-bold">مسارات: {managedPaths.join('، ')}</span>
        ) : (
          <span className="text-slate-400">—</span>
        );
      },
    },
    {
      id: 'identity', header: 'الهوية / الجوال', className: 'p-4', headerClassName: 'p-4 font-black',
      cell: (u) => (
        <div className="space-y-0.5 font-mono text-[11px] text-slate-600">
          {u.nationalId ? <div>هوية: {u.nationalId}</div> : null}
          {u.phone ? <div>جوال: {u.phone}</div> : null}
          {!u.nationalId && !u.phone && <span className="text-slate-400 font-sans">—</span>}
        </div>
      ),
    },
    {
      id: 'status', header: 'الحالة', className: 'p-4', headerClassName: 'p-4 font-black',
      cell: (u) => (
        <button
          type="button"
          onClick={() => onToggleStatus(u)}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black cursor-pointer transition ${
            u.isActive
              ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
          }`}
        >
          {u.isActive ? <UserCheck size={12} /> : <UserX size={12} />}
          <span>{u.isActive ? 'نشط' : 'متوقف'}</span>
        </button>
      ),
    },
    {
      id: 'actions', header: 'الإجراءات', className: 'p-4 text-center', headerClassName: 'p-4 font-black text-center',
      cell: (u) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenEdit(u)}
            className="rounded-lg border border-gray-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-indigo-600"
            title="تعديل المستخدم"
          >
            <Edit2 size={13} />
          </button>
          {u.role !== 'admin' && (
            <button
              type="button"
              onClick={() => onRequestDelete(u)}
              className="rounded-lg border border-gray-200 bg-white p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              title="حذف الحساب"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <DataTable
      caption="قائمة المستخدمين"
      scrollLabel="جدول المستخدمين، مرّر أفقيًا لعرض كل الأعمدة"
      columns={columns}
      rows={users}
      rowKey={(u) => u.id}
      loading={loading}
      loadingContent={
        <div className="p-4 sm:p-6">
          <SkeletonTable columns={6} rows={8} columnWidths={['w-36', 'w-24', 'w-28', 'w-24', 'w-16', 'w-20']} />
        </div>
      }
      emptyMode="replace"
      emptyContent={
        <div className="p-16 text-center text-slate-400 space-y-2">
          <Users size={36} className="mx-auto text-slate-300" />
          <p className="font-black text-sm text-slate-600">لا يوجد مستخدمون يطابقون خيارات البحث الحالية</p>
          <p className="text-xs">جرّب تغيير كلمات البحث أو إعادة ضبط خيارات التصفية.</p>
        </div>
      }
      containerClassName="rounded-3xl border border-gray-100 bg-white shadow-sm overflow-hidden"
      tableClassName="w-full text-right text-xs"
      theadClassName="border-b border-gray-100 bg-slate-50/70 text-slate-500"
      tbodyClassName="divide-y divide-gray-100"
      rowClassName="hover:bg-slate-50/50 transition"
      pagination={{
        page,
        totalPages: pagination.totalPages,
        onPageChange: (next) => onPageChange((current) => (next > page ? current + 1 : Math.max(1, current - 1))),
        layout: 'grouped',
        showIcons: true,
        summary: <>صفحة {page} من {pagination.totalPages} (الإجمالي: {pagination.total} مستخدم)</>,
        className: 'flex items-center justify-between border-t border-gray-100 px-6 py-4 text-xs font-bold text-slate-500',
        buttonClassName: 'inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-slate-700 disabled:opacity-40',
      }}
    />
  );
}
