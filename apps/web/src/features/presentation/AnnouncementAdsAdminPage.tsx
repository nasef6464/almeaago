import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Eye, ImagePlus, Megaphone, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import type {
  AnnouncementAd,
  AnnouncementAudience,
  AnnouncementDisplayMode,
  AnnouncementFrequency,
  AnnouncementImageFit,
} from './announcement-types';
import { useAnnouncementAds } from './useAnnouncementAds';
import { ANNOUNCEMENT_AD_PREVIEW_EVENT } from './AnnouncementAdsOverlay';
import type { AnnouncementAdCreatePayload } from './api';

const MAX_AD_IMAGE_BYTES = 900 * 1024;

const audienceLabels: Record<AnnouncementAudience, string> = {
  all: 'كل الزوار',
  guest: 'غير المسجلين',
  student: 'الطلاب',
  parent: 'أولياء الأمور',
  staff: 'الإدارة والفريق',
};

const displayModeLabels: Record<AnnouncementDisplayMode, string> = {
  modal: 'نافذة وسط الشاشة',
  'top-banner': 'شريط علوي خفيف',
};

const frequencyLabels: Record<AnnouncementFrequency, string> = {
  session: 'مرة في الجلسة',
  once: 'مرة واحدة فقط',
  always: 'كل زيارة',
};

const imageFitLabels: Record<AnnouncementImageFit, string> = {
  cover: 'ملء المساحة',
  contain: 'إظهار الصورة كاملة',
};

const PLATFORM_PRESET_IMAGES = [
  { title: 'استوديو التابلت الذكي', subtitle: 'تدريب تفاعلي ومؤشرات حية', url: '/images/smart-learning-tablet.webp' },
  { title: 'إتقان القدرات والكمي', subtitle: 'حلول ذكية للمسائل', url: '/images/daylight-qudrat-math.webp' },
  { title: 'مختبر التحصيلي العلمي', subtitle: 'علوم ورياضيات', url: '/images/daylight-tahsili-science.webp' },
  { title: 'محاكاة قياس بالوقت', subtitle: 'بيئة اختبارية مطابقة', url: '/images/daylight-mock-simulation.webp' },
  { title: 'المعلم الآلي الذكي AI', subtitle: 'توجيه وتحليل فوري', url: '/images/daylight-ai-tutor.webp' },
  { title: 'فرحة الـ 100% والتفوق', subtitle: 'الكأس الذهبي والقبول', url: '/images/daylight-celebration-100.webp' },
  { title: 'حلبة التنافس المدرسي', subtitle: 'مسابقات الفصول والمدارس', url: '/images/daylight-school-arena.webp' },
  { title: 'بطل القدرات العامة', subtitle: 'كمي ولفظي', url: '/images/qudrat-champion.webp' },
  { title: 'التميز التحصيلي', subtitle: 'علوم ورياضيات', url: '/images/tahsili-excellence.webp' },
  { title: 'محاكاة اختبارات قياس', subtitle: 'بيئة اختبارية مطابقة', url: '/images/mock-exam-simulation.webp' },
  { title: 'المعلم الذكي AI', subtitle: 'تحليل وتدريب موجه', url: '/images/ai-smart-tutor.webp' },
  { title: 'فرحة التفوق 100%', subtitle: 'حقق المئة واستعد للجامعة', url: '/images/score-celebration.webp' },
  { title: 'ميدان التنافس والفصول', subtitle: 'تحديات جماعية للمدارس', url: '/images/classroom-arena.webp' },
];

const AD_TEMPLATES = [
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

const QUICK_DESTINATIONS = [
  { label: 'مسار القدرات', url: '/category/018f0000-0000-7000-8000-000000000030', cta: 'ابدأ التدريب' },
  { label: 'مسار التحصيلي', url: '/category/d242dd63-2c42-54e1-81da-37322e5234a7', cta: 'استكشف التحصيلي' },
  { label: 'اختبارات نافس', url: '/category/a5d9b9ec-625e-5eb1-87b9-0cd8f6073a44', cta: 'خُض الاختبار' },
  { label: 'الدورات', url: '/courses', cta: 'تصفح الدورات' },
  { label: 'تشغيل المدارس', url: '/admin-dashboard/schools', cta: 'إدارة المدارس' },
  { label: 'الرئيسية', url: '/', cta: 'الرئيسية' },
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
  // New ads (including from templates) start as inactive drafts; publishing
  // requires an explicit activation action by the admin.
  isActive: false,
  priority: 10,
});

export function AnnouncementAdsAdminPage() {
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
        // A copy starts as an inactive draft even if the source is active.
        isActive: false,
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

  return (
    <main dir="rtl" className="mx-auto max-w-7xl space-y-6 pb-16 font-sans">
      {/* ── Header ── */}
      <header className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-black text-amber-800 border border-amber-200/60">
                <Megaphone size={14} /> إدارة الإعلانات
              </span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-black text-emerald-700 border border-emerald-200">
                {activeCount} نشط من {sortedAds.length}
              </span>
            </div>
            <h1 className="mt-3 text-2xl font-black text-slate-900 tracking-tight">الإعلانات العائمة والتنبيهات الترويجية</h1>
            <p className="mt-1 text-xs font-medium text-slate-500 leading-6">
              أنشئ إعلانًا بصورة أو رسالة مختصرة، وحدد الجمهور وزر الانتقال داخل المنصة وتوقيت الظهور.
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleAddAd()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-black text-white shadow-xs hover:bg-indigo-700 transition cursor-pointer disabled:opacity-50"
            >
              <Plus size={16} />
              <span>إعلان جديد</span>
            </button>
          </div>
        </div>

        {/* ── القوالب الجاهزة ── */}
        <div className="mt-5 pt-4 border-t border-slate-100">
          <div className="flex items-center gap-2 mb-2.5 text-xs font-black text-slate-700">
            <Sparkles size={14} className="text-amber-500" />
            <span>قوالب إعلانية جاهزة للمنصة (انقر للإنشاء الفوري):</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {AD_TEMPLATES.map((tmpl) => (
              <button
                key={tmpl.title}
                type="button"
                disabled={saving}
                onClick={() => void applyTemplate(tmpl)}
                className="flex flex-col text-right p-3 rounded-xl border border-slate-200/70 bg-slate-50/70 hover:bg-indigo-50/60 hover:border-indigo-200 transition-all cursor-pointer group disabled:opacity-50"
              >
                <span className="text-xs font-black text-slate-900 group-hover:text-indigo-700 line-clamp-1">{tmpl.title}</span>
                <span className="mt-1 text-[11px] text-slate-500 line-clamp-1">{tmpl.body}</span>
                <span className="mt-2 text-[10px] font-bold text-indigo-600 bg-white/80 self-start px-2 py-0.5 rounded border border-slate-200/60">
                  + استخدام القالب
                </span>
              </button>
            ))}
          </div>
        </div>
      </header>

      {(error || loadError) ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800 flex items-center justify-between">
          <span>{error || loadError}</span>
          {error ? <button type="button" onClick={() => setError('')} className="text-rose-700 hover:text-rose-900">✕</button> : null}
        </div>
      ) : null}

      {feedback ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 animate-fade-in flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-emerald-700 hover:text-emerald-900">✕</button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[300px_1fr]">
        {/* ── القائمة الجانبية للإعلانات ── */}
        <div className="space-y-2.5">
          <div className="text-xs font-black text-slate-500 px-1">قائمة الإعلانات المسجلة ({sortedAds.length})</div>
          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs font-bold text-slate-400">
              جارٍ تحميل الإعلانات...
            </div>
          ) : sortedAds.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-xs font-bold text-slate-400">
              لا توجد إعلانات بعد. اضغط "إعلان جديد" للبدء.
            </div>
          ) : (
            sortedAds.map((ad) => (
              <div
                key={ad.id}
                onClick={() => setSelectedId(ad.id)}
                className={`rounded-2xl border p-3.5 text-right shadow-2xs transition-all cursor-pointer ${
                  selectedAd?.id === ad.id
                    ? 'border-indigo-400 bg-indigo-50/70 shadow-xs ring-1 ring-indigo-200'
                    : 'border-slate-200/80 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-black text-slate-900 leading-snug line-clamp-1">{ad.title}</span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={(e) => {
                      e.stopPropagation();
                      void persistPatch(ad.id, { isActive: !ad.isActive });
                    }}
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black transition-colors ${
                      ad.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {ad.isActive ? 'نشط' : 'متوقف'}
                  </button>
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 font-bold">
                  <span>{audienceLabels[ad.audience]}</span>
                  <span className="text-[10px] text-slate-400">{displayModeLabels[ad.displayMode || 'modal']}</span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* ── نموذج التعديل والمعاينة ── */}
        {draft ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 md:p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <h3 className="text-base font-black text-slate-900">تعديل الإعلان: {draft.title}</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleExplicitSave()}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-black text-white shadow-xs hover:bg-indigo-700 transition disabled:opacity-50"
                  >
                    <Save size={14} />
                    <span>{saving ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={previewSelected}
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-black text-slate-950 shadow-xs hover:bg-amber-400 transition"
                  >
                    <Eye size={14} />
                    <span>معاينة حية</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void duplicateSelected()}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <Copy size={13} />
                    <span>نسخ</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      if (confirm(`هل أنت متأكد من حذف الإعلان "${draft.title}"؟`)) {
                        setSaving(true);
                        setError('');
                        try {
                          await deleteAd(draft.id);
                          setFeedback('تم حذف الإعلان.');
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'تعذر حذف الإعلان.');
                        } finally {
                          setSaving(false);
                        }
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 size={13} />
                    <span>حذف</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="space-y-1.5 md:col-span-2">
                  <span className="text-xs font-bold text-slate-700">عنوان الإعلان</span>
                  <input
                    value={draft.title}
                    onChange={(event) => updateDraftField({ title: event.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-bold outline-none focus:border-indigo-400"
                  />
                </label>

                <label className="space-y-1.5 md:col-span-2">
                  <span className="text-xs font-bold text-slate-700">النص المختصر</span>
                  <textarea
                    value={draft.body || ''}
                    onChange={(event) => updateDraftField({ body: event.target.value })}
                    rows={2}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs outline-none focus:border-indigo-400"
                  />
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-bold text-slate-700">الجمهور المستهدف</span>
                  <select
                    value={draft.audience}
                    onChange={(event) => updateDraftField({ audience: event.target.value as AnnouncementAudience }, true)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-bold outline-none focus:border-indigo-400"
                  >
                    {Object.entries(audienceLabels).map(([key, label]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-bold text-slate-700">شكل الظهور</span>
                  <select
                    value={draft.displayMode || 'modal'}
                    onChange={(event) => updateDraftField({ displayMode: event.target.value as AnnouncementDisplayMode }, true)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-bold outline-none focus:border-indigo-400"
                  >
                    {Object.entries(displayModeLabels).map(([key, label]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-bold text-slate-700">تكرار الظهور</span>
                  <select
                    value={draft.frequency || 'session'}
                    onChange={(event) => updateDraftField({ frequency: event.target.value as AnnouncementFrequency }, true)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-bold outline-none focus:border-indigo-400"
                  >
                    {Object.entries(frequencyLabels).map(([key, label]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-bold text-slate-700">التأخير قبل الظهور (ثوانٍ)</span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={draft.delaySeconds ?? 0}
                    onChange={(event) => updateDraftField({ delaySeconds: Number(event.target.value) || 0 })}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-bold outline-none focus:border-indigo-400"
                  />
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-bold text-slate-700">نص زر الإجراء (CTA)</span>
                  <input
                    value={draft.ctaLabel || ''}
                    onChange={(event) => updateDraftField({ ctaLabel: event.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-bold outline-none focus:border-indigo-400"
                  />
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-bold text-slate-700">رابط زر الإجراء (URL)</span>
                  <input
                    value={draft.ctaUrl || ''}
                    onChange={(event) => updateDraftField({ ctaUrl: event.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-mono outline-none focus:border-indigo-400"
                  />
                </label>
              </div>

              {/* ── وجهات سريعة ── */}
              <div className="pt-2">
                <span className="text-[11px] font-black text-slate-500">وجهات سريعة داخل المنصة:</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {QUICK_DESTINATIONS.map((dest) => (
                    <button
                      key={dest.label}
                      type="button"
                      onClick={() => updateDraftField({ ctaUrl: dest.url, ctaLabel: dest.cta }, true)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-indigo-200 hover:bg-indigo-50"
                    >
                      {dest.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* ── اختيار وتخصيص صورة الإعلان ── */}
              <div className="space-y-2 pt-2 border-t">
                <span className="text-xs font-bold text-slate-700">صورة الإعلان</span>
                <div className="flex items-center gap-2">
                  <input
                    value={draft.imageUrl || ''}
                    placeholder="رابط الصورة أو اختر من المعرض أدناه..."
                    onChange={(event) => updateDraftField({ imageUrl: event.target.value })}
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono outline-none focus:border-indigo-400"
                  />
                  <label className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-100 cursor-pointer">
                    <ImagePlus size={14} />
                    <span>رفع</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageUpload(e.target.files?.[0])}
                    />
                  </label>
                </div>

                <div className="mt-3">
                  <span className="text-[11px] font-black text-slate-500">معرض صور المنصة الجاهزة (انقر للاختيار):</span>
                  <div className="mt-2 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-48 overflow-y-auto p-1 border rounded-xl">
                    {PLATFORM_PRESET_IMAGES.map((img) => (
                      <button
                        key={img.url}
                        type="button"
                        onClick={() => updateDraftField({ imageUrl: img.url }, true)}
                        className={`group relative rounded-lg overflow-hidden border transition ${
                          draft.imageUrl === img.url ? 'ring-2 ring-indigo-600 border-indigo-600' : 'border-slate-200 hover:border-indigo-300'
                        }`}
                        title={`${img.title} - ${img.subtitle}`}
                      >
                        <img src={img.url} alt={img.title} className="h-14 w-full object-cover" />
                        <span className="absolute inset-x-0 bottom-0 bg-black/70 p-0.5 text-[9px] font-black text-white text-center truncate block">
                          {img.title}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* ── المعاينة المصغرة ── */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-xs font-black text-slate-700">المعاينة التقريبية</span>
                <span className="text-[10px] font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">
                  {displayModeLabels[draft.displayMode || 'modal']}
                </span>
              </div>

              {draft.displayMode === 'top-banner' ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    {draft.imageUrl ? (
                      <img src={draft.imageUrl} alt="" className="h-10 w-14 rounded object-cover" />
                    ) : (
                      <div className="h-10 w-14 rounded bg-indigo-600 flex items-center justify-center text-white text-[10px] font-bold">
                        إعلان
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-black text-slate-900 truncate">{draft.title}</div>
                      {draft.body ? <div className="text-[10px] text-slate-500 truncate">{draft.body}</div> : null}
                    </div>
                  </div>
                  {draft.ctaLabel ? (
                    <div className="text-center rounded-lg bg-amber-500 py-1 text-xs font-black text-slate-950">
                      {draft.ctaLabel}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                  {draft.imageUrl ? (
                    <img src={draft.imageUrl} alt="" className="h-32 w-full object-cover" />
                  ) : (
                    <div className="h-20 bg-indigo-900 text-white p-3 flex items-center justify-center font-black text-xs">
                      {draft.title}
                    </div>
                  )}
                  <div className="p-3 space-y-2">
                    <div className="text-xs font-black text-slate-900">{draft.title}</div>
                    {draft.body ? <div className="text-[11px] text-slate-500 leading-snug">{draft.body}</div> : null}
                    {draft.ctaLabel ? (
                      <div className="text-center rounded-xl bg-amber-500 py-2 text-xs font-black text-slate-950 shadow-sm">
                        {draft.ctaLabel}
                      </div>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}
