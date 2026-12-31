import { Building2, ChevronLeft, ChevronRight, Edit2, Trash2, UserCheck, Users, UserX } from 'lucide-react';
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
  return (
    <section className="rounded-3xl border border-gray-100 bg-white shadow-sm overflow-hidden">
      {loading ? (
        <div className="p-4 sm:p-6">
          <SkeletonTable
            columns={6}
            rows={8}
            columnWidths={['w-36', 'w-24', 'w-28', 'w-24', 'w-16', 'w-20']}
          />
        </div>
      ) : users.length === 0 ? (
        <div className="p-16 text-center text-slate-400 space-y-2">
          <Users size={36} className="mx-auto text-slate-300" />
          <p className="font-black text-sm text-slate-600">لا يوجد مستخدمون يطابقون خيارات البحث الحالية</p>
          <p className="text-xs">جرّب تغيير كلمات البحث أو إعادة ضبط خيارات التصفية.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-gray-100 bg-slate-50/70 text-slate-500">
              <tr>
                <th className="p-4 font-black">المستخدم</th>
                <th className="p-4 font-black">الدور والتصنيف</th>
                <th className="p-4 font-black">الانتماء / النطاق</th>
                <th className="p-4 font-black">الهوية / الجوال</th>
                <th className="p-4 font-black">الحالة</th>
                <th className="p-4 font-black text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {users.map((u) => {
                const schoolName = schools.find((s) => s.id === u.schoolId)?.name;
                const managedPaths = (taxonomy?.paths || [])
                  .filter((p) => u.managedPathIds?.includes(p.id))
                  .map((p) => p.name);

                const managedSubjects = (taxonomy?.subjects || [])
                  .filter(s => u.managedSubjectIds?.includes(s.id))
                  .map(s => s.name);

                return (
                  <tr key={u.id} className="hover:bg-slate-50/50 transition">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 font-black text-indigo-700">
                          {u.name.slice(0, 1)}
                        </div>
                        <div>
                          <span className="font-black text-slate-900 block">{u.name}</span>
                          <span className="text-[11px] text-slate-400 font-mono">{u.email}</span>
                        </div>
                      </div>
                    </td>
                    <td className="p-4">{resolveBadge(u)}</td>
                    <td className="p-4">
                      {schoolName ? (
                        <span className="inline-flex items-center gap-1 text-slate-700 font-bold">
                          <Building2 size={13} className="text-indigo-500" />
                          {schoolName}
                        </span>
                      ) : managedPaths.length + managedSubjects.length > 0 ? (
                        <span className="text-[11px] text-indigo-700 font-bold">
                          {managedPaths.length > 0 && <span className="block">مسارات: {managedPaths.join('، ')}</span>}
                          {managedSubjects.length > 0 && <span className="block">مواد: {managedSubjects.join('، ')}</span>}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="space-y-0.5 font-mono text-[11px] text-slate-600">
                        {u.nationalId ? <div>هوية: {u.nationalId}</div> : null}
                        {u.phone ? <div>جوال: {u.phone}</div> : null}
                        {!u.nationalId && !u.phone && <span className="text-slate-400 font-sans">—</span>}
                      </div>
                    </td>
                    <td className="p-4">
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
                    </td>
                    <td className="p-4 text-center">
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
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-gray-100 px-6 py-4 text-xs font-bold text-slate-500">
        <div>
          صفحة {page} من {pagination.totalPages} (الإجمالي: {pagination.total} مستخدم)
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-slate-700 disabled:opacity-40"
          >
            <ChevronRight size={14} />
            السابق
          </button>
          <button
            type="button"
            disabled={page >= pagination.totalPages}
            onClick={() => onPageChange((p) => p + 1)}
            className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-slate-700 disabled:opacity-40"
          >
            التالي
            <ChevronLeft size={14} />
          </button>
        </div>
      </div>
    </section>
  );
}
