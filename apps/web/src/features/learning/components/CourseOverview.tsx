import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { lessonProgressSummaryClient, type CourseCertificate } from '../api/learning-client';
import {
  DEFAULT_FEATURES,
  DEFAULT_OBJECTIVES,
  type CourseOverviewAssessment,
  type CourseOverviewData,
  type CourseOverviewFile,
  type CourseOverviewProps,
  type TabType,
} from './overview/courseOverviewTypes';
import { useCourseOverviewQA } from './overview/useCourseOverviewQA';
import { CourseOverviewHero } from './overview/CourseOverviewHero';
import { CourseOverviewSyllabusTab } from './overview/CourseOverviewSyllabusTab';
import {
  CourseOverviewDescriptionTab,
  CourseOverviewFilesTab,
  CourseOverviewTestsTab,
} from './overview/CourseOverviewSecondaryTabs';
import { CourseOverviewQaTab } from './overview/CourseOverviewQaTab';
import { CourseOverviewSidebarCard } from './overview/CourseOverviewSidebarCard';
import { CourseOverviewTrailerModal } from './overview/CourseOverviewTrailerModal';

export type {
  TabType,
  CourseOverviewFile,
  CourseOverviewAssessment,
  CourseOverviewData,
  CourseOverviewProps,
};

export function CourseOverview({
  course,
  initialTab = 'syllabus',
  onTabChange,
  onContinue,
  isStaffViewer = false,
  completedLessonIds: serverCompletedIds = null,
}: CourseOverviewProps) {
  const navigate = useNavigate();
  const { user, getCsrfToken } = useAuth();
  const [activeTab, setActiveTab] = useState<TabType>(initialTab);
  const [certificate, setCertificate] = useState<CourseCertificate | null>(null);
  const [certBusy, setCertBusy] = useState(false);
  const [certError, setCertError] = useState('');

  const qa = useCourseOverviewQA({ course, activeTab, user, getCsrfToken });

  const [isFavorite, setIsFavorite] = useState(() => {
    try {
      return localStorage.getItem(`course_fav_${course.id}`) === 'true';
    } catch {
      return false;
    }
  });
  const [shareNotice, setShareNotice] = useState('');
  const [showTrailerModal, setShowTrailerModal] = useState(false);
  const [expandedModules, setExpandedModules] = useState<string[]>(() =>
    course.modules.length > 0 ? [course.modules[0].id] : [],
  );

  const completedLessonIds = useMemo(() => new Set(serverCompletedIds || []), [serverCompletedIds]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleTabClick = (tab: TabType) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  const toggleModuleAccordion = (moduleId: string) => {
    setExpandedModules((prev) =>
      prev.includes(moduleId) ? prev.filter((id) => id !== moduleId) : [...prev, moduleId],
    );
  };

  const handleToggleFavorite = () => {
    const next = !isFavorite;
    setIsFavorite(next);
    try {
      localStorage.setItem(`course_fav_${course.id}`, String(next));
    } catch {
      // ignore
    }
  };

  const handleShareCourse = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: course.title,
          text: `انضم إلى دورة: ${course.title} على منصة المعا!`,
          url,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(url);
        setShareNotice('تم نسخ رابط الدورة بنجاح!');
        setTimeout(() => setShareNotice(''), 3000);
      } catch {
        setShareNotice('الرابط: ' + url);
      }
    }
  };

  const handleIssueCertificate = async () => {
    setCertBusy(true);
    setCertError('');
    try {
      const csrf = await getCsrfToken();
      const res = await lessonProgressSummaryClient.issueCertificate(course.id, csrf);
      setCertificate(res.certificate);
    } catch (err) {
      setCertError(err instanceof Error ? err.message : 'تعذر إصدار الشهادة.');
    } finally {
      setCertBusy(false);
    }
  };

  // Calculations
  const allLessons = useMemo(() => course.modules.flatMap((m) => m.lessons), [course.modules]);
  const totalLessonsCount = allLessons.length;
  const completedLessonsCount = allLessons.filter((l) => completedLessonIds.has(l.id)).length;
  const progressPercent = serverCompletedIds === null ? null : totalLessonsCount > 0 ? Math.round((completedLessonsCount / totalLessonsCount) * 100) : 0;

  const totalDurationMinutes = course.durationMinutes || Math.round(
    allLessons.reduce((acc, l) => acc + (l.durationSeconds || 0), 0) / 60,
  );
  const durationLabel = totalDurationMinutes >= 60
    ? `${Math.floor(totalDurationMinutes / 60)} ساعة و ${totalDurationMinutes % 60} د`
    : `${totalDurationMinutes} دقيقة`;

  const videoLessonsCount = allLessons.filter((l) => l.type === 'video').length;
  const hasAccess = Boolean(course.access?.allowed ?? isStaffViewer);
  const coursePrice = course.commerceOffer ? course.commerceOffer.priceMinor / 100 : Number(course.price || 0);
  const rawCurrency = course.commerceOffer?.currency || course.currency || 'ر.س';
  const displayCurrency = rawCurrency === 'SAR' ? 'ر.س' : rawCurrency;
  const courseOriginalPrice = Number(course.originalPrice || 0);
  const hasDiscount = courseOriginalPrice > coursePrice && coursePrice > 0;
  // Commerce, not optional presentation metadata, determines the access label.
  const isFree = course.access?.configured === true && course.access.reason === 'free_product';
  const isPaid = course.access?.configured === true && ['paid_required', 'user_entitlement', 'school_entitlement'].includes(course.access.reason);
  const accessLabel = isFree ? 'دورة مجانية' : isPaid ? 'دورة مدفوعة' : 'حالة الاشتراك غير محددة';
  const firstPreview = allLessons.find((lesson) => lesson.isPreview);
  const priceLabel = isFree ? 'مجاناً' : isPaid && Number.isFinite(coursePrice) && coursePrice > 0 ? `${coursePrice} ${displayCurrency}` : isPaid ? 'السعر عند الشراء' : 'غير متاح';
  const audienceCount = Math.max(0, Math.floor(Number(course.studentsCount) || 0));
  const demoAudience = Math.max(0, Math.floor(Number(course.fakeStudentsCount) || 0));
  const displayRating = Math.max(0, Math.min(Number(course.rating) || 0, 5));
  const demoRating = Math.max(0, Math.min(Number(course.fakeRating) || 0, 5));

  const filesList = useMemo(() => course.files || course.presentation?.files || [], [course.files, course.presentation?.files]);
  const testsList = useMemo(() => {
    if (course.assessments && course.assessments.length > 0) return course.assessments;
    if (course.tests && course.tests.length > 0) return course.tests;
    if (course.presentation?.assessments && course.presentation.assessments.length > 0) return course.presentation.assessments;
    return [];
  }, [course.assessments, course.tests, course.presentation?.assessments]);

  const objectivesList = course.objectives && course.objectives.length > 0 ? course.objectives : DEFAULT_OBJECTIVES;
  const featuresList = course.features && course.features.length > 0 ? course.features : DEFAULT_FEATURES;

  return (
    <div className="min-h-screen bg-[#f6f8fc] dark:bg-slate-950 pb-20 relative font-sans text-right" dir="rtl">
      {/* Main Layout Grid */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 relative z-10 pt-5 sm:pt-7">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(300px,340px)] gap-5 xl:gap-8 items-start">
          {/* Main Content Column: Hero Showcase Card + Tabs */}
          <div className="min-w-0 space-y-5 lg:space-y-6">
            <CourseOverviewHero
              course={course}
              isFree={isFree}
              isPaid={isPaid}
              accessLabel={accessLabel}
              displayRating={displayRating}
              audienceCount={audienceCount}
              totalLessonsCount={totalLessonsCount}
              demoAudience={demoAudience}
              demoRating={demoRating}
              onOpenTrailer={() => setShowTrailerModal(true)}
            />

            {shareNotice ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-900 flex items-center justify-between">
                <span>{shareNotice}</span>
                <button onClick={() => setShareNotice('')} className="text-emerald-700 hover:text-emerald-900 text-xs font-black">إغلاق</button>
              </div>
            ) : null}

            {/* Content Tabs Container */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden">
              <div className="flex overflow-x-auto border-b border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => handleTabClick('syllabus')}
                  className={`shrink-0 px-4 lg:px-5 py-4 font-bold text-sm transition-all cursor-pointer ${
                    activeTab === 'syllabus'
                      ? 'text-indigo-700 dark:text-indigo-300 border-b-2 border-indigo-600 bg-white dark:bg-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-indigo-600'
                  }`}
                >
                  المحتوى ({totalLessonsCount})
                </button>
                <button
                  type="button"
                  onClick={() => handleTabClick('description')}
                  className={`shrink-0 px-4 lg:px-5 py-4 font-bold text-sm transition-all cursor-pointer ${
                    activeTab === 'description'
                      ? 'text-indigo-700 dark:text-indigo-300 border-b-2 border-indigo-600 bg-white dark:bg-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-indigo-600'
                  }`}
                >
                  وصف الدورة
                </button>
                <button
                  type="button"
                  onClick={() => handleTabClick('tests')}
                  className={`shrink-0 px-4 lg:px-5 py-4 font-bold text-sm transition-all cursor-pointer ${
                    activeTab === 'tests'
                      ? 'text-indigo-700 dark:text-indigo-300 border-b-2 border-indigo-600 bg-white dark:bg-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-indigo-600'
                  }`}
                >
                  الاختبارات
                </button>
                <button
                  type="button"
                  onClick={() => handleTabClick('qa')}
                  className={`shrink-0 px-4 lg:px-5 py-4 font-bold text-sm transition-all cursor-pointer ${
                    activeTab === 'qa'
                      ? 'text-indigo-700 dark:text-indigo-300 border-b-2 border-indigo-600 bg-white dark:bg-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-indigo-600'
                  }`}
                >
                  سؤال وجواب
                </button>
                <button
                  type="button"
                  onClick={() => handleTabClick('files')}
                  className={`shrink-0 px-4 lg:px-5 py-4 font-bold text-sm transition-all cursor-pointer ${
                    activeTab === 'files'
                      ? 'text-indigo-700 dark:text-indigo-300 border-b-2 border-indigo-600 bg-white dark:bg-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-indigo-600'
                  }`}
                >
                  ملفات الدورة ({filesList.length})
                </button>
              </div>

              {/* Tab Contents */}
              <div className="p-3 sm:p-5 lg:p-6">
                {activeTab === 'syllabus' && (
                  <CourseOverviewSyllabusTab
                    course={course}
                    totalLessonsCount={totalLessonsCount}
                    durationLabel={durationLabel}
                    expandedModules={expandedModules}
                    completedLessonIds={completedLessonIds}
                    serverCompletedIds={serverCompletedIds}
                    onToggleModule={toggleModuleAccordion}
                    onNavigateCheckout={() => navigate(`/checkout?courseId=${course.id}`)}
                    onContinue={onContinue}
                  />
                )}

                {activeTab === 'description' && (
                  <CourseOverviewDescriptionTab
                    description={course.description}
                    objectives={objectivesList}
                    features={featuresList}
                  />
                )}

                {activeTab === 'tests' && (
                  <CourseOverviewTestsTab
                    course={course}
                    testsList={testsList}
                    hasAccess={hasAccess}
                    onStartTest={(testId) =>
                      navigate(
                        `/assessments/${encodeURIComponent(testId)}/start?courseId=${encodeURIComponent(course.id)}&returnTo=${encodeURIComponent(`/course/${encodeURIComponent(course.id)}?tab=tests`)}`,
                      )
                    }
                  />
                )}

                {activeTab === 'qa' && (
                  <CourseOverviewQaTab
                    userId={user?.id}
                    qaItems={qa.qaItems}
                    qaLoading={qa.qaLoading}
                    qaError={qa.qaError}
                    newQuestionText={qa.newQuestionText}
                    onChangeNewQuestionText={qa.setNewQuestionText}
                    qaSubmitting={qa.qaSubmitting}
                    openRepliesId={qa.openRepliesId}
                    repliesByQuestion={qa.repliesByQuestion}
                    replyDrafts={qa.replyDrafts}
                    onChangeReplyDraft={(id, val) => qa.setReplyDrafts((prev) => ({ ...prev, [id]: val }))}
                    onSubmitQuestion={qa.submitQuestion}
                    onResolveQuestion={qa.resolveQuestion}
                    onToggleReplies={qa.toggleReplies}
                    onSubmitReply={qa.submitReply}
                    onNavigateBookSession={() => navigate('/book-session?source=course')}
                  />
                )}

                {activeTab === 'files' && (
                  <CourseOverviewFilesTab filesList={filesList} hasAccess={hasAccess} />
                )}
              </div>
            </div>
          </div>

          <CourseOverviewSidebarCard
            course={course}
            isFree={isFree}
            isPaid={isPaid}
            hasAccess={hasAccess}
            hasDiscount={hasDiscount}
            coursePrice={coursePrice}
            courseOriginalPrice={courseOriginalPrice}
            displayCurrency={displayCurrency}
            accessLabel={accessLabel}
            priceLabel={priceLabel}
            progressPercent={progressPercent}
            firstPreviewId={firstPreview?.id}
            isFavorite={isFavorite}
            durationLabel={durationLabel}
            videoLessonsCount={videoLessonsCount}
            totalLessonsCount={totalLessonsCount}
            hasUser={Boolean(user)}
            certificate={certificate}
            certBusy={certBusy}
            certError={certError}
            onOpenTrailer={() => setShowTrailerModal(true)}
            onContinue={onContinue}
            onNavigateCheckout={() => navigate(`/checkout?courseId=${course.id}`)}
            onToggleFavorite={handleToggleFavorite}
            onShareCourse={handleShareCourse}
            onIssueCertificate={handleIssueCertificate}
          />
        </div>
      </div>

      {showTrailerModal && course.trailerVideoUrl ? (
        <CourseOverviewTrailerModal
          title={course.title}
          trailerVideoUrl={course.trailerVideoUrl}
          onClose={() => setShowTrailerModal(false)}
        />
      ) : null}
    </div>
  );
}
