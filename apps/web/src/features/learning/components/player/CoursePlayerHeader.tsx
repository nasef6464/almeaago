import { ArrowRight, Menu, Moon, Sun, X } from 'lucide-react';

interface CoursePlayerHeaderProps {
  courseTitle: string;
  currentNumber: number;
  totalLessons: number;
  isDarkMode: boolean;
  isSidebarOpen: boolean;
  onBack: () => void;
  onToggleDarkMode: () => void;
  onToggleSidebar: () => void;
}

export function CoursePlayerHeader({
  courseTitle,
  currentNumber,
  totalLessons,
  isDarkMode,
  isSidebarOpen,
  onBack,
  onToggleDarkMode,
  onToggleSidebar,
}: CoursePlayerHeaderProps) {
  return (
    <header
      className={`relative z-50 flex h-16 shrink-0 items-center justify-between border-b px-3 shadow-sm sm:px-4 md:px-6 ${
        isDarkMode ? 'border-slate-800 bg-[#1e293b]' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2 sm:gap-4">
        <button
          type="button"
          onClick={onBack}
          className={`rounded-xl p-2 transition-colors ${
            isDarkMode
              ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
          }`}
          aria-label="الرجوع لتفاصيل الدورة"
        >
          <ArrowRight size={20} />
        </button>
        <div className="min-w-0">
          <h1
            className={`max-w-md truncate text-sm font-bold sm:text-base lg:text-lg ${
              isDarkMode ? 'text-white' : 'text-slate-900'
            }`}
          >
            {courseTitle}
          </h1>
          <p className={`mt-0.5 text-xs font-medium ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {currentNumber > 0 ? `الدرس ${currentNumber} من ${totalLessons}` : `${totalLessons} درس`}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleDarkMode}
          className={`rounded-xl p-2.5 transition-all ${
            isDarkMode
              ? 'bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
              : 'bg-indigo-50 text-indigo-600 hover:bg-indigo-100'
          }`}
          aria-label={isDarkMode ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
        >
          {isDarkMode ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <button
          type="button"
          onClick={onToggleSidebar}
          className={`rounded-xl p-2.5 ${
            isDarkMode ? 'bg-slate-800 text-white' : 'bg-white text-slate-700 shadow-sm'
          }`}
          aria-label={isSidebarOpen ? 'إغلاق قائمة الدروس' : 'فتح قائمة الدروس'}
          aria-expanded={isSidebarOpen}
          aria-controls="course-player-syllabus"
        >
          {isSidebarOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>
    </header>
  );
}
