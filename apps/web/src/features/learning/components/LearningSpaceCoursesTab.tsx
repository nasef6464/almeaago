import { BookOpen, Clock, PlayCircle, User } from 'lucide-react';
import { Link } from 'react-router-dom';

export interface LearningCourseCardItem {
  id: string;
  title: string;
  description?: string;
  level?: string;
  instructorName?: string;
  durationMinutes?: number;
}

interface LearningSpaceCoursesTabProps {
  courses: LearningCourseCardItem[];
}

export function LearningSpaceCoursesTab({ courses }: LearningSpaceCoursesTabProps) {
  return (
    <>
      {courses.map((course) => (
        <article
          key={course.id}
          className="flex h-full flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
        >
          <div className="group relative flex h-40 items-center justify-center overflow-hidden bg-gradient-to-br from-[#2e2b70] via-indigo-700 to-indigo-500 sm:h-44">
            <BookOpen size={52} className="text-white/85 transition-transform duration-500 group-hover:scale-110" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
            <span className="absolute right-3 top-3 rounded-lg bg-black/40 px-3 py-1.5 text-[11px] font-black text-white backdrop-blur">
              {course.level || 'دورة'}
            </span>
          </div>
          <div className="flex flex-1 flex-col p-5">
            <h2 className="text-base font-black leading-snug text-gray-900 sm:text-lg">{course.title}</h2>
            <p className="mt-2 line-clamp-2 text-xs font-medium leading-6 text-gray-500">{course.description}</p>
            <div className="mt-4 flex flex-wrap gap-3 text-xs font-bold text-gray-500">
              <span className="inline-flex items-center gap-1">
                <User size={14} />
                {course.instructorName || 'فريق المنصة'}
              </span>
              {course.durationMinutes ? (
                <span className="inline-flex items-center gap-1">
                  <Clock size={14} />
                  {course.durationMinutes} دقيقة
                </span>
              ) : null}
            </div>
            <div className="mt-auto grid grid-cols-2 gap-2 border-t border-gray-50 pt-5">
              <Link
                to={`/course/${course.id}`}
                className="flex items-center justify-center rounded-xl border border-gray-200 px-3 py-3 text-sm font-black text-gray-700 hover:bg-gray-50"
              >
                معاينة
              </Link>
              <Link
                to={`/course/${course.id}?learn=1`}
                className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-3 text-sm font-black text-white hover:bg-indigo-700"
              >
                <PlayCircle size={16} />
                ابدأ
              </Link>
            </div>
          </div>
        </article>
      ))}
    </>
  );
}
