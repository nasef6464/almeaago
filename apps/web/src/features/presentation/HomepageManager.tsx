import React from 'react';
import { ArrowLeft, BarChart2, ExternalLink, Layers, Megaphone, Save, Sparkles, Star } from 'lucide-react';
import type { HomepageSettings } from './homepage-types';
import { defaultHomepageSettings } from './homepageManagerDefaults';
import { normalizeColorPickerValue, TextField } from './HomepageManagerControls';
import { StudentSiteExperienceFields } from './StudentExperienceSettings';
import { HomepageBrandSection } from './HomepageBrandSection';
import { HomepageFeaturedContentSection } from './HomepageFeaturedContentSection';
import { HomepageHeroSection } from './HomepageHeroSection';
import { HomepageStatsSection } from './HomepageStatsSection';
import { HomepageTestimonialsSection } from './HomepageTestimonialsSection';
import { createEmptyStat, createEmptyTestimonial, useHomepageManager } from './useHomepageManager';

// Preserve the existing exports for any current or future consumers.
export { defaultHomepageSettings, mergeHomepageSettings } from './homepageManagerDefaults';

export const HomepageManager: React.FC = () => {
  const {
    settings,
    setSettings,
    isLoading,
    isSaving,
    loadFailed,
    error,
    success,
    setSuccess,
    courseSearch,
    setCourseSearch,
    articleSearch,
    setArticleSearch,
    catalogError,
    catalogLoading,
    subjects,
    availablePaths,
    filteredFeaturedCourses,
    filteredFeaturedArticleLessons,
    homepageSummary,
    updateHeroField,
    updateBrandField,
    handleBrandLogoUpload,
    handleHeroImageUpload,
    handleGalleryImageUpload,
    removeGalleryImage,
    setGalleryImageAsPrimary,
    updateSectionField,
    updateTypographyField,
    updateNavigationItem,
    updateNavigationField,
    updateStat,
    updateTestimonial,
    handleTestimonialImageUpload,
    toggleId,
    handleSave,
  } = useHomepageManager();

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8 text-center text-gray-500">
        جارٍ تحميل إعدادات الصفحة الرئيسية...
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">إدارة الصفحة الرئيسية</h1>
          <p className="text-sm text-gray-500 mt-1">تحكم في الهيرو والعدادات والدورات والمسارات المميزة وآراء الطلاب بدون تغيير شكل الموقع.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-amber-100 bg-white text-amber-700 font-bold hover:bg-amber-50 transition-colors"
          >
            <ExternalLink size={18} />
            معاينة الصفحة
          </a>
          <button
            onClick={() => void handleSave()}
            disabled={isSaving || loadFailed || catalogLoading || Boolean(catalogError)}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-500 text-white font-bold hover:bg-amber-600 transition-colors disabled:opacity-60"
          >
            <Save size={18} />
            {isSaving ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
          </button>
        </div>
      </div>

      {catalogError && <div role="alert" className="rounded-2xl border border-rose-100 bg-rose-50 px-5 py-4 text-sm text-rose-700">{catalogError}</div>}
      {error && <div className="rounded-2xl border border-rose-100 bg-rose-50 px-5 py-4 text-sm text-rose-700">{error}</div>}
      {success && <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-5 py-4 text-sm text-emerald-700">{success}</div>}

      <fieldset disabled={isSaving} className="contents">
        <p className="text-xs text-gray-500">تجربة الطالب والخطوط المحلية واختيار الدورات والمقالات والشريط العلوي غير متاحة للتعديل حاليًا.</p>
        <StudentSiteExperienceFields
          value={settings.studentExperience}
          disabled={true}
          onChange={(studentExperience) => {
            setSettings((prev) => ({ ...prev, studentExperience }));
            setSuccess(null);
          }}
        />
        <div className="rounded-3xl border border-amber-200/90 bg-gradient-to-r from-amber-500/10 via-amber-400/5 to-indigo-500/10 p-5 shadow-xs backdrop-blur-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-md shadow-amber-500/25">
                <Megaphone size={22} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black text-gray-950">إعلانات وتنبيهات الصفحة والمنصة</h3>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-800">
                    غير متاح حاليًا
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-gray-600 leading-relaxed">
                  تظهر الإعلانات تلقائيًا كـ <strong>شارة تفاعلية في الهيرو</strong> أعلى عنوان الصفحة، <strong>شريط علوي زجاجي</strong> أعلى المنصة، أو <strong>نافذة منبثقة مركزية</strong>.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled
                onClick={() => {
                  // Pending original advertisements route.
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-5 py-2.5 text-xs font-black shadow-md shadow-amber-500/20 transition hover:shadow-lg active:scale-[0.98]"
              >
                <span>لوحة إدارة الإعلانات — غير متاحة حاليًا</span>
                <ArrowLeft size={14} />
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 max-w-full">
          <span className="text-xs font-bold text-gray-400 shrink-0 ml-1">انتقال سريع:</span>
          <button
            type="button"
            onClick={() => document.getElementById('brand-section')?.scrollIntoView({ behavior: 'smooth' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-gray-50 border border-gray-200/80 text-xs font-bold text-gray-700 shadow-xs transition shrink-0"
          >
            <Sparkles size={14} className="text-indigo-600" />
            <span>الهوية والشعار</span>
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('hero-section')?.scrollIntoView({ behavior: 'smooth' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-gray-50 border border-gray-200/80 text-xs font-bold text-gray-700 shadow-xs transition shrink-0"
          >
            <Sparkles size={14} className="text-amber-500" />
            <span>قسم البداية (Hero)</span>
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('stats-section')?.scrollIntoView({ behavior: 'smooth' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-gray-50 border border-gray-200/80 text-xs font-bold text-gray-700 shadow-xs transition shrink-0"
          >
            <BarChart2 size={14} className="text-blue-600" />
            <span>العدادات والأرقام</span>
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('testimonials-section')?.scrollIntoView({ behavior: 'smooth' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-gray-50 border border-gray-200/80 text-xs font-bold text-gray-700 shadow-xs transition shrink-0"
          >
            <Star size={14} className="text-amber-500" />
            <span>آراء الطلاب</span>
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('content-section')?.scrollIntoView({ behavior: 'smooth' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-gray-50 border border-gray-200/80 text-xs font-bold text-gray-700 shadow-xs transition shrink-0"
          >
            <Layers size={14} className="text-emerald-600" />
            <span>المحتوى المميز</span>
          </button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 space-y-6">
            <HomepageBrandSection
              brand={settings.brand}
              onUpdateBrandField={updateBrandField}
              onUploadBrandLogo={handleBrandLogoUpload}
            />

            <fieldset disabled className="contents">
              <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-gray-900">الشريط العلوي</h2>
                    <p className="text-sm text-gray-500">تحكم في ظهور العناصر العامة. المسارات الجديدة تظهر تلقائيًا ويمكن التحكم في كل مسار من إدارة المسارات.</p>
                  </div>
                  <label className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold text-gray-700">
                    <input
                      type="checkbox"
                      checked={settings.navigation?.showAutoPaths !== false}
                      onChange={(event) => updateNavigationField('showAutoPaths', event.target.checked)}
                    />
                    إظهار المسارات تلقائيًا
                  </label>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <TextField
                    label="اسم قائمة العناصر الأخرى"
                    value={settings.navigation?.moreLabel || 'أخرى'}
                    onChange={(value) => updateNavigationField('moreLabel', value)}
                  />
                  {(settings.navigation?.items?.length ? settings.navigation.items : defaultHomepageSettings.navigation?.items || []).map((item) => (
                    <div key={item.id} className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="text-sm font-black text-gray-800">{item.id}</div>
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-gray-600">
                          <input
                            type="checkbox"
                            checked={item.visible !== false}
                            onChange={(event) => updateNavigationItem(item.id, { visible: event.target.checked })}
                          />
                          ظاهر
                        </label>
                      </div>
                      <div className="grid grid-cols-[1fr_90px] gap-3">
                        <TextField
                          label="الاسم الظاهر"
                          value={item.label || ''}
                          onChange={(value) => updateNavigationItem(item.id, { label: value })}
                        />
                        <TextField
                          label="الترتيب"
                          value={String(item.order ?? 0)}
                          onChange={(value) => updateNavigationItem(item.id, { order: Number(value || 0) })}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </fieldset>

            <HomepageHeroSection
              hero={settings.hero}
              onUpdateHeroField={updateHeroField}
              onUploadHeroImage={handleHeroImageUpload}
              onUploadGalleryImage={handleGalleryImageUpload}
              onSetGalleryPrimary={setGalleryImageAsPrimary}
              onRemoveGalleryImage={removeGalleryImage}
            />

            <HomepageStatsSection
              stats={settings.stats}
              onAddStat={() => setSettings((prev) => ({ ...prev, stats: [...prev.stats, createEmptyStat()] }))}
              onUpdateStat={updateStat}
              onDeleteStat={(index) =>
                setSettings((prev) => ({
                  ...prev,
                  stats: prev.stats.filter((_, statIndex) => statIndex !== index),
                }))
              }
            />

            <HomepageTestimonialsSection
              testimonials={settings.testimonials}
              onAddTestimonial={() =>
                setSettings((prev) => ({
                  ...prev,
                  testimonials: [...prev.testimonials, createEmptyTestimonial()],
                }))
              }
              onUpdateTestimonial={updateTestimonial}
              onUploadTestimonialImage={handleTestimonialImageUpload}
              onDeleteTestimonial={(index) =>
                setSettings((prev) => ({
                  ...prev,
                  testimonials: prev.testimonials.filter((_, itemIndex) => itemIndex !== index),
                }))
              }
            />
          </div>

          <div className="space-y-6">
            <HeroLivePreview settings={settings} />

            <HomepageFeaturedContentSection
              settings={settings}
              homepageSummary={homepageSummary}
              availablePaths={availablePaths}
              filteredFeaturedCourses={filteredFeaturedCourses}
              filteredFeaturedArticleLessons={filteredFeaturedArticleLessons}
              subjects={subjects}
              courseSearch={courseSearch}
              onCourseSearchChange={setCourseSearch}
              articleSearch={articleSearch}
              onArticleSearchChange={setArticleSearch}
              onUpdateTypographyField={updateTypographyField}
              onUpdateSectionField={updateSectionField}
              onToggleFeaturedPath={(pathId) =>
                setSettings((prev) => ({
                  ...prev,
                  featuredPathIds: toggleId(prev.featuredPathIds, pathId),
                }))
              }
              onToggleFeaturedCourse={(courseId) =>
                setSettings((prev) => ({
                  ...prev,
                  featuredCourseIds: toggleId(prev.featuredCourseIds, courseId),
                }))
              }
              onToggleFeaturedArticle={(lessonId) =>
                setSettings((prev) => ({
                  ...prev,
                  featuredArticleLessonIds: toggleId(prev.featuredArticleLessonIds || [], lessonId),
                }))
              }
            />
          </div>
        </div>
      </fieldset>
    </div>
  );
};

const HeroLivePreview: React.FC<{ settings: HomepageSettings }> = ({ settings }) => {
  const hero = { ...defaultHomepageSettings.hero, ...settings.hero };
  const badgeTextColor = normalizeColorPickerValue(hero.badgeTextColor || '', '#2563eb');
  const titlePrefixColor = normalizeColorPickerValue(hero.titlePrefixColor || '', '#111827');
  const titleHighlightColor = normalizeColorPickerValue(hero.titleHighlightColor || '', '#2563eb');
  const titleSuffixColor = normalizeColorPickerValue(hero.titleSuffixColor || '', '#111827');
  const descriptionColor = normalizeColorPickerValue(hero.descriptionColor || '', '#4b5563');
  const primaryCtaColor = normalizeColorPickerValue(hero.primaryCtaColor || '', '#f59e0b');
  const secondaryCtaColor = normalizeColorPickerValue(hero.secondaryCtaColor || '', '#374151');
  const tertiaryCtaColor = normalizeColorPickerValue(hero.tertiaryCtaColor || '', '#4f46e5');
  const tertiaryLabel = hero.tertiaryCtaLabel?.trim();

  return (
    <section className="bg-white rounded-2xl border border-amber-100 shadow-sm p-6 space-y-4">
      <div>
        <h2 className="font-bold text-gray-900">معاينة حية قبل الحفظ</h2>
        <p className="text-sm text-gray-500 mt-1">جرّب النصوص والألوان هنا أولًا، ثم احفظ عندما تكون النتيجة مناسبة.</p>
      </div>

      <div className="rounded-3xl border border-gray-100 bg-gradient-to-br from-white via-amber-50/40 to-blue-50/50 p-5 overflow-hidden">
        <div className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white/80 px-3 py-2 text-xs font-bold shadow-sm" style={{ color: badgeTextColor }}>
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: badgeTextColor }} />
          {hero.badgeText || defaultHomepageSettings.hero.badgeText}
        </div>

        <h3 className="mt-4 text-3xl font-black leading-tight">
          <span style={{ color: titlePrefixColor }}>{hero.titlePrefix || defaultHomepageSettings.hero.titlePrefix}</span>{' '}
          <span style={{ color: titleHighlightColor }}>{hero.titleHighlight || defaultHomepageSettings.hero.titleHighlight}</span>{' '}
          <span style={{ color: titleSuffixColor }}>{hero.titleSuffix || defaultHomepageSettings.hero.titleSuffix}</span>
        </h3>

        <p className="mt-3 text-sm leading-7" style={{ color: descriptionColor }}>
          {hero.description || defaultHomepageSettings.hero.description}
        </p>

        <div className="mt-5 flex flex-wrap gap-2">
          <span className="rounded-xl px-4 py-3 text-sm font-bold text-white shadow-sm" style={{ backgroundColor: primaryCtaColor }}>
            {hero.primaryCtaLabel || defaultHomepageSettings.hero.primaryCtaLabel}
          </span>
          <span className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-bold" style={{ color: secondaryCtaColor }}>
            {hero.secondaryCtaLabel || defaultHomepageSettings.hero.secondaryCtaLabel}
          </span>
          {tertiaryLabel ? (
            <span className="rounded-xl px-4 py-3 text-sm font-bold text-white shadow-sm" style={{ backgroundColor: tertiaryCtaColor }}>
              {tertiaryLabel}
            </span>
          ) : null}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_120px] sm:items-end">
          <div className="rounded-2xl border border-white bg-white/85 p-4 shadow-sm">
            <div className="text-sm font-bold text-gray-900">{hero.floatingCardTitle || defaultHomepageSettings.hero.floatingCardTitle}</div>
            <div className="mt-1 text-xs text-gray-500">{hero.floatingCardSubtitle || defaultHomepageSettings.hero.floatingCardSubtitle}</div>
            <div className="mt-3 h-2 rounded-full bg-gray-100">
              <div className="h-2 rounded-full" style={{ width: hero.floatingCardProgressValue || '75%', backgroundColor: primaryCtaColor }} />
            </div>
          </div>
          {hero.imageUrl ? (
            <img loading="lazy" decoding="async" src={hero.imageUrl} alt="" className="h-28 w-full rounded-2xl border border-white object-cover shadow-sm sm:h-32" />
          ) : null}
        </div>
      </div>
    </section>
  );
};
