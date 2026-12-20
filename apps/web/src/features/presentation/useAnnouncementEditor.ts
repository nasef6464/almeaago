import { useEffect, useMemo, useRef, useState } from 'react';
import type { AnnouncementAd, AnnouncementAudience, AnnouncementDisplayMode, AnnouncementFrequency } from './announcement-types';
import { useAnnouncementAds } from './useAnnouncementAds';
import { ANNOUNCEMENT_AD_PREVIEW_EVENT } from './AnnouncementAdsOverlay';
import type { AnnouncementAdCreatePayload } from './api';

const MAX_AD_IMAGE_BYTES = 900 * 1024;

export const AD_TEMPLATES = [
  {
    title: 'مفاجأة سارة - خصم خاص على الاشتراكات',
    body: 'استفد من العرض الحصري لمنصة المئة واشترك الآن للوصول الكامل إلى بنك الأسئلة والشروحات التفاعلية.',
    ctaLabel: 'استفد من العرض الآن',
    ctaUrl: '/courses',
    imageUrl: '/images/score-celebration.webp',
    audience: 'all' as AnnouncementAudience,
    displayMode: 'modal' as AnnouncementDisplayMode,
    frequency: 'session' as AnnouncementFrequency,
    priority: 5,
  },
  {
    title: 'انطلاق تدريب مسار القدرات العامة',
    body: 'ابدأ خطتك المكثفة مع شروحات الكمي واللفظي واختبارات المحاكاة الذكية المقاسة بالوقت.',
    ctaLabel: 'ابدأ التدريب فوراً',
    ctaUrl: '/category/018f0000-0000-7000-8000-000000000030',
    imageUrl: '/images/qudrat-champion.webp',
    audience: 'student' as AnnouncementAudience,
    displayMode: 'modal' as AnnouncementDisplayMode,
    frequency: 'session' as AnnouncementFrequency,
    priority: 10,
  },
  {
    title: 'اختبارات نافس الوطنية المحاكية',
    body: 'قيّم مهاراتك في اختبارات نافس الوزارية مع تصحيح فوري ورصد للمفاهيم التي تحتاج تقوية.',
    ctaLabel: 'خُض الاختبار التجريبي',
    ctaUrl: '/category/a5d9b9ec-625e-5eb1-87b9-0cd8f6073a44',
    imageUrl: '/images/mock-exam-simulation.webp',
    audience: 'student' as AnnouncementAudience,
    displayMode: 'top-banner' as AnnouncementDisplayMode,
    frequency: 'always' as AnnouncementFrequency,
    priority: 15,
  },
  {
    title: 'بوابة المدارس والفصول الذكية',
    body: 'اربط مدرستك وفصولك الذكية بمنصة المئة لتحصل على تقارير تفصيلية ومتابعة مستمرة لطلابك.',
    ctaLabel: 'استكشف بوابة المدارس',
    ctaUrl: '/admin-dashboard/schools',
    imageUrl: '/images/classroom-arena.webp',
    audience: 'staff' as AnnouncementAudience,
    displayMode: 'modal' as AnnouncementDisplayMode,
    frequency: 'session' as AnnouncementFrequency,
    priority: 20,
  },
];

const createDefaultPayload = (): AnnouncementAdCreatePayload => ({
  title: 'إعلان جديد',
  body: '',
  imageUrl: '',
  ctaLabel: 'افتح الآن',
  ctaUrl: '/',
  audience: 'all',
  displayMode: 'modal',
  frequency: 'session',
  imageFit: 'cover',
  delaySeconds: 0,
  isActive: true,
  priority: 10,
});

export function useAnnouncementEditor() {
  const { ads, loading, error: loadError, createAd, updateAd, deleteAd } = useAnnouncementAds({ mode: 'admin' });
  const [selectedId, setSelectedId] = useState('');
  const [draft, setDraft] = useState<AnnouncementAd | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const debounceRef = useRef<number | null>(null);

  const sortedAds = useMemo(
    () => [...ads].sort((a, b) => a.priority - b.priority || b.createdAt - a.createdAt),
    [ads],
  );

  const selectedAd = sortedAds.find((ad) => ad.id === selectedId) || sortedAds[0];
  const activeCount = sortedAds.filter((ad) => ad.isActive).length;

  useEffect(() => {
    if (!selectedAd) {
      setDraft(null);
      return;
    }
    setDraft(selectedAd);
  }, [selectedAd?.id]);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  const persistPatch = async (id: string, patch: Partial<AnnouncementAd>, successMsg = 'تم حفظ التعديل.') => {
    setSaving(true);
    setError('');
    try {
      const updated = await updateAd(id, patch);
      setDraft((prev) => (prev && prev.id === id ? { ...prev, ...updated } : prev));
      setFeedback(successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ التعديل.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddAd = async () => {
    setSaving(true);
    setError('');
    try {
      const created = await createAd(createDefaultPayload());
      setSelectedId(created.id);
      setDraft(created);
      setFeedback('تم إنشاء إعلان جديد.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الإعلان.');
    } finally {
      setSaving(false);
    }
  };

  const applyTemplate = async (template: typeof AD_TEMPLATES[number]) => {
    setSaving(true);
    setError('');
    try {
      const created = await createAd({
        ...createDefaultPayload(),
        ...template,
      });
      setSelectedId(created.id);
      setDraft(created);
      setFeedback(`تم إنشاء إعلان جديد من قالب "${template.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الإعلان من القالب.');
    } finally {
      setSaving(false);
    }
  };

  const duplicateSelected = async () => {
    if (!draft) return;
    setSaving(true);
    setError('');
    try {
      const created = await createAd({
        title: `[نسخة] ${draft.title}`,
        body: draft.body || '',
        imageUrl: draft.imageUrl || '',
        ctaLabel: draft.ctaLabel || '',
        ctaUrl: draft.ctaUrl || '',
        audience: draft.audience,
        displayMode: draft.displayMode || 'modal',
        frequency: draft.frequency || 'session',
        imageFit: draft.imageFit || 'cover',
        delaySeconds: draft.delaySeconds ?? 0,
        isActive: draft.isActive,
        priority: draft.priority,
        startsAt: draft.startsAt,
        endsAt: draft.endsAt,
      });
      setSelectedId(created.id);
      setDraft(created);
      setFeedback('تم تكرار الإعلان بنجاح.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تكرار الإعلان.');
    } finally {
      setSaving(false);
    }
  };

  const updateDraftField = (data: Partial<AnnouncementAd>, immediate = false) => {
    if (!draft) return;
    const nextDraft = { ...draft, ...data };
    setDraft(nextDraft);
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (immediate) {
      void persistPatch(draft.id, data);
      return;
    }
    const targetId = draft.id;
    debounceRef.current = window.setTimeout(() => {
      if (nextDraft.title.trim()) {
        void persistPatch(targetId, {
          title: nextDraft.title,
          body: nextDraft.body || '',
          ctaLabel: nextDraft.ctaLabel || '',
          ctaUrl: nextDraft.ctaUrl || '',
          imageUrl: nextDraft.imageUrl || '',
          delaySeconds: nextDraft.delaySeconds ?? 0,
        });
      }
    }, 450);
  };

  const handleExplicitSave = async () => {
    if (!draft) return;
    if (!draft.title.trim()) {
      setError('عنوان الإعلان مطلوب.');
      return;
    }
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    await persistPatch(draft.id, {
      title: draft.title,
      body: draft.body || '',
      imageUrl: draft.imageUrl || '',
      ctaLabel: draft.ctaLabel || '',
      ctaUrl: draft.ctaUrl || '',
      audience: draft.audience,
      displayMode: draft.displayMode || 'modal',
      frequency: draft.frequency || 'session',
      imageFit: draft.imageFit || 'cover',
      delaySeconds: draft.delaySeconds ?? 0,
      isActive: draft.isActive,
      priority: draft.priority,
    });
  };

  const previewSelected = () => {
    const target = draft || selectedAd;
    if (!target) return;
    window.dispatchEvent(new CustomEvent(ANNOUNCEMENT_AD_PREVIEW_EVENT, { detail: { id: target.id, ad: target } }));
    setFeedback('تم فتح معاينة الإعلان على الموقع.');
  };

  const handleImageUpload = (file?: File) => {
    if (!file || !draft) return;
    if (file.size > MAX_AD_IMAGE_BYTES) {
      setError('الصورة كبيرة. يفضل صورة أقل من 900KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const imageUrl = String(reader.result || '');
      updateDraftField({ imageUrl }, true);
    };
    reader.readAsDataURL(file);
  };


  return {
    loading, loadError, deleteAd, setSelectedId,
    draft, saving, setSaving, feedback,
    setFeedback, error, setError, sortedAds,
    selectedAd, activeCount, persistPatch, handleAddAd,
    applyTemplate, duplicateSelected, updateDraftField, handleExplicitSave,
    previewSelected, handleImageUpload,
  };
}
