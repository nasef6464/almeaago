import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Link,
  matchPath,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';

import { AppErrorBoundary } from './AppErrorBoundary';
import { AuthModal } from '../features/auth/components/AuthModal';
import { useAuth } from '../features/auth/state/AuthProvider';
import { RequireRole } from '../features/auth/components/RequireRole';
import { hasPersona } from '../features/auth/utils/role-guard';
import { PwaInstallBanner } from '../features/presentation/PwaInstallBanner';
import { PublicLandingPage } from '../features/public/pages/PublicLandingPage';
import { LegacySiteFooter, showPublicFooter } from '../features/public/components/LegacySiteFooter';
import { Header as OriginalHeader } from '../features/public/header/OriginalHeader';
import { StudentNavigationProvider, StudentPathBar } from '../features/learning/navigation';
import { StudentLiveClassNotice } from '../features/classroom/components/StudentLiveClassNotice';
import { isCoursePlayerRoute } from '../features/learning/utils/coursePlayerRoute';

import { PlatformFontBootstrap } from '../features/presentation/PlatformFontBootstrap';
import { AnnouncementAdsOverlay } from '../features/presentation/AnnouncementAdsOverlay';
import { isHomepageLocation, isPlatformFontsLocation } from '../features/presentation/navigation';

// Lazy-load route modules without changing the role and refresh contracts.
// AuthProvider wraps App in main.tsx, so route chunks never gate auth init;
// keeping parent/supervisor/courses/mock-exams out of the entry chunk saves
// every student/visitor from downloading dashboards they may never open.
const SupervisorDashboardPage = React.lazy(() => import('../features/organizations/pages/SupervisorDashboardPage').then(m => ({ default: m.SupervisorDashboardPage })));
const ParentDashboardPage = React.lazy(() => import('../features/parents/pages/ParentDashboardPage').then(m => ({ default: m.ParentDashboardPage })));
const CoursesPage = React.lazy(() => import('../features/public/pages/CoursesPage').then(m => ({ default: m.CoursesPage })));
const MockExamsPage = React.lazy(() => import('../features/public/header/pages/MockExamsPage').then(m => ({ default: m.MockExamsPage })));
const ChatWidget = React.lazy(() => import('../features/ai/components/ChatWidget').then(m => ({ default: m.ChatWidget })));
const FloatingContactWidget = React.lazy(() => import('../features/support/FloatingContactWidget').then(m => ({ default: m.FloatingContactWidget })));
const AssessmentAttemptPage = React.lazy(() => import('../features/assessment/pages/AssessmentAttemptPage').then(m => ({ default: m.AssessmentAttemptPage })));
const AssessmentResultsPage = React.lazy(() => import('../features/assessment/pages/AssessmentResultsPage').then(m => ({ default: m.AssessmentResultsPage })));
const AssessmentAvailabilityPage = React.lazy(() => import('../features/assessment/pages/AssessmentAvailabilityPage').then(m => ({ default: m.AssessmentAvailabilityPage })));
const SelfQuizPage = React.lazy(() => import('../features/assessment/pages/SelfQuizPage').then(m => ({ default: m.SelfQuizPage })));
const AssessmentAssignmentsPage = React.lazy(() => import('../features/assessment/pages/AssessmentAssignmentsPage').then(m => ({ default: m.AssessmentAssignmentsPage })));
const ReviewLibraryPage = React.lazy(() => import('../features/learning/pages/ReviewLibraryPage').then(m => ({ default: m.ReviewLibraryPage })));
const ReviewPracticePage = React.lazy(() => import('../features/learning/pages/ReviewPracticePage').then(m => ({ default: m.ReviewPracticePage })));
const CourseView = React.lazy(() => import('../features/learning/pages/CourseView').then(m => ({ default: m.CourseView })));
const CourseOwnerPreviewPage = React.lazy(() => import('../features/learning/pages/CourseOwnerPreviewPage').then(m => ({ default: m.CourseOwnerPreviewPage })));
const LearningSpacePage = React.lazy(() => import('../features/learning/pages/LearningSpacePage').then(m => ({ default: m.LearningSpacePage })));
const StudyPlanPage = React.lazy(() => import('../features/learning/pages/StudyPlanPage').then(m => ({ default: m.StudyPlanPage })));
const PublicBarcodeAssessmentPage = React.lazy(() => import('../features/assessment/pages/PublicBarcodeAssessmentPage').then(m => ({ default: m.PublicBarcodeAssessmentPage })));
const CheckoutPage = React.lazy(() => import('../features/commerce/pages/CheckoutPage').then(m => ({ default: m.CheckoutPage })));
const LiveAssessmentJoinPage = React.lazy(() => import('../features/assessment/pages/LiveAssessmentJoinPage').then(m => ({ default: m.LiveAssessmentJoinPage })));
const RewardsAdminPage = React.lazy(() => import('../features/rewards/components/RewardsAdminPage'));
const AdminDashboardShell = React.lazy(() => import('../features/content/components/AdminDashboardShell').then(m => ({ default: m.AdminDashboardShell })));
const NotificationInboxPage = React.lazy(() => import('../features/notifications/pages/NotificationInboxPage').then(m => ({ default: m.NotificationInboxPage })));
const CertificatePage = React.lazy(() => import('../features/organizations/pages/CertificatePage').then(m => ({ default: m.CertificatePage })));
const ProfilePage = React.lazy(() => import('../features/auth/pages/ProfilePage').then(m => ({ default: m.ProfilePage })));
const AchievementsPage = React.lazy(() => import('../features/learning/pages/AchievementsPage').then(m => ({ default: m.AchievementsPage })));
const StudentDashboardPage = React.lazy(() => import('../features/learning/pages/StudentDashboardPage').then(m => ({ default: m.StudentDashboardPage })));
const SchoolsPitchPage = React.lazy(() => import('../features/public/pages/SchoolsPitchPage').then(m => ({ default: m.SchoolsPitchPage })));
const BlogPage = React.lazy(() => import('../features/public/header/pages/BlogPage').then(m => ({ default: m.BlogPage })));
const RedeemCodePage = React.lazy(() => import('../features/commerce/pages/RedeemCodePage').then(m => ({ default: m.RedeemCodePage })));
const LegacyCategoryPage = React.lazy(() => import('../features/public/header/pages/LegacyCategoryPage').then(m => ({ default: m.LegacyCategoryPage })));
const ForgotPasswordPage = React.lazy(() => import('../features/auth/pages/ForgotPasswordPage').then(m => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = React.lazy(() => import('../features/auth/pages/ResetPasswordPage').then(m => ({ default: m.ResetPasswordPage })));
const VerifyEmailPage = React.lazy(() => import('../features/auth/pages/VerifyEmailPage').then(m => ({ default: m.VerifyEmailPage })));
const StaticInfoPage = React.lazy(() => import('../features/public/pages/StaticInfoPage').then(m => ({ default: m.StaticInfoPage })));
const CartPage = React.lazy(() => import('../features/public/header/commerce/CartPage').then(m => ({ default: m.CartPage })));
const ContentAdminPage = React.lazy(() => import('../features/content/pages/ContentAdminPage').then(m => ({ default: m.ContentAdminPage })));
const AdminOverviewPage = React.lazy(() => import('../features/content/pages/AdminOverviewPage').then(m => ({ default: m.AdminOverviewPage })));
const AssessmentAdminPage = React.lazy(() => import('../features/assessment/pages/AssessmentAdminPage').then(m => ({ default: m.AssessmentAdminPage })));
const PreparedQuizAdminPage = React.lazy(() => import('../features/assessment/pages/PreparedQuizAdminPage').then(m => ({ default: m.PreparedQuizAdminPage })));
const CommerceAdminPage = React.lazy(() => import('../features/commerce/pages/CommerceAdminPage').then(m => ({ default: m.CommerceAdminPage })));
const UsersAdminPage = React.lazy(() => import('../features/auth/pages/UsersAdminPage').then(m => ({ default: m.UsersAdminPage })));
const SchoolsAdminPage = React.lazy(() => import('../features/organizations/pages/SchoolsAdminPage').then(m => ({ default: m.SchoolsAdminPage })));
const NotificationsAdminPage = React.lazy(() => import('../features/notifications/pages/NotificationsAdminPage').then(m => ({ default: m.NotificationsAdminPage })));
const ClassroomContractsAdminPage = React.lazy(() => import('../features/classroom/pages/ClassroomContractsAdminPage').then(m => ({ default: m.ClassroomContractsAdminPage })));
const AiAdminPage = React.lazy(() => import('../features/ai/pages/AiAdminPage').then(m => ({ default: m.AiAdminPage })));
const OwnerReportsPage = React.lazy(() => import('../features/reporting/pages/OwnerReportsPage').then(m => ({ default: m.OwnerReportsPage })));
const ReportsPage = React.lazy(() => import('../features/reporting/pages/ReportsPage').then(m => ({ default: m.ReportsPage })));
const OperationsAdminPage = React.lazy(() => import('../features/operations/pages/OperationsAdminPage').then(m => ({ default: m.OperationsAdminPage })));
const TaxonomyAdminPage = React.lazy(() => import('../features/taxonomy/pages/TaxonomyAdminPage').then(m => ({ default: m.TaxonomyAdminPage })));
const SkillsAdminPage = React.lazy(() => import('../features/taxonomy/pages/SkillsAdminPage').then(m => ({ default: m.SkillsAdminPage })));
const QuestionBankAdminPage = React.lazy(() => import('../features/questionbank/pages/QuestionBankAdminPage').then(m => ({ default: m.QuestionBankAdminPage })));
const AnnouncementAdsAdminPage = React.lazy(() => import('../features/presentation/AnnouncementAdsAdminPage').then(m => ({ default: m.AnnouncementAdsAdminPage })));
const PlatformIntegrationsAdminPage = React.lazy(() => import('../features/operations/pages/PlatformIntegrationsAdminPage').then(m => ({ default: m.PlatformIntegrationsAdminPage })));
const BackupAdminPage = React.lazy(() => import('../features/operations/pages/BackupAdminPage').then(m => ({ default: m.BackupAdminPage })));
const PlatformFontsPage = React.lazy(() => import('../features/presentation/PlatformFontsPage').then(m => ({ default: m.PlatformFontsPage })));
const HomepagePage = React.lazy(() => import('../features/presentation/HomepagePage').then(m => ({ default: m.HomepagePage })));

const SchoolDirectorDashboardPage = React.lazy(() => import('../features/organizations/pages/SchoolDirectorDashboardPage').then(m => ({ default: m.SchoolDirectorDashboardPage })));
const TeacherWorkspacePage = React.lazy(() => import('../features/organizations/pages/TeacherWorkspacePage').then(m => ({ default: m.TeacherWorkspacePage })));
const PlatformTrainerDashboardPage = React.lazy(() => import('../features/organizations/pages/PlatformTrainerDashboardPage').then(m => ({ default: m.PlatformTrainerDashboardPage })));
const ClassroomTeacherPage = React.lazy(() => import('../features/classroom/pages/ClassroomTeacherPage').then(m => ({ default: m.ClassroomTeacherPage })));
const ClassroomProjectorPage = React.lazy(() => import('../features/classroom/pages/ClassroomProjectorPage').then(m => ({ default: m.ClassroomProjectorPage })));
const ClassroomJoinPage = React.lazy(() => import('../features/classroom/pages/ClassroomJoinPage').then(m => ({ default: m.ClassroomJoinPage })));
const ClassroomStudentPage = React.lazy(() => import('../features/classroom/pages/ClassroomStudentPage').then(m => ({ default: m.ClassroomStudentPage })));
const SchoolInterventionsPage = React.lazy(() => import('../features/learning/pages/SchoolInterventionsPage').then(m => ({ default: m.SchoolInterventionsPage })));
const BookSessionPage = React.lazy(() => import('../features/learning/pages/BookSessionPage'));
const QAPage = React.lazy(() => import('../features/learning/pages/QAPage'));
const LiveSessionsPage = React.lazy(() => import('../features/learning/pages/LiveSessionsPage'));
const LiveSessionLobbyPage = React.lazy(() => import('../features/learning/pages/LiveSessionLobbyPage'));
const MyRequestsPage = React.lazy(() => import('../features/learning/pages/MyRequestsPage'));
const QuizGeneratorPage = React.lazy(() => import('../features/questionbank/pages/QuizGeneratorPage'));

function normalizeLegacyPathSlug(raw: string): string {
  const map: Record<string, string> = {
    p_qudrat: 'qudrat',
    p_tahsili: 'tahsili',
    p_nafes: 'nafes',
    p_step: 'step',
  };
  return map[raw] || raw;
}

function LegacyResultsRedirect() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const attempt = params.get('attempt') || params.get('attemptId') || '';
  const view = params.get('view') || '';
  if (attempt) {
    const next = view ? `?view=${encodeURIComponent(view)}` : '';
    return <Navigate replace to={`/assessment-results/${encodeURIComponent(attempt)}${next}`} />;
  }
  return <Navigate replace to="/assessment-results" />;
}

function LegacyQuizRedirect() {
  const { quizId = '' } = useParams();
  const location = useLocation();
  if (!quizId) {
    return <Navigate replace to="/assessments" />;
  }
  return <Navigate replace to={`/assessments/${encodeURIComponent(quizId)}/start${location.search}`} />;
}

function LegacyCategorySubrouteRedirect({ mode }: { mode: 'packages' | 'subject' }) {
  const { pathId = '', subjectId = '' } = useParams();
  const normalized = normalizeLegacyPathSlug(pathId);
  if (mode === 'packages') {
    return <Navigate replace to={`/category/${encodeURIComponent(normalized)}?tab=packages`} />;
  }
  return (
    <Navigate
      replace
      to={`/category/${encodeURIComponent(normalized)}?subject=${encodeURIComponent(subjectId)}&tab=skills`}
    />
  );
}

type ModalMode = 'login' | 'signup' | null;

function RouteLoadingFallback() {
  return (
    <div dir="rtl" className="min-h-[40vh] flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
      <p className="mt-4 text-sm font-bold text-slate-500">جاري تحميل الصفحة...</p>
    </div>
  );
}

function NotFoundPage() {
  useEffect(() => {
    const previousTitle = document.title;
    const robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const previousRobots = robots?.content;

    document.title = 'الصفحة غير موجودة | منصة المئة';
    if (robots) robots.content = 'noindex, follow';

    return () => {
      document.title = previousTitle;
      if (robots && previousRobots !== undefined) robots.content = previousRobots;
    };
  }, []);

  return (
    <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 px-4 py-16">
      <section className="mx-auto max-w-xl rounded-3xl border border-slate-100 bg-white p-7 text-center shadow-sm">
        <div className="text-xs font-black text-indigo-600">404</div>
        <h1 className="mt-2 text-2xl font-black text-slate-950">الصفحة غير موجودة</h1>
        <p className="mt-2 text-sm font-bold leading-7 text-slate-500">تحقق من الرابط أو ارجع للصفحة الرئيسية.</p>
        <Link to="/" className="mt-5 inline-flex rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white">العودة للرئيسية</Link>
      </section>
    </main>
  );
}

// Every platform-admin route goes through the shared role guard before the
// shell (or any admin page inside it) mounts: guests are sent to login with
// a return path and signed-in non-admins get an explicit denial. The shell
// alone only hid some nav items while still rendering its children.
function PlatformAdminRoute({ children }: { children: React.ReactNode }) {
  return (
    <RequireRole allowed={['admin']}>
      <AdminDashboardShell>{children}</AdminDashboardShell>
    </RequireRole>
  );
}

// Authoring surfaces whose backend already scopes a teacher/trainer to their
// own records and assigned path/subject (content, question bank, assessments).
// Taxonomy/skills stay admin-only: their backend mutations are admin-only, so
// opening the route would only render a dead page for a trainer.
function TrainerAuthoringRoute({ children }: { children: React.ReactNode }) {
  return (
    <RequireRole allowed={['trainer']}>
      <AdminDashboardShell>{children}</AdminDashboardShell>
    </RequireRole>
  );
}

function LegacySchoolDirectorRedirect() {
  const { hash, search } = useLocation();
  return <Navigate replace to={{ pathname: '/school-director-dashboard', search, hash }} />;
}

function LegacyPricingRedirect() {
  const { hash, search } = useLocation();
  return <Navigate replace to={{ pathname: hash === '#vouchers' ? '/redeem' : '/courses', search }} />;
}

const PUBLIC_CANONICAL_PATHS = new Set([
  '/',
  '/courses',
  '/for-schools',
  '/schools',
  '/blog',
  '/mock-exams',
  '/quizzes',
  '/terms',
  '/privacy',
  '/about',
  '/contact',
  '/faq',
]);

const PUBLIC_INDEXABLE_PATTERNS = [
  ...PUBLIC_CANONICAL_PATHS,
  '/category/:pathId',
  '/category/:pathId/packages',
  '/category/:pathId/:subjectId',
  '/path/:pathId',
  '/paths/:pathId',
  '/course/:courseId',
];

const NON_INDEXABLE_ROUTE_PATTERNS = [
  '/login', '/signup', '/forgot-password', '/reset-password', '/verify-email',
  '/dashboard', '/admin-dashboard/*', '/admin/*', '/section/:catId',
  '/school-teacher-dashboard/*', '/school-director', '/school-director-dashboard/*',
  '/instructor-dashboard', '/trainer-dashboard', '/coach-dashboard', '/supervisor-dashboard/*',
  '/parent-dashboard', '/classroom/*', '/quiz', '/quiz/*', '/results',
  '/assessment-results/*', '/assessment-attempts/*', '/assessment-assignments',
  '/assessments/*', '/my-quizzes', '/my-requests', '/reports', '/profile',
  '/favorites', '/review/*', '/plan', '/notifications', '/achievements',
  '/cart', '/checkout', '/live-assessment', '/barcode-test/*', '/b/*',
  '/certificate/*', '/verify/*',
  '/learning', '/learning/*', '/qa', '/book-session', '/live-sessions', '/live-sessions/*',
];

const CANONICAL_ORIGIN = 'https://almeaago.vercel.app';

export function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [manualMode, setManualMode] = useState<ModalMode>(null);

  useEffect(() => {
    const normalizedPath = location.pathname === '/' ? '/' : location.pathname.replace(/\/+$/, '');
    const isPublicIndexable = PUBLIC_INDEXABLE_PATTERNS.some((pattern) => Boolean(matchPath({ path: pattern, end: true }, normalizedPath)));
    const isNonIndexable = NON_INDEXABLE_ROUTE_PATTERNS.some((pattern) => Boolean(matchPath({ path: pattern, end: !pattern.endsWith('/*') }, normalizedPath)));
    const robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (robots) {
      if (isPublicIndexable) robots.content = 'index, follow';
      else if (isNonIndexable) robots.content = 'noindex, nofollow';
      else robots.content = 'noindex, follow';
    }
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (PUBLIC_CANONICAL_PATHS.has(normalizedPath)) {
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      canonical.href = `${CANONICAL_ORIGIN}${normalizedPath}`;
    } else if (canonical) {
      canonical.remove();
    }
  }, [location.pathname]);

  const routeMode = useMemo<ModalMode>(() => {
    if (location.pathname === '/signup') return 'signup';
    if (location.pathname === '/login') return 'login';
    const authQuery = new URLSearchParams(location.search).get('auth');
    if (authQuery === 'signup') return 'signup';
    if (authQuery === 'login') return 'login';
    return null;
  }, [location.pathname, location.search]);

  const modalMode = manualMode ?? routeMode;

  useEffect(() => {
    if (loading || !user || location.pathname !== '/login') {
      return;
    }

    const params = new URLSearchParams(location.search);
    if (params.get('oauth_provider') !== 'google') {
      return;
    }

    const returnTo = params.get('oauth_return') || '/';
    if (
      returnTo.startsWith('/') &&
      !returnTo.startsWith('//') &&
      !returnTo.includes('\\') &&
      !/[\r\n]/.test(returnTo)
    ) {
      navigate(returnTo, { replace: true });
    } else {
      navigate('/', { replace: true });
    }
  }, [loading, location.pathname, location.search, navigate, user]);

  const consumeAuthIntent = useCallback(() => setManualMode(null), []);
  const closeModal = useCallback(() => {
    setManualMode(null);
    if (location.pathname === '/login' || location.pathname === '/signup') {
      navigate('/', { replace: true });
    } else if (routeMode) {
      const params = new URLSearchParams(location.search);
      params.delete('auth');
      const query = params.toString();
      navigate(location.pathname + (query ? '?' + query : '') + location.hash, { replace: true });
    }
  }, [location.pathname, location.search, location.hash, navigate, routeMode]);


  const inAdminWorkspace = location.pathname.startsWith('/admin-dashboard');
  const inAssessmentResult = /^\/assessment-results\/[^/]+\/?$/.test(location.pathname);
  const inCoursePlayer = isCoursePlayerRoute(location.pathname, location.search);
  const hideSiteHeader = inCoursePlayer || inAssessmentResult || inAdminWorkspace || location.pathname.endsWith('/projector') || location.pathname === '/quiz';

  return (
    <StudentNavigationProvider>
      <PlatformFontBootstrap />
      <AppErrorBoundary>
        {!hideSiteHeader ? (
          <>
            <OriginalHeader
              requestedAuthMode={modalMode}
              onAuthIntentConsumed={consumeAuthIntent}
              onAuthClose={closeModal}
            />
            <StudentPathBar />
            <StudentLiveClassNotice />
          </>
        ) : null}

        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
        <Route path="/" element={<PublicLandingPage onAuth={setManualMode} />} />
        <Route path="/login" element={<PublicLandingPage onAuth={setManualMode} />} />
        <Route path="/signup" element={<PublicLandingPage onAuth={setManualMode} />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/terms" element={<StaticInfoPage kind="terms" />} />
        <Route path="/privacy" element={<StaticInfoPage kind="privacy" />} />
        <Route path="/about" element={<StaticInfoPage kind="about" />} />
        <Route path="/contact" element={<StaticInfoPage kind="contact" />} />
        <Route path="/faq" element={<StaticInfoPage kind="faq" />} />
        <Route path="/notifications" element={<NotificationInboxPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/dashboard" element={<RequireRole allowed={['student']}><StudentDashboardPage /></RequireRole>} />
        <Route path="/courses" element={<CoursesPage />} />
        {/* Courses are bought from the course page. The old tier/membership pricing page is retired. */}
        <Route path="/pricing" element={<LegacyPricingRedirect />} />
        <Route path="/memberships" element={<LegacyPricingRedirect />} />
        <Route path="/redeem" element={<RedeemCodePage />} />
        <Route path="/for-schools" element={<SchoolsPitchPage />} />
        <Route path="/schools" element={<SchoolsPitchPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/blog" element={<BlogPage />} />
        <Route path="/mock-exams" element={<MockExamsPage />} />
        <Route path="/quizzes" element={<MockExamsPage />} />
        <Route path="/admin-dashboard" element={<PlatformAdminRoute>{isHomepageLocation(location) ? <HomepagePage /> : isPlatformFontsLocation(location) ? <PlatformFontsPage /> : new URLSearchParams(location.search).get('tab') === 'skills' ? <SkillsAdminPage /> : <AdminOverviewPage />}</PlatformAdminRoute>} />
        <Route path="/admin-dashboard/homepage" element={<PlatformAdminRoute><HomepagePage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/platform-fonts" element={<PlatformAdminRoute><PlatformFontsPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/content" element={<TrainerAuthoringRoute><ContentAdminPage /></TrainerAuthoringRoute>} />
        <Route path="/admin-dashboard/taxonomy" element={<PlatformAdminRoute><TaxonomyAdminPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/questions" element={<TrainerAuthoringRoute><QuestionBankAdminPage /></TrainerAuthoringRoute>} />
        <Route path="/admin-dashboard/assessments" element={<TrainerAuthoringRoute><AssessmentAdminPage /></TrainerAuthoringRoute>} />
        <Route path="/admin-dashboard/assessments/:assessmentId/prepared" element={<PlatformAdminRoute><PreparedQuizAdminPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/rewards" element={<PlatformAdminRoute><RewardsAdminPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/commerce" element={<PlatformAdminRoute><CommerceAdminPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/users" element={<PlatformAdminRoute><UsersAdminPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/trainers" element={<PlatformAdminRoute><UsersAdminPage defaultRoleFilter="platform_trainer" pageTitle="إدارة المدربين والمعلمين" /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/schools" element={<PlatformAdminRoute><SchoolsAdminPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/notifications" element={<PlatformAdminRoute><NotificationsAdminPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/classroom" element={<PlatformAdminRoute><ClassroomContractsAdminPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/ai" element={<PlatformAdminRoute><AiAdminPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/reports" element={<PlatformAdminRoute><OwnerReportsPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/operations" element={<PlatformAdminRoute><OperationsAdminPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/announcements" element={<PlatformAdminRoute><AnnouncementAdsAdminPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/integrations" element={<PlatformAdminRoute><PlatformIntegrationsAdminPage /></PlatformAdminRoute>} />
        <Route path="/admin-dashboard/backups" element={<PlatformAdminRoute><BackupAdminPage /></PlatformAdminRoute>} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/assessments" element={<AssessmentAvailabilityPage />} />
        <Route path="/quiz" element={<SelfQuizPage />} />
        <Route path="/assessment-assignments" element={<AssessmentAssignmentsPage />} />
        <Route path="/barcode-test" element={<PublicBarcodeAssessmentPage />} />
        <Route path="/barcode-test/:slug" element={<PublicBarcodeAssessmentPage />} />
        <Route path="/b" element={<PublicBarcodeAssessmentPage />} />
        <Route path="/b/:slug" element={<PublicBarcodeAssessmentPage />} />
        <Route path="/live-assessment" element={<LiveAssessmentJoinPage />} />
        <Route path="/quiz/:quizId" element={<LegacyQuizRedirect />} />
        <Route path="/assessments/:assessmentId/start" element={<AssessmentAttemptPage />} />
        <Route path="/assessment-attempts/:attemptId" element={<AssessmentAttemptPage />} />
        <Route path="/assessment-results" element={<AssessmentResultsPage />} />
        <Route path="/assessment-results/:attemptId" element={<AssessmentResultsPage />} />
        <Route path="/results" element={<LegacyResultsRedirect />} />
        <Route path="/my-quizzes" element={<AssessmentResultsPage />} />
        <Route path="/my-requests" element={<MyRequestsPage />} />
        <Route path="/qa" element={<QAPage />} />
        <Route path="/book-session" element={<BookSessionPage />} />
        <Route path="/live-sessions" element={<LiveSessionsPage />} />
        <Route path="/live-sessions/:lessonId" element={<LiveSessionLobbyPage />} />
        <Route path="/admin/quiz-gen" element={<RequireRole allowed={['admin', 'teacher']}><QuizGeneratorPage /></RequireRole>} />
        <Route path="/learning" element={<LearningSpacePage />} />
        <Route path="/category/:pathId" element={<LegacyCategoryPage />} />
        <Route path="/category/:pathId/packages" element={<LegacyCategorySubrouteRedirect mode="packages" />} />
        <Route path="/category/:pathId/:subjectId" element={<LegacyCategorySubrouteRedirect mode="subject" />} />
        <Route path="/section/:catId" element={<Navigate replace to="/dashboard" />} />
        <Route path="/path/:pathId" element={<LegacyCategoryPage />} />
        <Route path="/paths/:pathId" element={<LegacyCategoryPage />} />
        <Route path="/learning/courses/:courseId" element={<CourseView />} />
        <Route path="/course/:courseId" element={<CourseView />} />
        <Route path="/course-preview/:courseId" element={<CourseOwnerPreviewPage />} />
        <Route path="/review" element={<ReviewLibraryPage />} />
        <Route path="/favorites" element={<ReviewLibraryPage />} />
        <Route path="/review/practice" element={<ReviewPracticePage />} />
        <Route path="/plan" element={<StudyPlanPage />} />
        <Route path="/school-teacher-dashboard" element={<RequireRole allowed={['teacher', 'admin']}><TeacherWorkspacePage /></RequireRole>} />
        <Route path="/school-teacher-dashboard/classroom" element={<RequireRole allowed={['teacher', 'admin']}><ClassroomTeacherPage /></RequireRole>} />
        <Route path="/classroom/teacher" element={<RequireRole allowed={['teacher', 'admin']}><ClassroomTeacherPage /></RequireRole>} />
        <Route path="/classroom/:sessionId/teacher" element={<RequireRole allowed={['teacher', 'admin']}><ClassroomTeacherPage /></RequireRole>} />
        <Route path="/instructor-dashboard" element={<RequireRole allowed={['trainer']}><PlatformTrainerDashboardPage /></RequireRole>} />
        <Route path="/trainer-dashboard" element={<RequireRole allowed={['trainer']}><PlatformTrainerDashboardPage /></RequireRole>} />
        <Route path="/coach-dashboard" element={<RequireRole allowed={['trainer']}><PlatformTrainerDashboardPage /></RequireRole>} />
        <Route path="/classroom/join" element={<ClassroomJoinPage />} />
        <Route path="/classroom/:sessionId" element={<ClassroomStudentPage />} />
        <Route path="/classroom/:sessionId/projector" element={<ClassroomProjectorPage />} />
        <Route path="/supervisor-dashboard" element={<RequireRole allowed={['supervisor']}><SupervisorDashboardPage /></RequireRole>} />
        <Route path="/supervisor-dashboard/interventions" element={<RequireRole allowed={['supervisor', 'school_admin', 'admin']}><SchoolInterventionsPage /></RequireRole>} />
        <Route path="/school-director" element={<LegacySchoolDirectorRedirect />} />
        <Route path="/school-director-dashboard" element={<RequireRole allowed={['school_admin']}><SchoolDirectorDashboardPage /></RequireRole>} />
        <Route path="/school-director-dashboard/interventions" element={<RequireRole allowed={['supervisor', 'school_admin', 'admin']}><SchoolInterventionsPage /></RequireRole>} />
        <Route path="/certificate/:code" element={<CertificatePage />} />
        <Route path="/verify/cert/:code" element={<CertificatePage />} />
        <Route path="/verify/:code" element={<CertificatePage />} />
        <Route path="/parent-dashboard" element={<RequireRole allowed={['parent']}><ParentDashboardPage /></RequireRole>} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/achievements" element={<AchievementsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
        </Suspense>

        {!inCoursePlayer && showPublicFooter(location.pathname) ? <LegacySiteFooter /> : null}

        {!inCoursePlayer && <AnnouncementAdsOverlay />}
        {!inCoursePlayer && <PwaInstallBanner />}

        {!inCoursePlayer && !inAssessmentResult && location.pathname !== '/quiz' ? (
          <Suspense fallback={null}>
            <ChatWidget publicHomepage={location.pathname === '/'} belowDialogs={inAdminWorkspace} canPrepareBankDraft={hasPersona(user, 'admin')} />
            <FloatingContactWidget />
          </Suspense>
        ) : null}

        {hideSiteHeader ? (
          <AuthModal open={modalMode !== null} initialSignUp={modalMode === 'signup'} onClose={closeModal} />
        ) : null}
      </AppErrorBoundary>
    </StudentNavigationProvider>
  );
}
