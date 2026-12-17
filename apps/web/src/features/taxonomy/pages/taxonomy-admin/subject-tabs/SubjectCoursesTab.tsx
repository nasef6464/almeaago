import { Link } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';

export function SubjectCoursesTab() {
  const {
    courses,
    selectedPath,
    selectedSubject,
  } = useTaxonomyAdmin();
  if (!selectedSubject || !selectedPath) return null;

  return (
    <div className="rounded-3xl border bg-white p-6 shadow-xs space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-black text-slate-900">الدورات التدريبية في {selectedSubject.name}</h3>
          <p className="text-xs text-slate-500 font-bold mt-1">الدورات التأسيسية والمكثفة المنشورة للطالب.</p>
        </div>
        <Link
          to="/admin-dashboard/content"
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-50 px-4 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100 transition"
        >
          <span>إدارة المحتوى والدورات</span>
          <ChevronLeft size={14} />
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 pt-2">
        {courses
          .filter((c) => c.subjectId === selectedSubject.id || c.pathId === selectedPath.id)
          .map((course) => (
            <div key={course.id} className="rounded-2xl border border-gray-100 p-4 bg-slate-50/50">
              <h4 className="font-black text-sm text-slate-900">{course.title}</h4>
              <p className="text-xs text-slate-500 font-bold mt-1">{course.instructorName || 'مدرب معتمد'}</p>
              <Link
                to={`/course/${course.id}`}
                target="_blank"
                className="mt-3 block text-center rounded-xl bg-white border py-1.5 text-xs font-black text-slate-700 hover:text-indigo-600"
              >
                معاينة الدورة للطالب
              </Link>
            </div>
          ))}
      </div>
    </div>
  );
}
