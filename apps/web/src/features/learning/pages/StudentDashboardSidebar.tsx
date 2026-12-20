import { BarChart3, Bookmark, BookOpen, Brain, CalendarDays, ChevronLeft, ClipboardList, Copy, FileText, GraduationCap, Headphones, LayoutDashboard, Menu, MessageCircle, Route as RouteIcon, Star, Target, Wrench, X } from 'lucide-react';
import { Link } from 'react-router-dom';

type NavItem = {
  tab: string;
  label: string;
  description?: string;
  icon: typeof LayoutDashboard;
  tone: string;
};


interface SidebarProps {
  studentUser: { name: string; avatarUrl?: string | null };
  initials: string;
  tab: string;
  sidebarOpen: boolean;
  setSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export function StudentDashboardSidebar({ studentUser, initials, tab, sidebarOpen, setSidebarOpen }: SidebarProps) {
  const learningShortcuts: NavItem[] = [
    { tab: 'paths', label: 'مساراتي', icon: RouteIcon, tone: 'bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300' },
    { tab: 'my-courses', label: 'دوراتي', icon: BookOpen, tone: 'bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-300' },
    { tab: 'sessions', label: 'جلساتي', icon: CalendarDays, tone: 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300' },
  ];

  const groups: Array<{ id: string; title: string; icon: typeof GraduationCap; tone: string; items: NavItem[] }> = [
    {
      id: 'journey',
      title: 'رحلتي التعليمية',
      icon: GraduationCap,
      tone: 'border-emerald-200/80 bg-gradient-to-b from-emerald-100/90 to-emerald-50/80 text-emerald-800 dark:border-emerald-800/60 dark:from-emerald-950/70 dark:to-emerald-900/40 dark:text-emerald-300',
      items: [
        { tab: 'smart-path', label: 'المسار الذكي', icon: Brain, tone: 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300' },
        { tab: 'reports', label: 'تقاريري', icon: BarChart3, tone: 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300' },
        { tab: 'plan', label: 'خططي', icon: CalendarDays, tone: 'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300' },
      ],
    },
    {
      id: 'exams',
      title: 'الاختبارات',
      icon: FileText,
      tone: 'border-rose-200/80 bg-gradient-to-b from-rose-100/90 to-rose-50/80 text-rose-800 dark:border-rose-800/60 dark:from-rose-950/70 dark:to-rose-900/40 dark:text-rose-300',
      items: [
        { tab: 'quizzes', label: 'الاختبارات السابقة', description: 'نتائجك ومحاولاتك التي أنجزتها', icon: FileText, tone: 'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300' },
        { tab: 'school-tests', label: 'الاختبارات المدرسية', description: 'ما تطلبه منك مدرستك', icon: Target, tone: 'bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300' },
        { tab: 'mock-exams', label: 'الاختبارات المحاكية', description: 'نماذج للتدرب على الاختبار', icon: Star, tone: 'bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-300' },
      ],
    },
    {
      id: 'tools',
      title: 'الأدوات',
      icon: Wrench,
      tone: 'border-violet-200/80 bg-gradient-to-b from-violet-100/90 to-violet-50/80 text-violet-800 dark:border-violet-800/60 dark:from-violet-950/70 dark:to-violet-900/40 dark:text-violet-300',
      items: [
        { tab: 'favorites', label: 'أسئلتي للمراجعة', icon: Bookmark, tone: 'bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-300' },
        { tab: 'flashcards', label: 'بطاقات التذكر', icon: Copy, tone: 'bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-300' },
      ],
    },
    {
      id: 'support',
      title: 'الدعم',
      icon: Headphones,
      tone: 'border-orange-200/80 bg-gradient-to-b from-orange-100/90 to-orange-50/80 text-orange-800 dark:border-orange-800/60 dark:from-orange-950/70 dark:to-orange-900/40 dark:text-orange-300',
      items: [
        { tab: 'qa', label: 'سؤال وجواب', icon: MessageCircle, tone: 'bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300' },
        { tab: 'requests', label: 'طلباتي', icon: ClipboardList, tone: 'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300' },
      ],
    },
  ];

  const navItem = (item: NavItem) => {
    const Icon = item.icon;
    const isItemActive = item.tab === tab;
    return (
      <Link
        key={item.tab}
        to={`/dashboard?tab=${item.tab}`}
        onClick={() => setSidebarOpen(false)}
        aria-current={isItemActive ? 'page' : undefined}
        className={`group flex w-full items-center justify-between rounded-2xl border px-3 py-2 text-sm transition ${
          isItemActive
            ? 'border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 shadow-xs ring-1 ring-indigo-200 dark:ring-indigo-900/60 font-black text-indigo-900 dark:text-white'
            : item.description
              ? 'border-slate-200 bg-white font-bold text-gray-800 hover:border-indigo-200 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-gray-100'
              : 'border-transparent font-bold text-gray-800 dark:text-gray-100 hover:bg-white/80 dark:hover:bg-slate-800/90'
        }`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <span className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl shadow-xs ' + item.tone}>
            <Icon size={17} />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-black leading-tight">{item.label}</span>
            {item.description && <span className="mt-1 block text-[10px] font-medium leading-relaxed text-slate-500 dark:text-slate-400">{item.description}</span>}
          </span>
        </span>
      </Link>
    );
  };

  return (
    <>
      {sidebarOpen ? (
        <button
          type="button"
          aria-label="إغلاق خلفية لوحة الطالب"
          className="fixed inset-0 z-30 bg-slate-950/25 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <button
        type="button"
        aria-label={sidebarOpen ? 'إغلاق قائمة لوحة الطالب' : 'فتح قائمة لوحة الطالب'}
        className="fixed bottom-24 left-6 md:bottom-28 md:left-8 z-[60] flex h-12 w-12 items-center justify-center rounded-full bg-amber-500 text-white shadow-lg lg:hidden"
        onClick={() => setSidebarOpen((value) => !value)}
      >
        {sidebarOpen ? <X size={22} /> : <Menu size={22} />}
      </button>

      <aside
        aria-label="تنقل لوحة الطالب"
        className={`fixed bottom-0 right-0 top-20 z-40 h-[calc(100vh-5rem)] w-72 shrink-0 max-w-[calc(100vw-1rem)] overflow-y-auto border-l border-gray-200 bg-white transition-transform duration-300 lg:visible lg:static lg:h-[calc(100vh-5rem)] lg:translate-x-0 lg:overflow-y-auto ${
          sidebarOpen ? 'visible translate-x-0' : 'invisible translate-x-full'
        }`}
      >
          <div className="p-4 sm:p-5">
            <div className="mb-6 flex items-center gap-3">
              {studentUser.avatarUrl && studentUser.avatarUrl.trim() !== '' ? (
                <img src={studentUser.avatarUrl} alt={studentUser.name} loading="lazy" className="h-12 w-12 shrink-0 rounded-full border-2 border-amber-100 object-cover" />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-amber-100 bg-indigo-50 text-sm font-black text-indigo-700">
                  {initials || 'ط'}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-black text-gray-900 leading-snug break-words">{studentUser.name}</h2>
                <span className="text-xs text-gray-500">لوحة تحكم الطالب</span>
              </div>
            </div>

            <nav aria-label="تنقل لوحة الطالب" className="space-y-3">
              {/* Primary overview */}
              <div data-testid="student-menu-overview">
                <Link
                  to="/dashboard"
                  onClick={() => setSidebarOpen(false)}
                  aria-current={tab === 'overview' ? 'page' : undefined}
                  className={`group flex w-full items-center justify-between rounded-[20px] border px-3.5 py-2.5 text-sm font-black transition shadow-xs ${
                    tab === 'overview'
                      ? 'border-sky-200 dark:border-sky-800/80 bg-gradient-to-l from-sky-200/90 to-blue-100/90 dark:from-sky-950/80 dark:to-indigo-950/80 text-indigo-950 dark:text-white font-black'
                      : 'border-transparent text-gray-700 dark:text-gray-200 hover:border-white/80 dark:hover:border-slate-700 hover:bg-white/80 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/75 dark:bg-slate-800 text-indigo-800 dark:text-indigo-300 shadow-xs">
                      <LayoutDashboard size={18} />
                    </span>
                    <span className="whitespace-nowrap font-black">نظرة عامة</span>
                  </span>
                  <ChevronLeft size={16} className="shrink-0 text-gray-400 group-hover:text-indigo-600 transition-colors" />
                </Link>
              </div>

              {/* Main learning shortcuts */}
              <div
                data-testid="student-menu-group-learning"
                className="space-y-1 rounded-[20px] border border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/90 p-2 shadow-sm"
              >
                {learningShortcuts.map(navItem)}
              </div>

              {/* Groups with section headers and icons */}
              {groups.map((group) => {
                const GroupIcon = group.icon;
                return (
                  <section
                    key={group.id}
                    data-testid={`student-menu-group-${group.id}`}
                    className={'rounded-[22px] border p-2.5 shadow-sm ' + group.tone}
                  >
                    <div className="flex items-center gap-2 px-2.5 pb-2 pt-1 text-base font-black">
                      <GroupIcon size={19} aria-hidden="true" />
                      <span>{group.title}</span>
                    </div>
                    <div className="space-y-1 rounded-[16px] bg-white/70 dark:bg-slate-900/80 p-1.5 ring-1 ring-white/70 dark:ring-slate-800/80">
                      {group.items.map(navItem)}
                    </div>
                  </section>
                );
              })}
            </nav>
          </div>
        </aside>
    </>
  );
}
