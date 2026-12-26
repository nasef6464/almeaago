import { Award, BookOpen, Download, FileText, HelpCircle, MessageSquare } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { LearnerCourse, LearnerLessonDetail } from '../../../content/api/content-types';
import { courseFileURL } from '../../courseFileURL';
import { CourseAssessmentList } from '../CourseAssessmentList';
import { CourseLessonDiscussion } from '../CourseLessonDiscussion';
import { CourseLessonNotes } from '../CourseLessonNotes';

interface CoursePlayerBottomTabsProps {
  bottomTab: 'notes' | 'files' | 'qa' | 'assessments' | 'certificate';
  onSelectTab: (tab: 'notes' | 'files' | 'qa' | 'assessments' | 'certificate') => void;
  isDarkMode: boolean;
  activeDetail: LearnerLessonDetail;
  course: LearnerCourse;
  courseId: string;
  lessonId: string;
  courseFilesList: Array<Record<string, unknown>>;
  user: { id: string; roles?: string[] } | null;
  canTrack: boolean;
  completionPercent: number | null;
  completedLessonsCount: number | null;
  totalLessons: number;
  getCsrfToken: () => Promise<string>;
}

export function CoursePlayerBottomTabs({
  bottomTab,
  onSelectTab,
  isDarkMode,
  activeDetail,
  course,
  courseId,
  lessonId,
  courseFilesList,
  user,
  canTrack,
  completionPercent,
  completedLessonsCount,
  totalLessons,
  getCsrfToken,
}: CoursePlayerBottomTabsProps) {
  return (
    <div className={`rounded-3xl border shadow-sm overflow-hidden transition-colors ${isDarkMode ? 'border-slate-800 bg-[#1e293b]' : 'border-gray-200/80 bg-white'}`}>
      <div className={`flex items-center overflow-x-auto border-b px-3 py-2 gap-1 sm:gap-2 ${isDarkMode ? 'border-slate-800 bg-slate-900/50' : 'border-gray-100 bg-slate-50/70'}`}>
        <button
          type="button"
          onClick={() => onSelectTab('notes')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-sm font-bold transition cursor-pointer whitespace-nowrap ${
            bottomTab === 'notes' ? 'bg-indigo-600 text-white shadow-xs' : isDarkMode ? 'text-slate-400 hover:text-slate-200' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <BookOpen size={15} />
          الشرح والملاحظات
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('files')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-sm font-bold transition cursor-pointer whitespace-nowrap ${
            bottomTab === 'files' ? 'bg-indigo-600 text-white shadow-xs' : isDarkMode ? 'text-slate-400 hover:text-slate-200' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <FileText size={15} />
          الملفات والمرفقات ({courseFilesList.length})
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('qa')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-sm font-bold transition cursor-pointer whitespace-nowrap ${
            bottomTab === 'qa' ? 'bg-indigo-600 text-white shadow-xs' : isDarkMode ? 'text-slate-400 hover:text-slate-200' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <MessageSquare size={15} />
          الملاحظات والنقاش
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('assessments')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-sm font-bold transition cursor-pointer whitespace-nowrap ${
            bottomTab === 'assessments' ? 'bg-indigo-600 text-white shadow-xs' : isDarkMode ? 'text-slate-400 hover:text-slate-200' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <HelpCircle size={15} />
          اختبارات الدورة
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('certificate')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-sm font-bold transition cursor-pointer whitespace-nowrap ${
            bottomTab === 'certificate' ? 'bg-indigo-600 text-white shadow-xs' : isDarkMode ? 'text-slate-400 hover:text-slate-200' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <Award size={15} />
          الشهادة والإنجاز
        </button>
      </div>

      <div className="p-5 sm:p-6">
        {bottomTab === 'notes' && (
          <div className="space-y-4">
            <div className={`text-sm font-black ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>{activeDetail.title}</div>
            <p className={`text-sm leading-8 ${isDarkMode ? 'text-slate-300' : 'text-gray-600'}`}>
              {activeDetail.description || 'لا يوجد وصف إضافي لهذا الدرس.'}
            </p>
          </div>
        )}

        {bottomTab === 'files' && (
          <div className="space-y-3">
            {courseFilesList.length === 0 ? (
              <div className={`text-center py-8 text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-gray-500'}`}>
                لا توجد ملفات مرفقة مع هذه الدورة حالياً.
              </div>
            ) : (
              courseFilesList.map((file, idx) => (
                <div
                  key={String(file.id || idx)}
                  className={`flex items-center justify-between p-3.5 rounded-2xl border transition ${
                    isDarkMode ? 'border-slate-800 bg-slate-900/40 hover:bg-slate-900' : 'border-gray-200 bg-gray-50/50 hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center shrink-0">
                      <FileText size={20} />
                    </div>
                    <div>
                      <div className={`text-sm font-black ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                        {String(file.title || `ملف تدريبي ${idx + 1}`)}
                      </div>
                      <div className="text-xs text-gray-400 mt-0.5">{String(file.size || 'الحجم غير محدد')}</div>
                    </div>
                  </div>
                  {file.access !== 'free_preview' && !course.access?.allowed ? (
                    <span className="text-xs font-bold text-amber-700">ضمن شراء الدورة</span>
                  ) : file.assetId && !user ? (
                    <span className="text-xs font-bold text-gray-500">سجّل الدخول لتحميل الملف</span>
                  ) : file.assetId ? (
                    <a
                      href={`/api/v1/learning-spaces/courses/${encodeURIComponent(courseId)}/files/${encodeURIComponent(String(file.assetId))}/download`}
                      target="_blank"
                      rel="noopener noreferrer"
                      download
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                    >
                      <Download size={14} /> تحميل
                    </a>
                  ) : courseFileURL(typeof file.url === 'string' ? file.url : undefined) ? (
                    <a
                      href={courseFileURL(typeof file.url === 'string' ? file.url : undefined)}
                      target="_blank"
                      rel="noopener noreferrer"
                      download
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                    >
                      <Download size={14} /> تحميل
                    </a>
                  ) : (
                    <span className="text-xs font-bold text-gray-500">الرابط غير متاح</span>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {bottomTab === 'qa' &&
          (user ? (
            <div className="space-y-6" key={`${user.id}:${courseId}:${lessonId}`}>
              <CourseLessonNotes userId={user.id} courseId={courseId} lessonId={lessonId} isDarkMode={isDarkMode} />
              {user.roles?.some((role) => ['student', 'teacher', 'admin'].includes(role)) && (
                <CourseLessonDiscussion courseId={courseId} lessonId={lessonId} isDarkMode={isDarkMode} getCsrfToken={getCsrfToken} />
              )}
            </div>
          ) : (
            <p className="text-sm leading-7">سجّل الدخول لاستخدام الملاحظات والمناقشات.</p>
          ))}

        {bottomTab === 'assessments' && (
          <CourseAssessmentList
            courseId={courseId}
            pathId={course.pathId || ''}
            subjectId={course.subjectId || ''}
            returnTo={`/learning/courses/${encodeURIComponent(courseId)}?lesson=${encodeURIComponent(lessonId)}`}
          />
        )}

        {bottomTab === 'certificate' &&
          (canTrack ? (
            <div className="space-y-5 text-center py-4">
              <div className="w-16 h-16 rounded-full bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto border border-amber-500/20">
                <Award size={36} />
              </div>
              <div>
                <h4 className={`text-base font-black ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>شهادة إتمام الدورة التدريبية</h4>
                <p className={`text-xs mt-1 max-w-md mx-auto ${isDarkMode ? 'text-slate-400' : 'text-gray-500'}`}>
                  {course.certificateEnabled
                    ? 'تُصدر شهادة الإتمام من صفحة تفاصيل الدورة بعد استيفاء شروط الإنجاز. النسبة المعروضة أدناه ليست شهادة.'
                    : 'هذه الدورة لا تتضمن شهادة إتمام. يُعرض تقدم الدروس المسجل أدناه.'}
                </p>
                {course.certificateEnabled ? (
                  <Link to={`/course/${encodeURIComponent(courseId)}`} className="mt-3 inline-flex rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white">
                    عرض خيارات إصدار الشهادة
                  </Link>
                ) : null}
              </div>

              <div className="max-w-md mx-auto space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-gray-500">
                  <span>نسبة الإنجاز الحالية</span>
                  <span data-testid="course-certificate-progress" className="font-black text-indigo-600">
                    {completionPercent === null ? 'غير متاح' : `${completionPercent}%`}
                  </span>
                </div>
                <div className="h-3 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-500"
                    style={{ width: `${completionPercent ?? 0}%` }}
                  />
                </div>
                <div className="text-[11px] text-gray-400">
                  {completedLessonsCount === null ? 'تعذر تحميل التقدم' : `${completedLessonsCount} من أصل ${totalLessons} درس مكتمل`}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm leading-7">الإنجاز والشهادات متاحة لحساب الطالب.</p>
          ))}
      </div>
    </div>
  );
}
