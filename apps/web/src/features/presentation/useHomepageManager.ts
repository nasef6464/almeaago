import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/state/AuthProvider';
import { api } from './api';
import type { HomepageSettings, HomepageStat, HomepageTestimonial } from './homepage-types';
import { useHomepageCatalog } from './homepageCatalog';
import { defaultHomepageSettings, mergeHomepageSettings } from './homepageManagerDefaults';
import { HOMEPAGE_SETTINGS_UPDATED } from './useHomepageSettings';

export const withCacheBust = (value?: string) => {
  const raw = String(value || '').trim();
  if (!raw) return raw;
  if (raw.startsWith('data:')) return raw;
  const separator = raw.includes('?') ? '&' : '?';
  return `${raw}${separator}v=${Date.now()}`;
};

export const createEmptyStat = (): HomepageStat => ({
  id: `stat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  label: '',
  mode: 'manual',
  source: 'students',
  manualValue: '',
});

export const createEmptyTestimonial = (): HomepageTestimonial => ({
  id: `testimonial_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  name: '',
  degree: '',
  text: '',
  image: '',
});

export function useHomepageManager() {
  const { signOut: logout, getCsrfToken } = useAuth();
  const { paths, courses, lessons, subjects, announcementAds, catalogError, catalogLoading } = useHomepageCatalog();
  const [settings, setSettings] = useState<HomepageSettings>(defaultHomepageSettings);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [courseSearch, setCourseSearch] = useState('');
  const [articleSearch, setArticleSearch] = useState('');
  // Announcement ownership has not been migrated; never invent a live count.
  void announcementAds;

  useEffect(() => {
    let cancelled = false;

    const loadSettings = async () => {
      try {
        const response = await api.getHomepageSettings();
        if (!cancelled && response) {
          setSettings(mergeHomepageSettings(response as HomepageSettings));
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'تعذر تحميل إعدادات الصفحة الرئيسية.');
          setLoadFailed(true);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadSettings();

    return () => {
      cancelled = true;
    };
  }, []);

  const availablePaths = useMemo(
    () => paths.filter((path) => path.isActive !== false && path.id && path.name),
    [paths],
  );

  const availableArticleLessons = useMemo(
    () =>
      lessons.filter(
        (lesson) =>
          (lesson.type === 'text' || Boolean(lesson.content?.trim())) &&
          lesson.showOnPlatform !== false &&
          lesson.approvalStatus !== 'pending_review' &&
          lesson.approvalStatus !== 'rejected' &&
          lesson.id &&
          lesson.title,
      ),
    [lessons],
  );

  const availableCourses = useMemo(
    () => courses.filter((course) => !course.isPackage && course.id && course.title),
    [courses],
  );

  const filteredFeaturedCourses = useMemo(() => {
    const query = courseSearch.trim().toLowerCase();
    if (!query) {
      return availableCourses;
    }

    return availableCourses.filter((course) =>
      [course.title, course.description, course.category]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query)),
    );
  }, [availableCourses, courseSearch]);

  const filteredFeaturedArticleLessons = useMemo(() => {
    const query = articleSearch.trim().toLowerCase();
    if (!query) {
      return availableArticleLessons;
    }

    return availableArticleLessons.filter((lesson) => {
      const subjectName = subjects.find((subject) => subject.id === lesson.subjectId)?.name || '';
      return [lesson.title, lesson.content, subjectName]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [articleSearch, availableArticleLessons, subjects]);

  const homepageSummary = useMemo(() => {
    const featuredPathsCount = settings.featuredPathIds.length > 0 ? settings.featuredPathIds.length : availablePaths.length;
    const featuredCoursesCount = settings.featuredCourseIds.length > 0 ? settings.featuredCourseIds.length : Math.min(availableCourses.length, 3);
    const featuredArticlesCount =
      (settings.featuredArticleLessonIds?.length || 0) > 0
        ? settings.featuredArticleLessonIds!.length
        : Math.min(availableArticleLessons.length, 3);

    return {
      featuredPathsCount,
      featuredCoursesCount,
      featuredArticlesCount,
      statsCount: settings.stats.filter((item) => item.label.trim().length > 0).length,
      testimonialsCount: settings.testimonials.filter((item) => item.name.trim().length > 0 && item.text.trim().length > 0).length,
    };
  }, [
    availableArticleLessons.length,
    availableCourses.length,
    availablePaths.length,
    settings.featuredArticleLessonIds,
    settings.featuredCourseIds,
    settings.featuredPathIds,
    settings.stats,
    settings.testimonials,
  ]);

  const updateHeroField = <Field extends keyof HomepageSettings['hero']>(
    field: Field,
    value: HomepageSettings['hero'][Field],
  ) => {
    setSettings((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        [field]: value,
      },
    }));
  };

  const updateBrandField = (field: keyof NonNullable<HomepageSettings['brand']>, value: string) => {
    setSettings((prev) => ({
      ...prev,
      brand: {
        ...defaultHomepageSettings.brand,
        ...prev.brand,
        [field]: value,
      },
    }));
  };

  const handleBrandLogoUpload = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('اختر ملف صورة فقط.');
      return;
    }
    if (file.size > 300 * 1024) {
      setError('حجم الشعار كبير. الأفضل ضغطه إلى أقل من 300KB قبل الرفع حتى لا يبطئ الهيدر.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      updateBrandField('logoUrl', String(reader.result || ''));
      setError(null);
      setSuccess('تم تحميل الشعار داخل الإعدادات. اضغط حفظ التعديلات لنشره.');
    };
    reader.onerror = () => setError('تعذر قراءة الشعار. جرّب صورة أخرى.');
    reader.readAsDataURL(file);
  };

  const handleHeroImageUpload = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('اختر ملف صورة فقط.');
      return;
    }
    if (file.size > 900 * 1024) {
      setError('حجم صورة البداية كبير. الأفضل ضغطها إلى أقل من 900KB قبل الرفع.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      updateHeroField('imageUrl', String(reader.result || ''));
      setError(null);
      setSuccess('تم تحميل الصورة داخل الإعدادات. اضغط حفظ التعديلات لنشرها.');
    };
    reader.onerror = () => setError('تعذر قراءة الصورة. جرّب صورة أخرى.');
    reader.readAsDataURL(file);
  };

  const handleGalleryImageUpload = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('اختر ملف صورة فقط.');
      return;
    }
    if (file.size > 900 * 1024) {
      setError('حجم الصورة كبير. الأفضل ضغطها إلى أقل من 900KB قبل الرفع.');
      return;
    }
    const currentGallery = settings.hero.galleryImages || [];
    if (currentGallery.length >= 8) {
      setError('الحد الأقصى لمعرض صور الهيرو هو 8 صور.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setSettings((prev) => ({
        ...prev,
        hero: {
          ...prev.hero,
          galleryImages: [...(prev.hero.galleryImages || []), dataUrl],
        },
      }));
      setError(null);
      setSuccess('تمت إضافة الصورة إلى معرض صور البداية. اضغط حفظ التعديلات لنشرها.');
    };
    reader.onerror = () => setError('تعذر قراءة الصورة. جرّب صورة أخرى.');
    reader.readAsDataURL(file);
  };

  const removeGalleryImage = (index: number) => {
    setSettings((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        galleryImages: (prev.hero.galleryImages || []).filter((_, i) => i !== index),
      },
    }));
  };

  const setGalleryImageAsPrimary = (index: number) => {
    setSettings((prev) => {
      const gallery = [...(prev.hero.galleryImages || [])];
      const selectedImage = gallery[index];
      const oldPrimary = prev.hero.imageUrl || defaultHomepageSettings.hero.imageUrl;

      gallery.splice(index, 1);
      if (oldPrimary && !gallery.includes(oldPrimary)) {
        gallery.unshift(oldPrimary);
      }

      return {
        ...prev,
        hero: {
          ...prev.hero,
          imageUrl: selectedImage,
          galleryImages: gallery,
        },
      };
    });
    setSuccess('تم تعيين الصورة كصورة رئيسية للبداية.');
  };

  const updateSectionField = (field: keyof HomepageSettings['sections'], value: string) => {
    setSettings((prev) => ({
      ...prev,
      sections: {
        ...prev.sections,
        [field]: value,
      },
    }));
  };

  const updateTypographyField = (field: keyof NonNullable<HomepageSettings['typography']>, value: string) => {
    setSettings((prev) => ({
      ...prev,
      typography: {
        ...defaultHomepageSettings.typography,
        ...prev.typography,
        [field]: value,
      },
    }));
  };

  const updateNavigationItem = (
    id: string,
    updates: Partial<NonNullable<NonNullable<HomepageSettings['navigation']>['items']>[number]>,
  ) => {
    setSettings((prev) => {
      const defaults = defaultHomepageSettings.navigation?.items || [];
      const currentItems = prev.navigation?.items?.length ? prev.navigation.items : defaults;
      const nextItems = currentItems.map((item) => (item.id === id ? { ...item, ...updates } : item));
      if (!nextItems.some((item) => item.id === id)) {
        nextItems.push({ id, ...updates });
      }
      return {
        ...prev,
        navigation: {
          ...defaultHomepageSettings.navigation,
          ...prev.navigation,
          items: nextItems,
        },
      };
    });
  };

  const updateNavigationField = (field: keyof NonNullable<HomepageSettings['navigation']>, value: string | boolean) => {
    setSettings((prev) => ({
      ...prev,
      navigation: {
        ...defaultHomepageSettings.navigation,
        ...prev.navigation,
        [field]: value,
        items: prev.navigation?.items?.length ? prev.navigation.items : defaultHomepageSettings.navigation?.items,
      },
    }));
  };

  const updateStat = (index: number, updates: Partial<HomepageStat>) => {
    setSettings((prev) => ({
      ...prev,
      stats: prev.stats.map((stat, statIndex) => (statIndex === index ? { ...stat, ...updates } : stat)),
    }));
  };

  const updateTestimonial = (index: number, updates: Partial<HomepageTestimonial>) => {
    setSettings((prev) => ({
      ...prev,
      testimonials: prev.testimonials.map((item, itemIndex) => (itemIndex === index ? { ...item, ...updates } : item)),
    }));
  };

  const handleTestimonialImageUpload = (index: number, file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('اختر ملف صورة فقط.');
      return;
    }
    if (file.size > 500 * 1024) {
      setError('حجم صورة رأي الطالب كبير. الأفضل ضغطها إلى أقل من 500KB قبل الرفع.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      updateTestimonial(index, { image: String(reader.result || '') });
      setError(null);
      setSuccess('تم تحميل صورة رأي الطالب داخل الإعدادات. اضغط حفظ التعديلات لنشرها.');
    };
    reader.onerror = () => setError('تعذر قراءة الصورة. جرّب صورة أخرى.');
    reader.readAsDataURL(file);
  };

  const toggleId = (collection: string[], id: string) =>
    collection.includes(id) ? collection.filter((item) => item !== id) : [...collection, id];

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const normalizedTestimonials = settings.testimonials
        .filter((item) => item.name.trim().length > 0 && item.text.trim().length > 0)
        .map((item) => ({
          ...item,
          image: withCacheBust(item.image),
        }));
      const payload: HomepageSettings = {
        ...settings,
        brand: { ...defaultHomepageSettings.brand, ...settings.brand, logoUrl: withCacheBust(settings.brand?.logoUrl) },
        hero: {
          ...settings.hero,
          imageUrl: withCacheBust(settings.hero.imageUrl),
          galleryImages: (settings.hero.galleryImages || []).map((img) => withCacheBust(img)),
        },
        sections: { ...settings.sections },
        typography: { ...defaultHomepageSettings.typography, ...settings.typography },
        navigation: { ...defaultHomepageSettings.navigation, ...settings.navigation },
        stats: settings.stats.filter((item) => item.label.trim().length > 0),
        testimonials: normalizedTestimonials,
      };

      const response = await api.updateHomepageSettings(payload, await getCsrfToken());
      window.dispatchEvent(new CustomEvent(HOMEPAGE_SETTINGS_UPDATED, { detail: response }));
      setSettings(mergeHomepageSettings(response as HomepageSettings));
      setSuccess('تم حفظ إعدادات الصفحة الرئيسية بنجاح.');
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'تعذر حفظ إعدادات الصفحة الرئيسية.';
      if (/Authentication required|Invalid token|Token expired|jwt expired|jwt malformed|unauthorized/i.test(message)) {
        await logout();
        setError('انتهت جلسة الإدارة أو لم تصل صلاحية الحفظ للخادم. تم تسجيل الخروج لحمايتك، سجّل الدخول كمدير ثم أعد الحفظ.');
        return;
      }

      setError(message);
    } finally {
      setIsSaving(false);
    }
  };

  return {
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
  };
}
