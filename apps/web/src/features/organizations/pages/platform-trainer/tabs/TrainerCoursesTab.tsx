import { Plus } from 'lucide-react';
import { TrainerCourses } from '../../../components/TrainerCourses';
import { useTrainerDashboard } from '../TrainerDashboardContext';

export function TrainerCoursesTab() {
  const { user, coursesRefreshKey, setShowCreateCourseModal } = useTrainerDashboard();

  if (!user) return null;

  return (
    user.roles?.some((role) => role === 'teacher' || role === 'admin') ? (
      <div className="mt-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-black text-slate-900">الدورات والمسارات التدريبية</h2>
            <p className="text-xs text-slate-500 mt-0.5">إدارة ومتابعة الدورات التدريبية المعتمدة والمسودات المحفوظة في الخادم.</p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateCourseModal(true)}
            className="flex items-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-xs font-black text-white shadow-sm"
          >
            <Plus size={16} /> إنشاء دورة جديدة
          </button>
        </div>
        <TrainerCourses
          key={`${user.id}:${[...user.roles].sort().join(',')}:${coursesRefreshKey}`}
          actorId={user.id}
        />
      </div>
    ) : (
      <p role="alert" className="mt-6 rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-800">
        الدورات الإدارية متاحة للمدربين المخولين فقط.
      </p>
    )
  );
}
