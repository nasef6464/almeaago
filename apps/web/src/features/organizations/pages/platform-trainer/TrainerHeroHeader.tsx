import { FilePlus2, MessageSquare, Star, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTrainerDashboard } from './TrainerDashboardContext';

export function TrainerHeroHeader() {
  const { user, setShowScheduleLiveModal } = useTrainerDashboard();

  return (
    <div className="bg-gradient-to-l from-indigo-900 via-indigo-950 to-slate-950 text-white border-b border-indigo-800/40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 text-indigo-300 text-xs font-black mb-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-600/60 text-white">
                <Star size={13} className="fill-amber-400 text-amber-400" />
              </span>
              <span>مدرب منصة المئة المعتمد (Platform Coach Workspace)</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-3">
              لوحة مدرب المنصة
              <span className="text-sm font-bold text-emerald-400 bg-emerald-500/20 border border-emerald-400/30 px-3 py-1 rounded-full">
                {user?.name || 'المدرب'}
              </span>
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-indigo-200/80 max-w-2xl leading-relaxed">
              إدارة دوراتك التدريبية المركزية، اللقاءات المباشرة، بنك الأسئلة والاختبارات المعتمدة، وتحليل الأداء الفعلي من الخادم.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {user?.roles?.some((role) => role === 'teacher' || role === 'admin') && (
              <Link
                to="/admin-dashboard/content?tab=courses"
                className="flex items-center gap-2 rounded-2xl border border-indigo-300/50 px-5 py-3 text-xs font-black text-white hover:bg-indigo-800"
              >
                <MessageSquare size={16} /> إدارة الدورات ومناقشات الدروس
              </Link>
            )}
            <button
              type="button"
              onClick={() => setShowScheduleLiveModal(true)}
              className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 px-5 py-3 text-xs sm:text-sm font-black text-white shadow-lg shadow-amber-500/20 active:scale-95 transition-all"
            >
              <Video size={16} /> جدولة لقاء تدريبي حي
            </button>
            <Link
              to="/admin-dashboard/content?tab=courses"
              className="flex items-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-5 py-3 text-xs sm:text-sm font-black text-white shadow-lg shadow-indigo-600/20"
            >
              <FilePlus2 size={16} /> إدارة الدورات الفعلية
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
