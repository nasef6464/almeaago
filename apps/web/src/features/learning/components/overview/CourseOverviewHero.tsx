import { Award, BarChart, BookOpen, PlayCircle, Star, User } from 'lucide-react';
import type { CourseOverviewData } from './courseOverviewTypes';

interface CourseOverviewHeroProps {
  course: CourseOverviewData;
  isFree: boolean;
  isPaid: boolean;
  accessLabel: string;
  displayRating: number;
  audienceCount: number;
  totalLessonsCount: number;
  demoAudience: number;
  demoRating: number;
  onOpenTrailer: () => void;
}

export function CourseOverviewHero({
  course,
  isFree,
  isPaid,
  accessLabel,
  displayRating,
  audienceCount,
  totalLessonsCount,
  demoAudience,
  demoRating,
  onOpenTrailer,
}: CourseOverviewHeroProps) {
  return (
    <div className="rounded-2xl bg-gradient-to-bl from-[#142b4c] to-[#203b64] p-5 sm:p-7 lg:p-8 text-white shadow-sm border border-slate-700 relative overflow-hidden">
      <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-600/15 blur-3xl rounded-full -mr-20 -mt-20 pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-72 h-72 bg-blue-600/10 blur-3xl rounded-full -ml-10 -mb-10 pointer-events-none" />

      <div className="relative z-10 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-black px-3 py-1 rounded-full flex items-center gap-1.5 shadow-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> جديد ومحدّث
          </span>
          <span
            data-testid="course-access-label"
            className={`rounded-full border px-3 py-1 text-xs font-bold ${
              isFree
                ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                : isPaid
                ? 'border-amber-400/40 bg-amber-500/20 text-amber-200'
                : 'border-white/25 bg-white/10 text-slate-200'
            }`}
          >
            {accessLabel}
          </span>
          {course.category ? (
            <span className="bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-black px-3 py-1 rounded-full">
              {course.category}
            </span>
          ) : null}
          {course.certificateEnabled ? (
            <span className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-black px-3 py-1 rounded-full flex items-center gap-1">
              <Award size={14} /> شهادة إتمام معتمدة
            </span>
          ) : null}
          {course.trailerVideoUrl ? (
            <button
              type="button"
              onClick={onOpenTrailer}
              className="bg-indigo-500/30 hover:bg-indigo-500/50 text-indigo-200 border border-indigo-400/40 text-xs font-black px-3 py-1 rounded-full flex items-center gap-1.5 transition cursor-pointer"
            >
              <PlayCircle size={14} className="text-indigo-400" /> مشاهدة برومو الدورة
            </button>
          ) : null}
        </div>

        <h1 className="text-2xl sm:text-3xl xl:text-4xl font-bold leading-[1.45] text-white break-words">
          {course.title}
        </h1>

        {course.description ? (
          <p className="text-slate-200 text-sm sm:text-base leading-relaxed">
            {course.description}
          </p>
        ) : null}

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2 sm:gap-3 pt-2">
          <div className="min-w-0 rounded-xl border border-white/15 bg-white/10 p-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/20 text-indigo-400 font-black">
                <User size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-200">المدرب</p>
                <p className="break-words text-sm font-bold text-white">{course.instructorName || 'فريق المنصة'}</p>
              </div>
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-white/15 bg-white/10 p-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/20 text-amber-400 font-black">
                <Star size={20} className={displayRating > 0 ? 'fill-amber-400 text-amber-400' : 'text-amber-400'} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-200">التقييم</p>
                <div className="flex items-center gap-1.5">
                  <span data-testid="course-rating" className="text-sm font-bold text-white">
                    {displayRating > 0 ? displayRating.toFixed(1) : 'لا تقييمات بعد'}
                  </span>
                </div>
                {displayRating > 0 && (
                  <div aria-hidden="true" className="flex flex-wrap gap-0.5 text-amber-400">
                    {Array.from({ length: 5 }, (_, i) => (
                      <Star key={i} size={12} className={i < Math.round(displayRating) ? 'fill-current' : ''} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-white/15 bg-white/10 p-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/20 text-emerald-400 font-black">
                <BarChart size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-200">الطلاب المسجلون</p>
                <p data-testid="course-audience" className="break-words text-sm font-bold text-white">
                  {course.studentsCount == null ? 'غير متاح' : `${audienceCount.toLocaleString()} طالب`}
                </p>
              </div>
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-white/15 bg-white/10 p-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/20 text-blue-400 font-black">
                <BookOpen size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-200">المنهج والمدة</p>
                <p className="break-words text-sm font-bold text-white">{totalLessonsCount} درس</p>
              </div>
            </div>
          </div>
        </div>
        {import.meta.env.DEV && (demoAudience > 0 || demoRating > 0) && (
          <p className="rounded-lg border border-amber-300/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-100" data-testid="course-demo-stats">
            بيانات تجريبية (للتطوير فقط): {demoAudience.toLocaleString()} طالب · {demoRating.toFixed(1)} / 5
          </p>
        )}
      </div>
    </div>
  );
}
