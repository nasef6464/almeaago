import { Plus } from 'lucide-react';
import { useSchoolsAdmin } from '../SchoolsAdminContext';

export function SchoolClassesTab() {
  const { classes, selectedClassId, setSelectedClassId, students, setIsAddClassOpen, setIsAddStudentOpen, classStudents } = useSchoolsAdmin();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-black text-gray-900">إدارة الفصول الدراسية وكشف الطلاب</h2>
          <p className="text-xs font-bold text-gray-500">
            أضف الفصول، ونظّم كشوف الطلاب وانقلهم بين الفصول الدراسية.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsAddClassOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
          >
            <Plus size={15} />
            <span>فصل جديد</span>
          </button>
          <button
            type="button"
            onClick={() => setIsAddStudentOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700"
          >
            <Plus size={15} />
            <span>إضافة طالب</span>
          </button>
        </div>
      </div>

      {/* Class Selector Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedClassId('')}
          className={`rounded-xl px-4 py-2 text-xs font-black transition ${selectedClassId === '' ? 'bg-slate-900 text-white' : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
            }`}
        >
          كافة الطلاب ({students.length})
        </button>
        {classes.map((cls) => (
          <button
            key={cls.id}
            type="button"
            onClick={() => setSelectedClassId(cls.id)}
            className={`rounded-xl px-4 py-2 text-xs font-black transition ${selectedClassId === cls.id ? 'bg-slate-900 text-white' : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
              }`}
          >
            {cls.name} ({students.filter((s) => s.classId === cls.id).length})
          </button>
        ))}
      </div>

      {/* Students Table */}
      <div className="rounded-3xl border border-gray-100 bg-white overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-gray-100 bg-gray-50 text-[11px] font-black text-gray-500">
              <tr>
                <th className="p-4">اسم الطالب</th>
                <th className="p-4">البريد الإلكتروني</th>
                <th className="p-4">الفصل</th>
                <th className="p-4">الحالة</th>
                <th className="p-4">الهاتف</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 font-bold text-gray-700">
              {classStudents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-gray-400">
                    لا يوجد طلاب في هذا الكشف. اضغط «إضافة طالب» للبدء.
                  </td>
                </tr>
              ) : (
                classStudents.map((st) => (
                  <tr key={st.studentId} className="hover:bg-gray-50/50">
                    <td className="p-4 font-black text-gray-900">{st.name}</td>
                    <td className="p-4 text-gray-500">{st.email}</td>
                    <td className="p-4">
                      <span className="rounded-lg bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700">
                        {st.className || 'بدون فصل'}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-700">
                        نشط
                      </span>
                    </td>
                    <td className="p-4 text-gray-400">{st.phone || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
