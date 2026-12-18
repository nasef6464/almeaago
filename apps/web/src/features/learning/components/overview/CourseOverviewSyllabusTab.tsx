import { Award, BookOpen, CheckCircle2, ChevronDown, ChevronUp, FileText, Lock, PlayCircle } from 'lucide-react';
import { formatDurationSeconds, lessonMetaLabel } from '../../utils/lessonMeta';
import type { CourseOverviewData } from './courseOverviewTypes';

interface CourseOverviewSyllabusTabProps {
  course: CourseOverviewData;
  totalLessonsCount: number;
  durationLabel: string;
  expandedModules: string[];
  completedLessonIds: Set<string>;
  serverCompletedIds: string[] | null | undefined;
  onToggleModule: (moduleId: string) => void;
  onNavigateCheckout: (courseId: string) => void;
  onContinue: (lessonId?: string) => void;
}

export function CourseOverviewSyllabusTab({
  course,
  totalLessonsCount,
  durationLabel,
  expandedModules,
  completedLessonIds,
  serverCompletedIds,
  onToggleModule,
  onNavigateCheckout,
  onContinue,
}: CourseOverviewSyllabusTabProps) {
  return (
    <div className="space-y-3">
      <div className="pb-2">
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">محتوى الدورة</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          {course.modules.length} وحدة · {totalLessonsCount} درس · {durationLabel}
        </p>
      </div>
      {course.modules.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          <BookOpen size={48} className="mx-auto text-gray-300 mb-3" />
          <p className="font-bold">يجري حالياً إعداد منهج هذه الدورة.</p>
        </div>
      ) : (
        course.modules.map((module, mIdx) => {
          const isExpanded = expandedModules.includes(module.id);
          const moduleDurationSeconds = module.lessons.reduce((acc, l) => acc + (l.durationSeconds || 0), 0);
          const moduleDurationLabel = formatDurationSeconds(moduleDurationSeconds);

          return (
            <div
              key={module.id}
              className={`rounded-xl border overflow-hidden bg-white dark:bg-slate-900 ${
                isExpanded ? 'border-indigo-200 dark:border-indigo-700' : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <button
                type="button"
                onClick={() => onToggleModule(module.id)}
                aria-expanded={isExpanded}
                className={`w-full flex items-center justify-between gap-3 p-4 text-right transition-colors cursor-pointer ${
                  isExpanded
                    ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                    : 'bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-200 text-sm font-bold">
                    {mIdx + 1}
                  </span>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold leading-relaxed text-slate-900 dark:text-slate-100">
                      {module.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                      {module.lessons.length} درس{moduleDurationLabel ? ` • ${moduleDurationLabel}` : ''}
                      {serverCompletedIds !== null ? ` • ${module.lessons.filter((l) => completedLessonIds.has(l.id)).length} مكتمل` : ''}
                    </p>
                  </div>
                </div>
                <div className="text-gray-500">{isExpanded ? <ChevronUp size={20} /> : <ChevronDown size={20} />}</div>
              </button>

              {isExpanded && (
                <div className="p-2 sm:p-3 space-y-2">
                  {module.lessons.map((lesson, lIdx) => {
                    const isCompleted = completedLessonIds.has(lesson.id);
                    const isLocked = Boolean(lesson.isLocked || lesson.commerceLocked) && !lesson.isPreview;
                    const isSubscriptionUnavailable = isLocked && course.access?.configured !== true;
                    const isQuiz = lesson.type === 'quiz' || lesson.type === 'assignment';
                    const isFile = lesson.type === 'file';
                    const durationStr = lessonMetaLabel(lesson);

                    return (
                      <button
                        type="button"
                        key={lesson.id}
                        disabled={isSubscriptionUnavailable}
                        onClick={() => {
                          if (isSubscriptionUnavailable) return;
                          if (isLocked) {
                            onNavigateCheckout(course.id);
                          } else {
                            onContinue(lesson.id);
                          }
                        }}
                        title={
                          isSubscriptionUnavailable
                            ? 'الاشتراك في هذه الدورة غير متاح حالياً'
                            : isLocked
                            ? 'هذا الدرس يتطلب الاشتراك في الدورة - اضغط للشراء والتفعيل'
                            : 'اضغط لمتابعة الدرس'
                        }
                        className={`w-full text-right flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between p-3 rounded-lg border transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                          isLocked
                            ? 'bg-amber-50/40 border-amber-200/60 hover:bg-amber-100/60 opacity-90'
                            : isCompleted
                            ? 'bg-emerald-50/30 border-emerald-200/60 hover:bg-emerald-50'
                            : 'bg-white border-slate-200/80 hover:border-indigo-300 hover:bg-indigo-50/20 dark:bg-slate-900 dark:border-slate-700 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-xs font-bold text-slate-400 w-5 shrink-0 text-center">{lIdx + 1}</span>
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
                              isCompleted
                                ? 'bg-emerald-500 text-white'
                                : isQuiz
                                ? 'bg-purple-100 text-purple-700 border border-purple-200'
                                : isFile
                                ? 'bg-amber-100 text-amber-700 border border-amber-200'
                                : 'bg-blue-50 text-blue-600 border border-blue-200'
                            }`}
                          >
                            {isCompleted ? (
                              <CheckCircle2 size={18} />
                            ) : isQuiz ? (
                              <Award size={18} />
                            ) : isFile ? (
                              <FileText size={18} />
                            ) : (
                              <PlayCircle size={18} />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-[15px] font-semibold leading-relaxed text-slate-800 dark:text-slate-100 break-words">
                                {lesson.title}
                              </p>
                              {isCompleted ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  مكتمل ✓
                                </span>
                              ) : isLocked ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                                  <Lock size={10} /> {isSubscriptionUnavailable ? 'الاشتراك غير متاح' : 'يحتاج اشتراك'}
                                </span>
                              ) : lesson.isPreview ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-100 text-blue-700 border border-blue-200">
                                  معاينة مجانية
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                                  متاح الآن
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 font-medium mt-0.5">{durationStr}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isLocked ? (
                            <span className="text-xs font-black text-amber-700 flex items-center gap-1 hover:underline">
                              <Lock size={14} className="text-amber-600" /> {isSubscriptionUnavailable ? 'غير متاح حالياً' : 'اشترك لفتح الدرس ←'}
                            </span>
                          ) : isCompleted ? (
                            <span className="text-xs font-bold text-emerald-600">إعادة الدرس ←</span>
                          ) : (
                            <span className="text-xs font-bold text-indigo-600 hover:text-indigo-700">ابدأ الآن ←</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
