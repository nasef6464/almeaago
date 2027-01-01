import { UnifiedFileInput } from '../../shared/components/UnifiedFileInput';
import { UPLOAD_POLICIES } from '../../shared/upload/unifiedUpload';
import { Image as ImageIcon, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import type { HomepageSettings } from './homepage-types';
import { DEFAULT_HERO_BOY_IMAGE, PLATFORM_PRESET_IMAGES } from './homepageManagerDefaults';
import { ColorField, TextAreaField, TextField } from './HomepageManagerControls';

interface HomepageHeroSectionProps {
  hero: HomepageSettings['hero'];
  onUpdateHeroField: <Field extends keyof HomepageSettings['hero']>(
    field: Field,
    value: HomepageSettings['hero'][Field],
  ) => void;
  onUploadHeroImage: (file?: File | null) => void;
  onUploadGalleryImage: (file?: File | null) => void;
  onSetGalleryPrimary: (index: number) => void;
  onRemoveGalleryImage: (index: number) => void;
}

export function HomepageHeroSection({
  hero,
  onUpdateHeroField,
  onUploadHeroImage,
  onUploadGalleryImage,
  onSetGalleryPrimary,
  onRemoveGalleryImage,
}: HomepageHeroSectionProps) {
  return (
    <section id="hero-section" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5 scroll-mt-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
          <ImageIcon size={18} />
        </div>
        <div>
          <h2 className="font-bold text-gray-900">قسم البداية (Hero)</h2>
          <p className="text-sm text-gray-500">العنوان الرئيسي، الأزرار، الصورة، والبطاقة العائمة.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <TextField label="الشارة الصغيرة" value={hero.badgeText || ''} onChange={(value) => onUpdateHeroField('badgeText', value)} />
        <div className="md:col-span-2 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">الصورة الرئيسية</label>
              <p className="text-xs leading-6 text-gray-500">
                الأبعاد المناسبة: 1200×800 أو 3:2، ويفضل WebP/JPG أقل من 900KB حتى تفتح الصفحة بسرعة.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-bold text-blue-700 border border-blue-100 hover:bg-blue-50">
                <Upload size={16} />
                رفع صورة
                <UnifiedFileInput
                  policy={UPLOAD_POLICIES.heroImage}
                  className="hidden"
                  onFile={({ file }) => onUploadHeroImage(file)}
                />
              </label>
              <button
                type="button"
                onClick={() => onUpdateHeroField('imageUrl', DEFAULT_HERO_BOY_IMAGE)}
                className="rounded-xl border border-amber-100 bg-white px-4 py-2 text-sm font-bold text-amber-700 hover:bg-amber-50"
              >
                صورة ولد افتراضية
              </button>
            </div>
          </div>
          <TextField label="رابط الصورة أو الصورة المرفوعة" value={hero.imageUrl || ''} onChange={(value) => onUpdateHeroField('imageUrl', value)} />
          <TextField label="وصف الصورة للظهور والبحث" value={hero.imageAlt || ''} onChange={(value) => onUpdateHeroField('imageAlt', value)} />
          {hero.imageUrl ? (
            <img loading="lazy" decoding="async" src={hero.imageUrl} alt="" className="h-40 w-full rounded-2xl object-cover border border-white shadow-sm" />
          ) : null}
        </div>

        <div className="md:col-span-2 rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/50 via-white to-blue-50/40 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-indigo-100/80 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                <Sparkles size={16} />
              </div>
              <div>
                <h3 className="text-sm font-black text-gray-900">معرض صور الهيرو المتغيرة (Smart Photo Rotator)</h3>
                <p className="text-xs text-gray-500">أضف عدة صور لتبديلها بسلاسة وهدوء وإعطاء حيوية وتنوع للصفحة الرئيسية.</p>
              </div>
            </div>
            <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-black text-white hover:bg-indigo-700 transition-colors shadow-xs">
              <Plus size={15} />
              إضافة صورة للمعرض
              <UnifiedFileInput
                policy={UPLOAD_POLICIES.galleryImage}
                className="hidden"
                onFile={({ file }) => onUploadGalleryImage(file)}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-center gap-3 bg-white p-3 rounded-xl border border-gray-200/80">
              <input
                type="checkbox"
                id="autoRotateImages"
                checked={hero.autoRotateImages !== false}
                onChange={(e) => onUpdateHeroField('autoRotateImages', e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
              />
              <label htmlFor="autoRotateImages" className="text-xs font-bold text-gray-800 cursor-pointer">
                تفعيل التدوير التلقائي للصور (Crossfade)
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 bg-white p-2.5 rounded-xl border border-gray-200/80">
              <span className="text-xs font-bold text-gray-700">سرعة التبديل:</span>
              <select
                value={hero.rotateIntervalSeconds || 6}
                onChange={(e) => onUpdateHeroField('rotateIntervalSeconds', Number(e.target.value))}
                className="text-xs font-bold bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1 text-gray-800 focus:ring-indigo-500"
              >
                <option value={4}>كل 4 ثوانٍ (سريع)</option>
                <option value={6}>كل 6 ثوانٍ (متوازن - موصى به)</option>
                <option value={8}>كل 8 ثوانٍ (هادئ)</option>
                <option value={12}>كل 12 ثانية (بطيء جداً)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-bold text-gray-600 block">الصور المعروضة حالياً في الهيرو:</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="relative group rounded-xl overflow-hidden border-2 border-indigo-500 shadow-xs aspect-[4/3] bg-gray-100">
                <img
                  loading="lazy"
                  decoding="async"
                  src={hero.imageUrl || DEFAULT_HERO_BOY_IMAGE}
                  alt="الصورة الرئيسية"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-1.5 right-1.5 bg-indigo-600 text-white text-[10px] font-black px-2 py-0.5 rounded-md shadow-xs">
                  الرئيسية
                </span>
              </div>

              {(hero.galleryImages || []).map((galleryImg, gIdx) => (
                <div key={`gallery-thumb-${gIdx}`} className="relative group rounded-xl overflow-hidden border border-gray-200 shadow-xs aspect-[4/3] bg-gray-100">
                  <img
                    loading="lazy"
                    decoding="async"
                    src={galleryImg}
                    alt={`صورة ${gIdx + 2}`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-1.5 right-1.5 bg-slate-900/80 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md">
                    #{gIdx + 2}
                  </span>
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 p-2">
                    <button
                      type="button"
                      onClick={() => onSetGalleryPrimary(gIdx)}
                      className="px-2 py-1 bg-white text-indigo-700 hover:bg-indigo-50 rounded-lg text-[10px] font-black transition-colors"
                      title="تعيين كصورة رئيسية"
                    >
                      رئيسية
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveGalleryImage(gIdx)}
                      className="p-1.5 bg-rose-600 text-white hover:bg-rose-700 rounded-lg transition-colors"
                      title="حذف من المعرض"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}

              {(!hero.galleryImages || hero.galleryImages.length === 0) && (
                <label className="border-2 border-dashed border-gray-300 hover:border-indigo-400 rounded-xl aspect-[4/3] flex flex-col items-center justify-center text-center p-3 cursor-pointer bg-white/50 hover:bg-indigo-50/30 transition-all">
                  <Plus size={20} className="text-gray-400 mb-1" />
                  <span className="text-[11px] font-bold text-gray-500">إضافة صورة أخرى</span>
                  <UnifiedFileInput
                    policy={UPLOAD_POLICIES.galleryImage}
                    className="hidden"
                    onFile={({ file }) => onUploadGalleryImage(file)}
                  />
                </label>
              )}
            </div>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-gray-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-black text-indigo-950">
                <Sparkles size={14} className="text-amber-500" />
                <span>مكتبة صور المنصة الرسمية (13 صورة احترافية للقدرات والتحصيلي):</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    const daylightUrls = PLATFORM_PRESET_IMAGES.filter((p) => p.pack === 'daylight').map((p) => p.url);
                    onUpdateHeroField('galleryImages', daylightUrls);
                  }}
                  className="text-[11px] font-black text-amber-800 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-lg border border-amber-200 transition-colors cursor-pointer"
                >
                  ☀️ تطبيق باقة الاستوديو النهاري (7 صور)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const neonUrls = PLATFORM_PRESET_IMAGES.filter((p) => p.pack === 'neon').map((p) => p.url);
                    onUpdateHeroField('galleryImages', neonUrls);
                  }}
                  className="text-[11px] font-black text-purple-800 bg-purple-50 hover:bg-purple-100 px-2.5 py-1 rounded-lg border border-purple-200 transition-colors cursor-pointer"
                >
                  🌙 تطبيق النمط السيبراني (6 صور)
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {PLATFORM_PRESET_IMAGES.map((preset) => (
                <div key={preset.url} className="rounded-xl border border-gray-200/80 bg-gray-50/60 p-1.5 space-y-1.5 group hover:border-indigo-300 transition-colors">
                  <div className="relative aspect-[3/2] rounded-lg overflow-hidden border border-gray-200 bg-gray-100 shadow-2xs">
                    <img loading="lazy" decoding="async" src={preset.url} alt={preset.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                  </div>
                  <div className="text-[10px] font-black text-gray-800 truncate text-center">{preset.title}</div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onUpdateHeroField('imageUrl', preset.url)}
                      className="flex-1 py-1 rounded-md bg-white hover:bg-indigo-50 border border-gray-200 text-indigo-700 text-[10px] font-black text-center shadow-2xs transition-colors cursor-pointer"
                      title="تعيين كصورة رئيسية"
                    >
                      رئيسية
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const current = hero.galleryImages || [];
                        if (!current.includes(preset.url)) {
                          onUpdateHeroField('galleryImages', [...current, preset.url]);
                        }
                      }}
                      className="flex-1 py-1 rounded-md bg-white hover:bg-amber-50 border border-gray-200 text-amber-700 text-[10px] font-black text-center shadow-2xs transition-colors cursor-pointer"
                      title="إضافة للمعرض الدوار"
                    >
                      + معرض
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <TextField label="مقدمة العنوان" value={hero.titlePrefix || ''} onChange={(value) => onUpdateHeroField('titlePrefix', value)} />
        <TextField label="الكلمة المميزة" value={hero.titleHighlight || ''} onChange={(value) => onUpdateHeroField('titleHighlight', value)} />
        <TextField label="نهاية العنوان" value={hero.titleSuffix || ''} onChange={(value) => onUpdateHeroField('titleSuffix', value)} />
        <ColorField label="لون الشارة" value={hero.badgeTextColor || ''} fallback="#2563eb" onChange={(value) => onUpdateHeroField('badgeTextColor', value)} />
        <ColorField label="لون مقدمة العنوان" value={hero.titlePrefixColor || ''} fallback="#111827" onChange={(value) => onUpdateHeroField('titlePrefixColor', value)} />
        <ColorField label="لون الكلمة المميزة" value={hero.titleHighlightColor || ''} fallback="#2563eb" onChange={(value) => onUpdateHeroField('titleHighlightColor', value)} />
        <ColorField label="لون نهاية العنوان" value={hero.titleSuffixColor || ''} fallback="#111827" onChange={(value) => onUpdateHeroField('titleSuffixColor', value)} />
        <ColorField label="لون الوصف الرئيسي" value={hero.descriptionColor || ''} fallback="#4b5563" onChange={(value) => onUpdateHeroField('descriptionColor', value)} />
        <TextField label="عنوان البطاقة العائمة" value={hero.floatingCardTitle || ''} onChange={(value) => onUpdateHeroField('floatingCardTitle', value)} />
        <TextField label="وصف البطاقة العائمة" value={hero.floatingCardSubtitle || ''} onChange={(value) => onUpdateHeroField('floatingCardSubtitle', value)} />
        <TextField label="نص نسبة التقدم" value={hero.floatingCardProgressValue || ''} onChange={(value) => onUpdateHeroField('floatingCardProgressValue', value)} />
        <TextField label="زر البداية" value={hero.primaryCtaLabel || ''} onChange={(value) => onUpdateHeroField('primaryCtaLabel', value)} />
        <TextField label="رابط زر البداية" value={hero.primaryCtaLink || ''} onChange={(value) => onUpdateHeroField('primaryCtaLink', value)} />
        <ColorField label="لون زر البداية" value={hero.primaryCtaColor || ''} fallback="#f59e0b" onChange={(value) => onUpdateHeroField('primaryCtaColor', value)} />
        <TextField label="زر ثانوي" value={hero.secondaryCtaLabel || ''} onChange={(value) => onUpdateHeroField('secondaryCtaLabel', value)} />
        <TextField label="رابط الزر الثانوي" value={hero.secondaryCtaLink || ''} onChange={(value) => onUpdateHeroField('secondaryCtaLink', value)} />
        <ColorField label="لون الزر الثانوي" value={hero.secondaryCtaColor || ''} fallback="#374151" onChange={(value) => onUpdateHeroField('secondaryCtaColor', value)} />
        <TextField label="زر ثالث" value={hero.tertiaryCtaLabel || ''} onChange={(value) => onUpdateHeroField('tertiaryCtaLabel', value)} />
        <TextField label="رابط الزر الثالث" value={hero.tertiaryCtaLink || ''} onChange={(value) => onUpdateHeroField('tertiaryCtaLink', value)} />
        <ColorField label="لون الزر الثالث" value={hero.tertiaryCtaColor || ''} fallback="#4f46e5" onChange={(value) => onUpdateHeroField('tertiaryCtaColor', value)} />
      </div>

      <TextAreaField label="الوصف الرئيسي" value={hero.description || ''} onChange={(value) => onUpdateHeroField('description', value)} rows={4} />
    </section>
  );
}
