import {
  Activity,
  BarChart3,
  BookOpenCheck,
  Building2,
  Download,
  GraduationCap,
  Radio,
  Sparkles,
  Users,
  UsersRound,
} from 'lucide-react';
import { Skeleton, SkeletonMetricCard, SkeletonTable } from '../../../components/ui/Skeleton';
import type { ClassroomSession } from '../../classroom/api/classroom-types';
import type { ReportingOverview } from '../../reporting/api/reporting-types';
import type { DirectorOverview, DirectorStudent, SchoolClass, SchoolContext } from '../api/organizations-client';
import type { DirectorSectionID } from './SchoolDirectorSectionNav';

interface DirectorOverviewSectionProps {
  selectedSchool: SchoolContext;
  overview: DirectorOverview | null;
  overviewLoading: boolean;
  overviewError: string;
  navItems: ReadonlyArray<{ id: DirectorSectionID }>;
  classes: SchoolClass[];
  students: DirectorStudent[];
  studentTotal: number;
  search: string;
  smartSessions: ClassroomSession[];
  classOverviews: Record<string, ReportingOverview>;
  has: (perm: string) => boolean;
  onNavigate: (section: DirectorSectionID) => void;
}

export function DirectorOverviewSection({
  selectedSchool,
  overview,
  overviewLoading,
  overviewError,
  navItems,
  classes,
  students,
  studentTotal,
  search,
  smartSessions,
  classOverviews,
  has,
  onNavigate,
}: DirectorOverviewSectionProps) {
  return (
    <section aria-label="مؤشرات المدرسة" className="mt-6 space-y-6">
      {overviewError ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-700">
          {overviewError}
        </div>
      ) : null}
      {overviewLoading ? (
        <div className="space-y-6" role="status" aria-busy="true" aria-label="جار تحميل مؤشرات المدرسة...">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonMetricCard key={i} />
            ))}
          </div>
          <div className="rounded-3xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6 space-y-4">
            <div className="flex items-center justify-between mb-2">
              <Skeleton className="h-6 w-44 rounded-md" />
              <Skeleton className="h-7 w-24 rounded-xl" />
            </div>
            <SkeletonTable columns={6} rows={4} />
          </div>
        </div>
      ) : null}
      {overview?.school.schoolId === selectedSchool.schoolId && !overviewError ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {[
            { label: 'الطلاب', value: overview.metrics.students, icon: Users, tone: 'text-indigo-700 bg-indigo-50' },
            { label: 'الفصول', value: overview.metrics.classes, icon: Building2, tone: 'text-sky-700 bg-sky-50' },
            { label: 'المعلمون', value: overview.metrics.teachers, icon: GraduationCap, tone: 'text-amber-700 bg-amber-50' },
            { label: 'المشرفون', value: overview.metrics.supervisors, icon: UsersRound, tone: 'text-purple-700 bg-purple-50' },
            { label: 'اختبارات المدرسة', value: overview.metrics.schoolAssessments, icon: BookOpenCheck, tone: 'text-emerald-700 bg-emerald-50' },
            { label: 'فصول ذكية مكتملة', value: overview.metrics.completedSmartClasses, icon: Sparkles, tone: 'text-rose-700 bg-rose-50' },
          ].map(({ label, value, icon: Icon, tone }) => (
            <article key={label} className="min-w-0 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
              <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${tone}`}>
                <Icon size={18} />
              </div>
              <p className="mt-3 text-xs font-bold text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-black">{value}</p>
            </article>
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {navItems.some(item => item.id === 'assessments') && <button
          onClick={() => onNavigate('assessments')}
          className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-right shadow-2xs hover:border-indigo-400 hover:shadow-md transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <BookOpenCheck size={20} />
            </span>
            <span className="text-xs font-bold text-indigo-600 group-hover:translate-x-1 transition-transform">عرض الاختبارات ←</span>
          </div>
          <div className="mt-4">
            <h3 className="font-black text-slate-900">إدارة الاختبارات المركزية</h3>
            <p className="mt-1 text-xs text-slate-500">إنشاء الاختبارات وإسنادها إلى الطلاب ومتابعة النتائج.</p>
          </div>
        </button>}

        {navItems.some((item) => item.id === 'smart-classrooms') ? (
          <button
            onClick={() => onNavigate('smart-classrooms')}
            className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-right shadow-2xs hover:border-indigo-400 hover:shadow-md transition-all"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <Radio size={20} />
              </span>
              <span className="text-xs font-bold text-rose-600 group-hover:translate-x-1 transition-transform">عرض البث المباشر ←</span>
            </div>
            <div className="mt-4">
              <h3 className="font-black text-slate-900">الحصص التفاعلية الذكية</h3>
              <p className="mt-1 text-xs text-slate-500">متابعة الحصص المسجلة وفتح شاشة الحصة المباشرة.</p>
            </div>
          </button>
        ) : null}

        {navItems.some((item) => item.id === 'school-skills') ? (
          <button
            onClick={() => onNavigate('school-skills')}
            className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-right shadow-2xs hover:border-indigo-400 hover:shadow-md transition-all"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Activity size={20} />
              </span>
              <span className="text-xs font-bold text-emerald-600 group-hover:translate-x-1 transition-transform">رادار المهارات ←</span>
            </div>
            <div className="mt-4">
              <h3 className="font-black text-slate-900">رادار مهارات المدرسة</h3>
              <p className="mt-1 text-xs text-slate-500">أدلة المهارات من اختبارات المدرسة لكل مادة.</p>
            </div>
          </button>
        ) : null}

        {navItems.some(item => item.id === 'reports-export') && <button
          onClick={() => onNavigate('reports-export')}
          className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-right shadow-2xs hover:border-indigo-400 hover:shadow-md transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Download size={20} />
            </span>
            <span className="text-xs font-bold text-amber-600 group-hover:translate-x-1 transition-transform">تصدير التقارير ←</span>
          </div>
          <div className="mt-4">
            <h3 className="font-black text-slate-900">التصدير التنفيذي للبيانات</h3>
            <p className="mt-1 text-xs text-slate-500">تصدير كشوف الطلاب والدرجات بصيغة CSV العربية والـ PDF.</p>
          </div>
        </button>}
      </div>

      <div className="rounded-3xl border bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-black text-slate-900 text-lg">مقارنة أداء فصول المدرسة</h3>
            <p className="text-xs text-slate-500 mt-0.5">أعداد الطلاب والحصص ومتوسط الدرجات المسجلة لكل فصل، دون ادعاء إتقان.</p>
          </div>
          <span className="text-xs font-bold bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-xl">{classes.length} فصول معتمدة</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b">
              <tr>
                <th className="p-3 font-black">الفصل الدراسي</th>
                <th className="p-3 font-black">المرحلة / الصف</th>
                <th className="p-3 font-black">الطلاب</th>
                <th className="p-3 font-black">الحصص المكتملة</th>
                <th className="p-3 font-black">متوسط درجات الاختبارات</th>
                <th className="p-3 font-black">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-xs font-bold text-slate-500">
                    لا توجد فصول مفعلة للعرض حاليًا.
                  </td>
                </tr>
              ) : (
                classes.map((cls) => {
                  const classOverview = classOverviews[cls.id];
                  const canCountStudentsLocally = !search.trim() && studentTotal <= students.length;
                  const classStudentsCount = classOverview
                    ? classOverview.scope.studentCount
                    : canCountStudentsLocally
                    ? students.filter((s) => s.classId === cls.id).length
                    : null;
                  const canSmart = has('SCHOOL_SMART_CLASSROOM_VIEW') && selectedSchool.modules.includes('SMART_CLASSROOM');
                  const completedCount = canSmart
                    ? smartSessions.filter((s) => s.classId === cls.id && s.status === 'ended').length
                    : null;
                  const hasAggregate = has('SCHOOL_REPORTS_AGGREGATE_VIEW');
                  const hasAttempts = Boolean(classOverview && classOverview.assessment.attemptCount > 0);
                  const averageScore = hasAggregate && hasAttempts ? Math.round(classOverview!.assessment.averageScore) : null;
                  return (
                    <tr key={cls.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="p-3 font-bold text-slate-900">{cls.name}</td>
                      <td className="p-3 text-slate-600">{cls.code || '—'}</td>
                      <td className="p-3 font-bold text-indigo-700">{has('SCHOOL_STUDENTS_VIEW') && classStudentsCount !== null ? `${classStudentsCount} طلاب` : 'غير متاح'}</td>
                      <td className="p-3 text-slate-700">{completedCount !== null ? `${completedCount} حصة` : 'غير متاح'}</td>
                      <td className="p-3">
                        {averageScore !== null ? (
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-20 rounded-full bg-slate-100 overflow-hidden">
                              <div className="h-full rounded-full bg-indigo-500" style={{ width: `${averageScore}%` }}></div>
                            </div>
                            <span className="font-black">{averageScore}%</span>
                            <span className="text-slate-500">({classOverview.assessment.attemptCount} محاولة)</span>
                          </div>
                        ) : (
                          <span className="text-slate-500 font-bold">{hasAggregate ? 'غير مقاس بعد' : 'غير متاح'}</span>
                        )}
                      </td>
                      <td className="p-3">
                        <span className="inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-700">نشط</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <section aria-label="مركز تشغيل مدير المدرسة" className="mt-7 rounded-3xl border bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <BarChart3 size={18} className="text-indigo-700" />
          <h2 className="font-black">مركز التشغيل الأكاديمي</h2>
        </div>
        <p className="mt-2 text-xs font-bold leading-6 text-slate-500">
          من القائمة اختر تقارير المدرسة أو الحصص أو التدخلات، وفق صلاحياتك والعقد.
        </p>
      </section>
    </section>
  );
}
