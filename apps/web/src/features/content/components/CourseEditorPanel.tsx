import { CourseAssessmentPlacementEditor } from './CourseAssessmentPlacementEditor';
import { CourseNewLessonEditor, PendingCourseLesson, UncertainCourseLesson } from './CourseNewLesson';
import { CourseCurriculumTab } from './CourseCurriculumTab';
import { CourseDiscussionEditor } from './CourseDiscussionEditor';
import { CourseFilesTab } from './CourseFilesTab';
import { CoursePricingTab } from './CoursePricingTab';
import { CourseSettingsTab } from './CourseSettingsTab';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  DollarSign,
  ExternalLink,
  Eye,
  FileText,
  Layers3,
  Loader2,
  MessageSquare,
  Play,
  Save,
  Star,
  Tag,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';

import { courseOfferReadinessIssue, summarizeCourseAccess } from '../courseOfferReadiness';
import { useCourseCurriculum } from '../hooks/useCourseCurriculum';
import { useCourseNewLesson } from '../hooks/useCourseNewLesson';
import { useCourseEditorData } from '../hooks/useCourseEditorData';
import { COURSE_EDITOR_TAB_DEFS, type CourseEditorTabId } from '../utils/courseEditorHelpers';
import type { TaxonomyCore } from '../api/content-types';

interface CourseEditorPanelProps {
  courseId: string;
  actorId: string;
  coreTaxonomy: TaxonomyCore;
  isAdmin: boolean;
  lockScope: boolean;
  getCsrfToken(): Promise<string>;
  onCancel(): void;
  onChanged(): void;
}

const TAB_ICONS: Record<CourseEditorTabId, typeof BookOpen> = {
  curriculum: BookOpen,
  settings: Layers3,
  pricing: Tag,
  files: FileText,
  assessments: Award,
  discussions: MessageSquare,
};

export function CourseEditorPanel({
  courseId,
  actorId,
  coreTaxonomy,
  isAdmin,
  lockScope,
  getCsrfToken,
  onCancel,
  onChanged,
}: CourseEditorPanelProps) {
  const [activeTab, setActiveTab] = useState<CourseEditorTabId>('curriculum');
  const [assessmentLessonId, setAssessmentLessonId] = useState('');
  const [showStudentPreview, setShowStudentPreview] = useState(false);

  const {
    course,
    setCourse,
    applyCourse,
    modules,
    setModules,
    refreshModules,
    taxonomy,
    subjects,
    skills,
    lessonOptions,
    lessonPicker,
    loading,
    mutating,
    setMutating,
    error,
    setError,
    notice,
    setNotice,
    canMutate,
    pathId,
    setPathId,
    subjectId,
    setSubjectId,
    title,
    setTitle,
    description,
    setDescription,
    instructorName,
    setInstructorName,
    durationMinutes,
    setDurationMinutes,
    level,
    setLevel,
    skillIds,
    setSkillIds,
    isVisible,
    setIsVisible,
    dripContentEnabled,
    setDripContentEnabled,
    certificateEnabled,
    setCertificateEnabled,
    price,
    setPrice,
    offerMode,
    setOfferMode,
    originalPrice,
    setOriginalPrice,
    currency,
    setCurrency,
    fakeStudentsCount,
    setFakeStudentsCount,
    fakeRating,
    setFakeRating,
    trailerVideoUrl,
    setTrailerVideoUrl,
    category,
    setCategory,
    approvedAssessments,
    assessmentPicker,
    courseFiles,
    setCourseFiles,
    thumbnailAssetId,
    setThumbnailAssetId,
    courseAssessments,
    saveSettings,
    saveOffer,
  } = useCourseEditorData({
    courseId,
    coreTaxonomy,
    isAdmin,
    getCsrfToken,
    onChanged,
  });

  const {
    selectedLessonByModule,
    setSelectedLessonByModule,
    previewByModule,
    setPreviewByModule,
    addModule,
    patchModule,
    saveModule,
    attachLesson,
    removeLesson,
    toggleLessonPreview,
    moveModule,
    moveLesson,
  } = useCourseCurriculum({
    courseId,
    course,
    setCourse,
    modules,
    setModules,
    canMutate,
    getCsrfToken,
    refreshModules,
    setMutating,
    setError,
    setNotice,
    onChanged,
  });

  const lessonCreation = useCourseNewLesson({ actorId, courseId, course, applyCourse, setModules, getCsrfToken, setMutating, setError, setNotice, onChanged });

  const placedLessonNames = new Map(modules.flatMap(module => module.lessons.map(lesson => [lesson.lessonId, lesson.lessonTitle] as const)));
  const lessonName = (lessonId: string) =>
    placedLessonNames.get(lessonId) || lessonOptions.find(item => item.id === lessonId)?.title || 'درس مرتبط غير متاح';

  const tabBadges: Partial<Record<CourseEditorTabId, number>> = {
    curriculum: modules.reduce((acc, m) => acc + (m.lessons?.length || 0), 0),
    files: courseFiles.length,
    assessments: courseAssessments.length,
  };

  if (loading) {
    return <main className="min-h-[calc(100vh-5rem)] bg-gray-50 p-10 text-center font-black text-gray-500">جاري تحميل الدورة...</main>;
  }
  if (!course) {
    return (
      <main className="min-h-[calc(100vh-5rem)] bg-gray-50 p-6">
        <div className="mx-auto max-w-4xl rounded-2xl border border-rose-100 bg-rose-50 p-5 text-sm font-bold text-rose-800">
          {error || 'تعذر فتح الدورة.'}
        </div>
      </main>
    );
  }

  if (lessonCreation.creatingModuleId) return <CourseNewLessonEditor course={course} coreTaxonomy={taxonomy} getCsrfToken={getCsrfToken} creation={lessonCreation} />;

  return (
    <main className="bg-gray-50 p-1 sm:p-2">
      <div className="mx-auto max-w-6xl overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <section className="flex items-center justify-between gap-3 border-b border-gray-200 bg-gray-50 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-400 transition hover:bg-gray-200 hover:text-gray-700"
              aria-label="إغلاق باني الدورة"
            >
              <X size={20} />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-black text-gray-800 sm:text-xl">تعديل الدورة (Master Builder)</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-gray-500">
                <span className="truncate">{course.title}</span>
                <span>•</span>
                <span>Revision {course.revision}</span>
                <span>•</span>
                <span>{course.workflowStatus}</span>
                {course.isPublished ? <span className="text-emerald-700">• منشور</span> : null}
              </div>
            </div>
          </div>
          {activeTab !== 'curriculum' ? (
            <button
              type="submit"
              form="course-settings-form"
              disabled={!canMutate || mutating || (activeTab === 'pricing' && !isAdmin)}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-black text-white transition hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {mutating ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}
              <span className="hidden sm:inline">{activeTab === 'pricing' ? 'حفظ عرض التجارة' : 'حفظ التغييرات'}</span>
            </button>
          ) : null}
        </section>

        {/* Top Course Readiness & Student Preview Strip */}
        {course && (() => {
          const issues: string[] = [];
          if (!course.title?.trim()) issues.push('اسم الدورة');
          if (!course.subjectId) issues.push('المادة');
          if (course.isVisible && !course.isPublished) issues.push('غير منشور');
          if (course.isVisible && course.workflowStatus !== 'approved') issues.push('ظاهر قبل الاعتماد');
          const accessSummary = summarizeCourseAccess(modules, course.commerceOffer);
          if (accessSummary.activeModules === 0) issues.push('لا توجد أقسام نشطة');
          if (accessSummary.total === 0) issues.push('لا توجد دروس في الأقسام النشطة');
          const offerIssue = courseOfferReadinessIssue(course.commerceOffer);
          if (offerIssue) issues.push(offerIssue);

          const isReady = issues.length === 0;
          return (
            <div className={`mx-4 mt-4 p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
              isReady ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}>
              <div className="min-w-0 space-y-2">
                <div className="flex items-center gap-2">
                  {isReady ? <CheckCircle2 size={18} className="text-emerald-600 shrink-0" /> : <AlertTriangle size={18} className="text-amber-600 shrink-0" />}
                  <span className="text-xs font-black">
                    {isReady ? 'الدورة جاهزة للعرض على الطالب بالكامل' : `جاهزية العرض تحتاج ضبط: ${issues.join('، ')}`}
                  </span>
                </div>
                <p data-testid="course-preview-access-summary" className="text-xs font-bold">
                  الأقسام النشطة: {accessSummary.total} درس • {accessSummary.previews} معاينة مجانية • {accessSummary.nonPreviews} دون معاينة
                </p>
                {accessSummary.allPreviewWarning ? (
                  <p data-testid="course-all-preview-warning" className="rounded-lg bg-amber-100 p-2 text-xs font-bold text-amber-900">
                    جميع الدروس موسومة كمعاينة مجانية. يمكن للزائر مشاهدة المعاينات دون اشتراك. إذا كانت الدورة مدفوعة، راجع علامات المعاينة في المنهج.
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="course-student-preview-btn"
                  onClick={() => setShowStudentPreview((prev) => !prev)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 text-xs font-black text-white hover:bg-indigo-700 shadow-xs cursor-pointer"
                >
                  <Eye size={14} />
                  {showStudentPreview ? 'إغلاق معاينة الطالب' : 'معاينة الطالب'}
                </button>
                <a
                  href={`/course-preview/${course.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-gray-200 text-xs font-black text-gray-700 hover:bg-gray-50 shadow-xs"
                >
                  <ExternalLink size={14} />
                  معاينة صفحة الطالب ↗
                </a>
              </div>
            </div>
          );
        })()}

        {showStudentPreview ? (
          <section data-testid="course-student-preview" className="mx-4 mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-black text-indigo-700">معاينة منهج وتجربة الطالب</span>
                <h2 className="text-base font-black text-gray-900">{title || course.title}</h2>
                <p className="text-xs font-bold text-gray-600 mt-0.5">
                  {instructorName || course.instructorName} • {course.commerceOffer?.status === 'active' && course.commerceOffer.isVisible ? (course.commerceOffer.accessMode === 'free' ? 'مجانية' : `${course.commerceOffer.priceMinor / 100} ${course.commerceOffer.currency}`) : 'عرض غير متاح'} • {modules.length} أقسام
                </p>
              </div>
              <span className="rounded-lg bg-white px-3 py-1 text-xs font-black text-indigo-700 border border-indigo-100">
                {course.isPublished ? 'منشور' : 'مسودة قبل النشر'}
              </span>
            </div>
            <div className="space-y-2">
              {modules.slice().sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)).map((mod) => (
                <div key={mod.id} className="rounded-xl border border-indigo-100 bg-white p-3 space-y-2">
                  <div className="text-xs font-black text-gray-900">{mod.title}</div>
                  {mod.lessons.length === 0 ? (
                    <div className="text-xs text-gray-400">لا توجد دروس في هذا القسم.</div>
                  ) : (
                    <div className="space-y-1">
                      {mod.lessons.slice().sort((a, b) => a.sortOrder - b.sortOrder || a.lessonId.localeCompare(b.lessonId)).map((pl) => (
                        <div key={pl.lessonId} className="flex items-center justify-between text-xs font-bold text-gray-700 rounded-lg bg-slate-50 px-2.5 py-1.5">
                          <span>{lessonName(pl.lessonId)}</span>
                          <span className={pl.isPreview ? 'text-emerald-700' : 'text-amber-700'}>
                            {pl.isPreview ? 'معاينة مجانية' : 'ضمن الباقة / الاشتراك'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {lockScope ? (
          <div className="m-4 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-bold text-blue-800">
            نطاق المعلم مثبت على مسار ومادة هذه الدورة؛ تغيير التصنيف من هذه الشاشة غير متاح للمعلم.
          </div>
        ) : null}
        {!canMutate ? (
          <div className="m-4 rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
            الدورة {course.workflowStatus === 'approved' ? 'معتمدة' : 'مؤرشفة'}؛ لا يمكن تعديلها مباشرة. استخدم إجراءات إدارة الدورة أولًا.
          </div>
        ) : null}
        {notice ? <div className="mx-4 mb-4 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">{notice}</div> : null}
        {error ? <div className="mx-4 mb-4 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800">{error}</div> : null}

        <PendingCourseLesson creation={lessonCreation} modules={modules} mutating={mutating} />
        <UncertainCourseLesson creation={lessonCreation} modules={modules} />

        <section className="flex border-b border-gray-200 bg-white px-4 sm:px-6 overflow-x-auto">
          {COURSE_EDITOR_TAB_DEFS.map((tabDef) => {
            const Icon = TAB_ICONS[tabDef.id];
            const badge = tabBadges[tabDef.id];
            return (
              <button
                key={tabDef.id}
                type="button"
                onClick={() => { setAssessmentLessonId(''); setActiveTab(tabDef.id); }}
                className={`flex items-center justify-center gap-2 border-b-2 px-4 py-4 text-xs sm:text-sm font-black transition shrink-0 cursor-pointer ${
                  activeTab === tabDef.id
                    ? 'border-indigo-600 text-indigo-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                <Icon size={17} />
                {badge !== undefined ? `${tabDef.label} (${badge})` : tabDef.label}
              </button>
            );
          })}
        </section>

        {activeTab === 'discussions' ? <div className="p-4 sm:p-6"><CourseDiscussionEditor key={`${actorId}:${course.id}`} course={course} modules={modules} getCsrfToken={getCsrfToken} /></div> : activeTab === 'settings' ? (
          <CourseSettingsTab
            courseId={courseId}
            canMutate={canMutate}
            mutating={mutating}
            lockScope={lockScope}
            getCsrfToken={getCsrfToken}
            taxonomy={taxonomy}
            subjects={subjects}
            skills={skills}
            title={title}
            setTitle={setTitle}
            pathId={pathId}
            setPathId={setPathId}
            subjectId={subjectId}
            setSubjectId={setSubjectId}
            instructorName={instructorName}
            setInstructorName={setInstructorName}
            level={level}
            setLevel={setLevel}
            durationMinutes={durationMinutes}
            setDurationMinutes={setDurationMinutes}
            description={description}
            setDescription={setDescription}
            thumbnailAssetId={thumbnailAssetId}
            setThumbnailAssetId={setThumbnailAssetId}
            skillIds={skillIds}
            setSkillIds={setSkillIds}
            isVisible={isVisible}
            setIsVisible={setIsVisible}
            dripContentEnabled={dripContentEnabled}
            setDripContentEnabled={setDripContentEnabled}
            certificateEnabled={certificateEnabled}
            setCertificateEnabled={setCertificateEnabled}
            setError={setError}
            setNotice={setNotice}
            onSaveSettings={saveSettings}
          />
        ) : activeTab === 'pricing' ? (
          <CoursePricingTab
            course={course}
            canMutate={canMutate}
            isAdmin={isAdmin}
            mutating={mutating}
            offerMode={offerMode}
            setOfferMode={setOfferMode}
            price={price}
            setPrice={setPrice}
            currency={currency}
            setCurrency={setCurrency}
            originalPrice={originalPrice}
            setOriginalPrice={setOriginalPrice}
            fakeStudentsCount={fakeStudentsCount}
            setFakeStudentsCount={setFakeStudentsCount}
            fakeRating={fakeRating}
            setFakeRating={setFakeRating}
            category={category}
            setCategory={setCategory}
            trailerVideoUrl={trailerVideoUrl}
            setTrailerVideoUrl={setTrailerVideoUrl}
            onSaveOffer={saveOffer}
            onSaveSettings={saveSettings}
          />
        ) : activeTab === 'files' ? (
          <CourseFilesTab
            courseId={courseId}
            canMutate={canMutate}
            mutating={mutating}
            getCsrfToken={getCsrfToken}
            courseFiles={courseFiles}
            setCourseFiles={setCourseFiles}
            setError={setError}
            setNotice={setNotice}
            onSaveSettings={saveSettings}
          />
        ) : activeTab === 'assessments' ? (
          <div className="space-y-5 bg-gray-50 p-4 sm:p-6">
            {course && <CourseAssessmentPlacementEditor authoring={{ actorId, isAdmin, taxonomy }} initialLessonId={assessmentLessonId} picker={assessmentPicker} courseId={course.id} pathId={course.pathId} subjectId={course.subjectId} courseReady={course.workflowStatus === 'approved' && course.isPublished && course.isVisible} assessments={approvedAssessments} lessons={Array.from(new Map(modules.filter(module => module.status === 'active').flatMap(module => module.lessons.map(lesson => [lesson.lessonId, { id: lesson.lessonId, title: lessonName(lesson.lessonId) }] as const))).values())} getCsrfToken={getCsrfToken} />}
            {courseAssessments.length > 0 && <section className="space-y-2 rounded-3xl border bg-white p-5">
              <h3 className="font-black">بطاقات قديمة محفوظة</h3>
              <p className="text-sm text-gray-600">هذه بيانات وصفية سابقة؛ استخدم التفعيل أعلاه للتحكم في ظهور الاختبار وصلاحيته.</p>
              {courseAssessments.map((item, index) => <div key={item.id || index} className="rounded-xl border p-3 text-sm"><span className="font-bold">{item.title || 'اختبار'}</span> {!item.quizId && <span className="text-amber-700">— بطاقة بلا اختبار مرتبط</span>}</div>)}
            </section>}
          </div>
        ) : (
          <CourseCurriculumTab
            canMutate={canMutate}
            isAdmin={isAdmin}
            mutating={mutating}
            modules={modules}
            lessonOptions={lessonOptions}
            lessonPicker={lessonPicker}
            lessonName={lessonName}
            selectedLessonByModule={selectedLessonByModule}
            setSelectedLessonByModule={setSelectedLessonByModule}
            previewByModule={previewByModule}
            setPreviewByModule={setPreviewByModule}
            onAddModule={addModule}
            onPatchModule={patchModule}
            onSaveModule={saveModule}
            onMoveModule={moveModule}
            onAttachLesson={attachLesson}
            onRemoveLesson={removeLesson}
            onMoveLesson={moveLesson}
            onToggleLessonPreview={toggleLessonPreview}
            onManageAssessment={lessonId => { setAssessmentLessonId(lessonId); setActiveTab('assessments'); }}
            canCreateLesson={!lessonCreation.pending && !lessonCreation.uncertain}
            onCreateLesson={lessonCreation.begin}
          />
        )}
      </div>
    </main>
  );
}
