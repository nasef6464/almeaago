import { CheckCircle2, ChevronDown, ChevronUp, Lock, PlayCircle, X } from 'lucide-react';
import type { LearnerCourse, LearnerLessonSummary } from '../../../content/api/content-types';
import type { LessonProgress } from '../../api/learning-client';

interface CourseSyllabusSidebarProps {
  course: LearnerCourse;
  lessonId: string;
  activeProgress: LessonProgress | null;
  canTrack: boolean;
  isDarkMode: boolean;
  isSidebarOpen: boolean;
  expandedModules: string[];
  completedLessonIds: string[] | null;
  completedLessonsCount: number | null;
  completionPercent: number | null;
  totalLessons: number;
  onCloseSidebar: () => void;
  onToggleModule: (moduleId: string) => void;
  onSelectLesson: (lesson: LearnerLessonSummary) => void;
}

export function CourseSyllabusSidebar({
  course,
  lessonId,
  activeProgress,
  canTrack,
  isDarkMode,
  isSidebarOpen,
  expandedModules,
  completedLessonIds,
  completedLessonsCount,
  completionPercent,
  totalLessons,
  onCloseSidebar,
  onToggleModule,
  onSelectLesson,
}: CourseSyllabusSidebarProps) {
  return (
    <aside
      aria-label="فهرس محتوى الدورة"
      id="course-player-syllabus"
      className={`fixed bottom-0 right-0 top-0 z-[90] w-[88vw] max-w-[360px] shrink-0 overflow-y-auto overscroll-contain border-l transition-transform duration-200 xl:sticky xl:top-0 xl:z-30 xl:h-[calc(100dvh-4rem)] xl:w-80 xl:max-w-none ${
        isSidebarOpen ? 'visible translate-x-0' : 'invisible translate-x-full xl:hidden'
      } ${isDarkMode ? 'border-slate-800 bg-[#111827]' : 'border-slate-200 bg-white'}`}
    >
      <div className={`border-b p-5 ${isDarkMode ? 'border-slate-800' : 'border-slate-100'}`}>
        <div className="flex items-center justify-between gap-2">
          <div className={`text-sm font-bold ${isDarkMode ? 'text-indigo-300' : 'text-indigo-700'}`}>محتوى الدورة</div>
          <button type="button" aria-label="طي فهرس الدروس" onClick={onCloseSidebar} className="rounded-lg p-3 xl:hidden">
            <X size={20} />
          </button>
        </div>
        <h2 className={`mt-1 text-lg font-bold leading-relaxed ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
          {course.title}
        </h2>
        <p className={`mt-2 text-sm font-medium leading-6 ${isDarkMode ? 'text-slate-400' : 'text-gray-500'}`}>
          {course.instructorName || 'فريق المنصة'}
        </p>
        {canTrack ? (
          <div className="mt-4 space-y-2" data-testid="course-player-completion">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
              <span>إنجاز الدورة</span>
              <span>{completionPercent === null ? 'غير متاح' : `${completionPercent}%`}</span>
            </div>
            {completionPercent !== null && (
              <div
                role="progressbar"
                aria-label="إنجاز الدورة"
                aria-valuenow={completionPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className={`h-2 overflow-hidden rounded-full ${isDarkMode ? 'bg-slate-700' : 'bg-slate-200'}`}
              >
                <div className="h-full rounded-full bg-emerald-600" style={{ width: `${completionPercent}%` }} />
              </div>
            )}
            <p className={`text-xs ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
              {completedLessonsCount === null ? `${totalLessons} درس` : `${completedLessonsCount} من ${totalLessons} درس مكتمل`}
            </p>
          </div>
        ) : (
          <p className="mt-4 text-xs leading-6">المشاهدة متاحة حسب صلاحيات الدورة. تسجيل الإنجاز يتطلب حساب طالب.</p>
        )}
      </div>

      <div>
        {course.modules.map((module, moduleIndex) => {
          const expanded = expandedModules.includes(module.id);
          const moduleCompleted =
            completedLessonIds === null ? null : module.lessons.filter((lesson) => completedLessonIds.includes(lesson.id)).length;
          return (
            <section key={module.id} className={`border-b ${isDarkMode ? 'border-slate-800' : 'border-slate-100'}`}>
              <button
                type="button"
                onClick={() => onToggleModule(module.id)}
                aria-expanded={expanded}
                className={`flex w-full items-center justify-between gap-3 px-4 py-4 text-right focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  expanded ? (isDarkMode ? 'bg-indigo-950/50' : 'bg-indigo-50/70') : isDarkMode ? 'hover:bg-slate-800/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${
                      isDarkMode ? 'bg-indigo-900 text-indigo-200' : 'bg-indigo-100 text-indigo-700'
                    }`}
                  >
                    {moduleIndex + 1}
                  </div>
                  <div className="min-w-0">
                    <div className={`break-words text-base font-bold leading-relaxed ${isDarkMode ? 'text-slate-100' : 'text-gray-800'}`}>
                      {module.title}
                    </div>
                    <div className={`mt-0.5 text-xs font-medium ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      {module.lessons.length} درس{moduleCompleted !== null ? ` · ${moduleCompleted} مكتمل` : ''}
                    </div>
                  </div>
                </div>
                {expanded ? <ChevronUp size={17} className="shrink-0" /> : <ChevronDown size={17} className="shrink-0" />}
              </button>

              {expanded ? (
                <div>
                  {module.lessons.map((lesson) => {
                    const locked = (lesson.isLocked || lesson.commerceLocked) && !lesson.isPreview;
                    const active = lesson.id === lessonId;
                    const completed = completedLessonIds?.includes(lesson.id) || (active && activeProgress?.status === 'completed');
                    return (
                      <button
                        key={lesson.id}
                        type="button"
                        disabled={locked}
                        aria-current={active ? 'true' : undefined}
                        onClick={() => onSelectLesson(lesson)}
                        className={`flex w-full items-center justify-between gap-3 border-t px-4 py-3 text-right transition-colors focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-75 ${
                          isDarkMode ? 'border-slate-800' : 'border-slate-100'
                        } ${
                          active
                            ? isDarkMode
                              ? 'bg-indigo-500/15 text-indigo-200'
                              : 'bg-indigo-50 text-indigo-900'
                            : isDarkMode
                            ? 'hover:bg-slate-800/70'
                            : 'hover:bg-gray-50'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block break-words text-[15px] font-semibold leading-relaxed">{lesson.title}</span>
                          <span className={`mt-1 block text-xs font-medium ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                            {locked ? 'مقفل' : completed ? 'مكتمل' : active ? 'الدرس الحالي' : lesson.type === 'video' ? 'درس فيديو' : 'محتوى تعليمي'}
                          </span>
                        </span>
                        {locked ? (
                          <Lock size={16} className="shrink-0 text-amber-500" />
                        ) : completed ? (
                          <CheckCircle2 size={17} className="shrink-0 text-emerald-600" />
                        ) : (
                          <PlayCircle size={17} className="shrink-0 text-indigo-500" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </aside>
  );
}
