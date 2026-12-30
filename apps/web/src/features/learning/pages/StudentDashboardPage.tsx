import { Bell, BookOpen, Calculator, ChevronLeft, ClipboardList, Target } from 'lucide-react';
import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { ParentLinkGuidance } from '../../parents/components/ParentLinkGuidance';
import { assessmentAssignmentClient, type LearnerAssessmentAssignment } from '../../assessment/api/assessment-assignment-client';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyPath } from '../../content/api/content-types';
import { lessonProgressSummaryClient } from '../api/learning-client';
import { QiyasCalculatorModal } from '../components/QiyasCalculatorModal';
import { StudentNextActionStrip } from '../components/StudentNextActionStrip';
import { useStudentExperience } from '../navigation';
import { PathsTab } from './dashboard/PathsTab';
import { MyCoursesTab } from './dashboard/MyCoursesTab';
import { SessionsTab } from './dashboard/SessionsTab';
import { SmartPathTab } from './dashboard/SmartPathTab';
import { MockExamsTab } from './dashboard/MockExamsTab';
import { FlashcardsTab } from './dashboard/FlashcardsTab';
import { QATab } from './dashboard/QATab';
import { MyRequestsTab } from './dashboard/MyRequestsTab';
import { StudyPlanPage } from './StudyPlanPage';
import { ReviewLibraryPage } from './ReviewLibraryPage';
import { AssessmentAssignmentsPage } from '../../assessment/pages/AssessmentAssignmentsPage';
import { AssessmentAvailabilityPage } from '../../assessment/pages/AssessmentAvailabilityPage';
import { AssessmentResultsPage } from '../../assessment/pages/AssessmentResultsPage';

import { StudentDashboardSidebar } from './StudentDashboardSidebar';
const ReportsPage = lazy(() => import('../../reporting/pages/ReportsPage').then(m => ({ default: m.ReportsPage })));
const tabAliases: Record<string, string> = {
  exams: 'quizzes',
  saher: 'quizzes',
  results: 'quizzes',
  assignments: 'school-tests',
  assessments: 'mock-exams',
  review: 'favorites',
};

export function StudentDashboardPage() {
  const { user, loading } = useAuth();
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab') || 'overview';
  const tab = Object.hasOwn(tabAliases, requestedTab) ? tabAliases[requestedTab] : requestedTab;
  const { enrolledPaths } = useStudentExperience();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const [paths, setPaths] = useState<TaxonomyPath[]>([]);
  const [assignments, setAssignments] = useState<LearnerAssessmentAssignment[]>([]);
  const [streakDays, setStreakDays] = useState(0);
  const [loadingData, setLoadingData] = useState(false);

  useEffect(() => {
    if (loading || !user || !user.roles.includes('student')) {
      setLoadingData(false);
      return;
    }
    let active = true;
    const controller = new AbortController();
    setLoadingData(true);

    Promise.allSettled([
      contentClient.taxonomyCore(controller.signal),
      tab === 'overview' ? assessmentAssignmentClient.mine(1, 4, controller.signal) : Promise.resolve(null),
      lessonProgressSummaryClient.achievements(controller.signal),
    ]).then(([taxResult, assignResult, achResult]) => {
      if (!active) return;
      if (taxResult.status === 'fulfilled') {
        setPaths(taxResult.value.paths || []);
      }
      if (assignResult.status === 'fulfilled' && assignResult.value) {
        setAssignments(assignResult.value.items || []);
      }
      if (achResult.status === 'fulfilled') {
        setStreakDays(achResult.value.summary?.streakDays ?? 0);
      }
      setLoadingData(false);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [loading, tab, user]);

  const studentUser = user && user.roles.includes('student') ? user : null;

  if (loading) {
    return (
      <main dir="rtl" className="p-10 text-center font-black text-slate-500">
        جاري التحقق من الحساب...
      </main>
    );
  }

  if (!user) {
    return (
      <main dir="rtl" className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-2xl font-black text-slate-900">سجّل الدخول لعرض لوحتك</h1>
        <p className="mt-2 text-sm font-bold leading-7 text-slate-500">
          لوحة الطالب تعرض مساراتك ودوراتك ونتائجك، وتحتاج إلى حساب مسجّل.
        </p>
        <Link
          to="/login"
          className="mt-5 inline-flex rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white"
        >
          تسجيل الدخول
        </Link>
      </main>
    );
  }

  if (!studentUser) {
    if (!searchParams.get('tab')) {
      if (user.roles.includes('admin')) return <Navigate replace to="/admin-dashboard" />;
      if (user.roles.includes('school_admin')) return <Navigate replace to="/school-director-dashboard" />;
      if (user.roles.includes('supervisor')) return <Navigate replace to="/supervisor-dashboard" />;
      if (user.roles.includes('teacher')) return <Navigate replace to="/school-teacher-dashboard" />;
      if (user.roles.includes('parent')) return <Navigate replace to="/parent-dashboard" />;
    }
    return (
      <main dir="rtl" className="p-10 text-center font-black text-rose-700">
        هذه الصفحة مخصصة للطالب.
      </main>
    );
  }

  const initials = studentUser.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('');

  const enrolledPathList = paths.filter((path) => enrolledPaths?.includes(path.id));
  const nextAssignment = assignments.find((assignment) => assignment.canStart || assignment.canResume);
  const overviewPaths = enrolledPathList.length > 0 ? enrolledPathList.slice(0, 3) : paths.slice(0, 3);

  return (
    <div dir="rtl" className="flex min-h-[calc(100vh-5rem)] bg-gray-50 overflow-x-hidden w-full max-w-full">
      <StudentDashboardSidebar
        studentUser={studentUser}
        initials={initials}
        tab={tab}
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
      />

      <main id="overview" dir="rtl" className="flex-1 min-w-0 p-4 lg:p-8 pb-24 lg:pb-8 w-full max-w-full lg:max-w-[calc(100vw-18rem)] overflow-x-hidden">
        {tab === 'paths' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <PathsTab paths={paths} />
          </div>
        ) : tab === 'my-courses' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <MyCoursesTab />
          </div>
        ) : tab === 'sessions' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <SessionsTab />
          </div>
        ) : tab === 'smart-path' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <SmartPathTab />
          </div>
        ) : tab === 'plan' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <StudyPlanPage embedded={true} />
          </div>
        ) : tab === 'reports' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <Suspense fallback={<div className="p-8 text-center text-slate-500">جاري تحميل التقارير...</div>}>
              <ReportsPage embedded={true} />
            </Suspense>
          </div>
        ) : tab === 'quizzes' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <AssessmentResultsPage embedded={true} />
          </div>
        ) : tab === 'school-tests' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <AssessmentAssignmentsPage embedded={true} />
          </div>
        ) : tab === 'platform-assessments' ? (
          <AssessmentAvailabilityPage embedded />
        ) : tab === 'mock-exams' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <MockExamsTab />
          </div>
        ) : tab === 'favorites' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <ReviewLibraryPage embedded={true} />
          </div>
        ) : tab === 'flashcards' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <FlashcardsTab key={studentUser.id} />
          </div>
        ) : tab === 'qa' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <QATab />
          </div>
        ) : tab === 'requests' ? (
          <div className="max-w-7xl mx-auto w-full min-w-0">
            <MyRequestsTab />
          </div>
        ) : (
          <div className="max-w-7xl mx-auto w-full min-w-0 space-y-6">
            {/* Greeting and notifications */}
            <header className="flex flex-col justify-between gap-3 rounded-3xl border border-gray-100 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:p-5">
              <div className="flex items-center gap-3.5">
                {studentUser.avatarUrl && studentUser.avatarUrl.trim() !== '' ? (
                  <img src={studentUser.avatarUrl} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-full border-2 border-amber-100 object-cover" />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-amber-100 bg-indigo-50 text-base font-black text-indigo-700">
                    {initials || 'ط'}
                  </div>
                )}
                <div>
                  <h1 className="text-xl font-black text-gray-900 sm:text-2xl">مرحباً يا بطل! 👋</h1>
                  <p className="mt-0.5 text-xs font-bold text-gray-500">جاهز تحقق أهدافك وتتفوق اليوم؟</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
                <div className="flex items-center gap-2.5 rounded-2xl border border-orange-100 bg-orange-50 px-3.5 py-2 shadow-xs">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-base shadow-xs">🔥</div>
                  <div>
                    <div className="text-[10px] font-black text-orange-600">شريط الاستمرارية</div>
                    <div className="text-sm font-black text-orange-700 leading-tight">
                      {streakDays === 1 ? 'يوم واحد متتالي' : `${streakDays} أيام متتالية`}
                    </div>
                  </div>
                </div>
                <Link
                  to="/notifications"
                  className="inline-flex items-center gap-2 rounded-2xl border border-orange-100 bg-orange-50/80 px-3.5 py-2.5 text-xs font-black text-orange-700 hover:bg-orange-100 transition"
                >
                  <Bell size={16} />
                  <span>الإشعارات</span>
                </Link>
              </div>
            </header>

            <div data-testid="student-today-focus">
              <StudentNextActionStrip
                kicker="خطوتك اليوم"
                title={nextAssignment?.title || 'تابع تعلمك'}
                description={nextAssignment
                  ? 'اختبار موجه ينتظرك في الاختبارات المدرسية.'
                  : 'افتح المسار الذكي لعرض توصياتك حسب أدائك.'}
                primaryLabel={nextAssignment ? 'افتح الاختبارات المدرسية' : 'افتح المسار الذكي'}
                primaryHref={nextAssignment ? '/dashboard?tab=school-tests' : '/dashboard?tab=smart-path'}
                tone="emerald"
              />
            </div>

            <section aria-label="متابعة الاستعداد للاختبار" className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/40">
              <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-start gap-3"><Target size={24} className="mt-1 shrink-0 text-indigo-700 dark:text-indigo-300"/><div><h2 className="font-black text-indigo-950 dark:text-indigo-100">هل أنا مستعد للاختبار؟</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">شاهد شواهد تعلمك وتغطية الهدف، واعرف المهارات التي تحتاج دعمًا أو قياسًا جديدًا. لا يصدر حكم جاهزية بلا دليل كافٍ.</p></div></div><Link to="/dashboard?tab=smart-path" className="rounded-xl bg-indigo-700 px-4 py-3 text-sm font-bold text-white">اعرف وضعك والخطوة التالية</Link></div>
            </section>

            {/* 3. Student Tools: Qiyas Calculator & Parent Link Guidance */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
              <div
                onClick={() => setShowCalculator(true)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    setShowCalculator(true);
                  }
                }}
                className="group rounded-2xl border border-indigo-100 dark:border-indigo-900/60 bg-gradient-to-r from-indigo-50/70 via-indigo-50/40 to-white dark:from-indigo-950/60 dark:via-slate-900 dark:to-slate-900 p-4 shadow-xs hover:border-indigo-200 dark:hover:border-indigo-800 hover:shadow-md transition cursor-pointer flex items-center justify-between"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-black shrink-0 shadow-sm group-hover:scale-105 transition-transform">
                    <Calculator size={22} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-black text-gray-900 dark:text-white text-sm sm:text-base truncate">حاسبة النسبة الموزونة</h3>
                      <span className="rounded-md bg-indigo-100 dark:bg-indigo-900/60 px-1.5 py-0.5 text-[10px] font-black text-indigo-700 dark:text-indigo-300">قياس</span>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 font-medium truncate mt-0.5">احسب نسبتك الموزونة وفرصتك بالجامعات السعودية.</p>
                  </div>
                </div>
                <div className="text-indigo-600 dark:text-indigo-300 bg-indigo-100/70 dark:bg-indigo-900/50 p-2 rounded-xl shrink-0 mr-2 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                  <ChevronLeft size={18} />
                </div>
              </div>

              {studentUser?.role === 'student' && studentUser.roles.every(role => role === 'student') ? <ParentLinkGuidance /> : null}
            </div>

            {/* 5. My Paths Progress (أكمل مساراتك) */}
            <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <BookOpen size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-gray-900">أكمل مساراتك التعليمية</h3>
                    <p className="text-xs font-bold text-gray-500">تابع تقدمك بالتأسيس والدورات والتدريبات</p>
                  </div>
                </div>
                <Link to="/dashboard?tab=paths" className="text-xs font-black text-indigo-600 hover:text-indigo-800">
                  عرض كل المسارات ←
                </Link>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {overviewPaths.length > 0 ? (
                  overviewPaths.map((path) => {
                    return (
                      <div
                        key={path.id}
                        data-testid={`overview-active-path-card-${path.id}`}
                        className="flex flex-col justify-between rounded-2xl border border-gray-100 bg-gray-50/60 p-4 transition hover:border-indigo-100 hover:bg-white hover:shadow-xs"
                      >
                        <div>
                          <div className="flex items-center justify-between mb-3">
                            <span className="rounded-lg bg-indigo-100/70 px-2 py-0.5 text-xs font-black text-indigo-800">
                              {path.code || path.name}
                            </span>
                            <span className="text-xs font-bold text-gray-500">الإنجاز غير متاح</span>
                          </div>
                          <h4 className="text-sm font-black text-gray-900">{path.name}</h4>
                          <p className="mt-2.5 text-xs text-gray-500">راجع تقدم الدورات ونتائج الاختبارات في صفحاتها.</p>
                        </div>
                        <Link
                          to={`/category/${path.id}`}
                          className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-gray-200 py-2 text-xs font-black text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 transition"
                        >
                          <span>متابعة التعلم</span>
                          <ChevronLeft size={14} />
                        </Link>
                      </div>
                    );
                  })
                ) : (
                  <div className="col-span-full py-6 text-center text-xs font-bold text-gray-400">
                    {loadingData ? 'جاري تحميل المسارات...' : 'لا توجد مسارات متاحة الآن.'}
                  </div>
                )}
              </div>
            </section>

            {/* 6. Assigned Quizzes (الاختبارات الموجهة لك) */}
            {assignments.length > 0 && (
              <section className="rounded-3xl border border-sky-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                      <ClipboardList size={18} />
                    </div>
                    <div>
                      <h3 className="text-base font-black text-gray-900">الاختبارات والتكليفات الموجهة لك</h3>
                      <p className="text-xs font-bold text-gray-500">مهام دراسية موجهة من المدرسة أو المعلم</p>
                    </div>
                  </div>
                  <Link to="/dashboard?tab=school-tests" className="text-xs font-black text-sky-700 hover:text-sky-900">
                    عرض الكل ←
                  </Link>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {assignments.map((item) => (
                    <div
                      key={item.assignmentId}
                      className="flex flex-col justify-between rounded-2xl border border-sky-100 bg-sky-50/30 p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="rounded-md bg-sky-100 px-2 py-0.5 text-[10px] font-black text-sky-800">
                            موجّه لك
                          </span>
                          <span className="text-[11px] font-bold text-gray-500">
                            محاولات: {item.attemptCount} / {item.maxAttempts}
                          </span>
                        </div>
                        <h4 className="text-sm font-black text-gray-900">{item.title}</h4>
                        {item.supervisorMessage && (
                          <p className="mt-1 text-xs text-gray-500">{item.supervisorMessage}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

          </div>
        )}
      </main>

        {/* Qiyas Calculator Modal */}
        <QiyasCalculatorModal
          isOpen={showCalculator}
          onClose={() => setShowCalculator(false)}
        />
      </div>
  );
}
