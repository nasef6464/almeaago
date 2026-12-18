import type { HomepageSettings } from './homepage-types';
import { SelectField, SummaryCard, TextAreaField, TextField } from './HomepageManagerControls';

interface HomepageFeaturedContentSectionProps {
  settings: HomepageSettings;
  homepageSummary: {
    featuredPathsCount: number;
    featuredCoursesCount: number;
    featuredArticlesCount: number;
    statsCount: number;
    testimonialsCount: number;
  };
  availablePaths: Array<{ id: string; name: string }>;
  filteredFeaturedCourses: Array<{ id: string; title: string }>;
  filteredFeaturedArticleLessons: Array<{ id: string; title: string; subjectId?: string }>;
  subjects: Array<{ id: string; name: string }>;
  courseSearch: string;
  onCourseSearchChange: (value: string) => void;
  articleSearch: string;
  onArticleSearchChange: (value: string) => void;
  onUpdateTypographyField: (field: keyof NonNullable<HomepageSettings['typography']>, value: string) => void;
  onUpdateSectionField: (field: keyof HomepageSettings['sections'], value: string) => void;
  onToggleFeaturedPath: (pathId: string) => void;
  onToggleFeaturedCourse: (courseId: string) => void;
  onToggleFeaturedArticle: (lessonId: string) => void;
}

export function HomepageFeaturedContentSection({
  settings,
  homepageSummary,
  availablePaths,
  filteredFeaturedCourses,
  filteredFeaturedArticleLessons,
  subjects,
  courseSearch,
  onCourseSearchChange,
  articleSearch,
  onArticleSearchChange,
  onUpdateTypographyField,
  onUpdateSectionField,
  onToggleFeaturedPath,
  onToggleFeaturedCourse,
  onToggleFeaturedArticle,
}: HomepageFeaturedContentSectionProps) {
  return (
    <div className="space-y-6">
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
        <h2 className="font-bold text-gray-900">ملخص الواجهة الحالية</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SummaryCard label="مسارات ظاهرة في الصفحة" value={homepageSummary.featuredPathsCount} tone="blue" />
          <SummaryCard label="دورات مميزة" value={homepageSummary.featuredCoursesCount} tone="amber" />
          <SummaryCard label="مقالات مميزة" value={homepageSummary.featuredArticlesCount} tone="emerald" />
          <SummaryCard label="عدادات فعالة" value={homepageSummary.statsCount} tone="slate" />
          <SummaryCard label="آراء طلاب جاهزة" value={homepageSummary.testimonialsCount} tone="violet" />
        </div>
        <div className="rounded-2xl border border-dashed border-gray-200 bg-gray-50 px-4 py-3 text-sm leading-7 text-gray-600">
          ما تضبطه هنا يظهر للزائر فقط إذا كان المحتوى نفسه معتمدًا ومفتوحًا على المنصة. هذا يمنع ظهور عناصر ما زالت تحت التجهيز.
        </div>
      </section>

      <fieldset disabled className="contents">
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h2 className="font-bold text-gray-900">خطوط الصفحة الرئيسية</h2>
          <p className="text-sm text-gray-500">الافتراضي هو خط المنصة الحالي. غيّرها فقط لو أردت تجربة خط آخر في الصفحة الرئيسية.</p>
          <SelectField
            label="خط العناوين"
            value={settings.typography?.headingFont || 'tajawal'}
            onChange={(value) => onUpdateTypographyField('headingFont', value)}
            options={[
              { value: 'tajawal', label: 'Tajawal - خط المنصة' },
              { value: 'system', label: 'خط النظام' },
              { value: 'serif', label: 'خط رسمي' },
            ]}
          />
          <SelectField
            label="خط النصوص"
            value={settings.typography?.bodyFont || 'tajawal'}
            onChange={(value) => onUpdateTypographyField('bodyFont', value)}
            options={[
              { value: 'tajawal', label: 'Tajawal - خط المنصة' },
              { value: 'system', label: 'خط النظام' },
              { value: 'serif', label: 'خط رسمي' },
            ]}
          />
          <SelectField
            label="ثقل العنوان الرئيسي"
            value={settings.typography?.headingWeight || 'black'}
            onChange={(value) => onUpdateTypographyField('headingWeight', value)}
            options={[
              { value: 'black', label: 'قوي مثل الحالي' },
              { value: 'bold', label: 'أخف قليلًا' },
            ]}
          />
        </section>
      </fieldset>

      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
        <h2 className="font-bold text-gray-900">عناوين الأقسام</h2>
        <TextField label="عنوان الدورات" value={settings.sections.featuredCoursesTitle || ''} onChange={(value) => onUpdateSectionField('featuredCoursesTitle', value)} />
        <TextAreaField label="وصف الدورات" value={settings.sections.featuredCoursesSubtitle || ''} onChange={(value) => onUpdateSectionField('featuredCoursesSubtitle', value)} rows={2} />
        <TextField label="عنوان المقالات" value={settings.sections.featuredArticlesTitle || ''} onChange={(value) => onUpdateSectionField('featuredArticlesTitle', value)} />
        <TextAreaField label="وصف المقالات" value={settings.sections.featuredArticlesSubtitle || ''} onChange={(value) => onUpdateSectionField('featuredArticlesSubtitle', value)} rows={2} />
        <TextField label="عنوان لماذا نحن" value={settings.sections.whyChooseTitle || ''} onChange={(value) => onUpdateSectionField('whyChooseTitle', value)} />
        <TextAreaField label="وصف لماذا نحن" value={settings.sections.whyChooseDescription || ''} onChange={(value) => onUpdateSectionField('whyChooseDescription', value)} rows={4} />
        <TextField label="عنوان الآراء" value={settings.sections.testimonialsTitle || ''} onChange={(value) => onUpdateSectionField('testimonialsTitle', value)} />
        <TextAreaField label="وصف الآراء" value={settings.sections.testimonialsSubtitle || ''} onChange={(value) => onUpdateSectionField('testimonialsSubtitle', value)} rows={2} />
      </section>

      <section id="content-section" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4 scroll-mt-6">
        <h2 className="font-bold text-gray-900">المسارات المميزة</h2>
        <p className="text-sm text-gray-500">إذا لم تحدد شيئًا، ستظهر كل المسارات المفعلة في الصفحة الرئيسية.</p>
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {availablePaths.map((path) => (
            <label key={path.id} className="flex items-center gap-3 p-3 rounded-xl border border-gray-100 hover:bg-gray-50 cursor-pointer">
              <input
                type="checkbox"
                aria-label={`إظهار المسار المميز ${path.name}`}
                title={`إظهار المسار المميز ${path.name}`}
                checked={settings.featuredPathIds.includes(path.id)}
                onChange={() => onToggleFeaturedPath(path.id)}
                className="accent-amber-500"
              />
              <span className="font-medium text-gray-800">{path.name}</span>
            </label>
          ))}
        </div>
      </section>

      <fieldset disabled className="contents">
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h2 className="font-bold text-gray-900">الدورات المميزة</h2>
          <p className="text-sm text-gray-500">حدد الدورات التي تريد إبرازها أولًا في الواجهة العامة.</p>
          <TextField label="بحث في الدورات" value={courseSearch} onChange={onCourseSearchChange} />
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {filteredFeaturedCourses.map((course) => (
              <label key={course.id} className="flex items-center gap-3 p-3 rounded-xl border border-gray-100 hover:bg-gray-50 cursor-pointer">
                <input
                  type="checkbox"
                  aria-label={`إظهار الدورة المميزة ${course.title}`}
                  title={`إظهار الدورة المميزة ${course.title}`}
                  checked={settings.featuredCourseIds.includes(course.id)}
                  onChange={() => onToggleFeaturedCourse(course.id)}
                  className="accent-amber-500"
                />
                <span className="font-medium text-gray-800">{course.title}</span>
              </label>
            ))}
            {filteredFeaturedCourses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-4 text-sm text-gray-500">
                لا توجد دورات مطابقة للبحث الحالي.
              </div>
            ) : null}
          </div>
        </section>
      </fieldset>

      <fieldset disabled className="contents">
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h2 className="font-bold text-gray-900">المقالات المميزة</h2>
          <p className="text-sm text-gray-500">اختر المقالات أو الشروحات النصية التي تريد إبرازها للزائر في الصفحة الرئيسية.</p>
          <TextField label="بحث في المقالات والدروس النصية" value={articleSearch} onChange={onArticleSearchChange} />
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {filteredFeaturedArticleLessons.map((lesson) => {
              const subjectName = subjects.find((subject) => subject.id === lesson.subjectId)?.name;
              return (
                <label key={lesson.id} className="flex items-start gap-3 p-3 rounded-xl border border-gray-100 hover:bg-gray-50 cursor-pointer">
                  <input
                    type="checkbox"
                    aria-label={`إظهار المقال أو الدرس النصي ${lesson.title}`}
                    title={`إظهار المقال أو الدرس النصي ${lesson.title}`}
                    checked={(settings.featuredArticleLessonIds || []).includes(lesson.id)}
                    onChange={() => onToggleFeaturedArticle(lesson.id)}
                    className="accent-amber-500 mt-1"
                  />
                  <div>
                    <div className="font-medium text-gray-800">{lesson.title}</div>
                    <div className="text-xs text-gray-500 mt-1">{subjectName || 'شرح عام'}</div>
                  </div>
                </label>
              );
            })}
            {filteredFeaturedArticleLessons.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-4 text-sm text-gray-500">
                لا توجد مقالات أو دروس نصية مطابقة للبحث الحالي.
              </div>
            ) : null}
          </div>
        </section>
      </fieldset>
    </div>
  );
}
