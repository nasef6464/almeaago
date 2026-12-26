import { Loader2, Save, Sparkles } from 'lucide-react';
import type { FormEvent } from 'react';

import type { CourseDetail } from '../api/content-types';

type Props = {
  course: CourseDetail;
  canMutate: boolean;
  isAdmin: boolean;
  mutating: boolean;
  offerMode: '' | 'free' | 'paid';
  setOfferMode: (value: '' | 'free' | 'paid') => void;
  price: string;
  setPrice: (value: string) => void;
  currency: string;
  setCurrency: (value: string) => void;
  originalPrice: number;
  setOriginalPrice: (value: number) => void;
  fakeStudentsCount: number;
  setFakeStudentsCount: (value: number) => void;
  fakeRating: number;
  setFakeRating: (value: number) => void;
  category: string;
  setCategory: (value: string) => void;
  trailerVideoUrl: string;
  setTrailerVideoUrl: (value: string) => void;
  onSaveOffer: (event: FormEvent) => void;
  onSaveSettings: (event: FormEvent) => void;
};

/**
 * Commerce offer pricing and marketing social-proof tab for CourseEditorPanel.
 */
export function CoursePricingTab({
  course,
  canMutate,
  isAdmin,
  mutating,
  offerMode,
  setOfferMode,
  price,
  setPrice,
  currency,
  setCurrency,
  originalPrice,
  setOriginalPrice,
  fakeStudentsCount,
  setFakeStudentsCount,
  fakeRating,
  setFakeRating,
  category,
  setCategory,
  trailerVideoUrl,
  setTrailerVideoUrl,
  onSaveOffer,
  onSaveSettings,
}: Props) {
  return (
    <div className="space-y-5 bg-gray-50 p-4 sm:p-6">
      <form id="course-settings-form" onSubmit={onSaveOffer} noValidate className="space-y-5">
        <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg font-black text-gray-900">الأسعار والتجارة (Commerce & Pricing)</h2>
            <p className="mt-1 text-xs text-gray-500 font-medium">
              حدد نوع العرض صراحةً. يحفظ سعر التجارة مستقلًا عن إعدادات العرض التسويقي.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <label className="space-y-1.5">
              <span className="text-xs font-black text-gray-700">نوع العرض *</span>
              <select
                data-testid="course-offer-mode"
                required
                disabled={!canMutate || !isAdmin}
                value={offerMode}
                onChange={(e) => {
                  const mode = e.target.value as '' | 'free' | 'paid';
                  setOfferMode(mode);
                  setPrice(mode === 'free' ? '0' : '');
                }}
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold"
              >
                <option value="">اختر نوع العرض</option>
                <option value="free">مجاني</option>
                <option value="paid">مدفوع</option>
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-black text-gray-700">السعر الفعلي الحالي *</span>
              <input
                data-testid="course-offer-price"
                disabled={!canMutate || !isAdmin || offerMode !== 'paid'}
                required={offerMode === 'paid'}
                type="text"
                inputMode="decimal"
                value={offerMode === 'free' ? '0' : price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-black text-gray-700">العملة</span>
              <select
                disabled={!canMutate || !isAdmin}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold"
              >
                <option value="SAR">SAR (ريال سعودي)</option>
                <option value="ر.س">ر.س (ريال سعودي)</option>
                {currency !== 'SAR' && currency !== 'ر.س' ? <option value={currency}>{currency}</option> : null}
              </select>
            </label>
          </div>
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4 text-xs font-bold leading-6 text-indigo-900">
            {!offerMode
              ? 'لم يتم تحديد عرض التجارة.'
              : offerMode === 'free'
                ? 'عرض مجاني صريح.'
                : price.trim() && Number(price) > 0
                  ? 'سعر العرض المدفوع: ' + price + ' ' + currency
                  : 'أدخل سعر العرض المدفوع.'}
            {course.commerceOffer && (course.commerceOffer.status !== 'active' || !course.commerceOffer.isVisible)
              ? ' حالة العرض الحالية غير متاحة للطالب، ولن تتغير عند حفظ السعر.'
              : ''}
          </div>

          {course.commerceOffer ? (
            <div data-testid="course-commerce-offer-status" className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs font-bold text-emerald-900">
              عرض التجارة المعتمد: {course.commerceOffer.code} —{' '}
              {course.commerceOffer.accessMode === 'paid'
                ? `${course.commerceOffer.priceMinor / 100} ${course.commerceOffer.currency}`
                : 'مجاني'}{' '}
              ({course.commerceOffer.status === 'active' && course.commerceOffer.isVisible ? 'نشط وظاهر' : 'غير نشط'})
            </div>
          ) : (
            <div data-testid="course-commerce-offer-warning" className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs font-bold text-amber-900">
              {isAdmin
                ? 'لم يُنشأ منتج التجارة المعتمد لهذه الدورة بعد؛ اختر نوع العرض صراحةً ثم احفظه.'
                : 'هذه الدورة دون منتج تجارة نشط؛ لن تُعتمد أو تُنشر حتى يفعّل المشرف عرض التجارة.'}
            </div>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!canMutate || !isAdmin || mutating}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white disabled:opacity-50"
            >
              {mutating ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />} حفظ الأسعار
            </button>
          </div>
        </section>
      </form>
      <form onSubmit={onSaveSettings} className="space-y-5">
        {/* Social Proof & Marketing */}
        <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles size={18} className="text-amber-500" />
              <h2 className="text-lg font-black text-gray-900">أرقام الظهور والتسويق (Social Proof & Stats)</h2>
            </div>
            <p className="mt-1 text-xs text-gray-500 font-medium">
              حدد أعداد الطلاب المعروضة والتقييمات الإضافية لتعزيز ثقة الطلاب وإبراز الإقبال، وفيديو الإعلان التشويقي.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1.5">
              <span className="text-xs font-black text-gray-700">السعر الأصلي (قبل الخصم)</span>
              <input
                disabled={!canMutate}
                type="number"
                min={0}
                step="0.01"
                value={originalPrice}
                onChange={(e) => setOriginalPrice(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold"
              />
              <span className="text-[10px] text-gray-400">للظهور التسويقي فقط، ولا يغير سعر الشراء</span>
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-black text-gray-700">عدد طلاب تجريبي للمعاينة</span>
              <input
                disabled={!canMutate}
                type="number"
                min={0}
                value={fakeStudentsCount}
                onChange={(e) => setFakeStudentsCount(Number(e.target.value) || 0)}
                placeholder="مثال: 1250"
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold"
              />
              <span className="text-[10px] text-gray-400">للمعاينة الخاصة بالمالك فقط، ولا يضاف إلى عدد الطلاب الحقيقي</span>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-black text-gray-700">تقييم تجريبي للمعاينة</span>
              <input
                disabled={!canMutate}
                type="number"
                min={0}
                max={5}
                step={0.1}
                value={fakeRating}
                onChange={(e) => setFakeRating(Number(e.target.value) || 0)}
                placeholder="5.0"
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold"
              />
              <span className="text-[10px] text-gray-400">للمعاينة الخاصة بالمالك فقط، الصفر يعني عدم عرض تقييم تجريبي</span>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-black text-gray-700">تصنيف الدورة (Category)</span>
              <input
                disabled={!canMutate}
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="القدرات العامة"
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold"
              />
              <span className="text-[10px] text-gray-400">يظهر كشارة تصنيفية على بطاقة الدورة</span>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-black text-gray-700">فيديو البرومو / المعاينة (Trailer URL)</span>
              <input
                disabled={!canMutate}
                type="url"
                value={trailerVideoUrl}
                onChange={(e) => setTrailerVideoUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=..."
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold"
              />
              <span className="text-[10px] text-gray-400">فيديو تعريفي تشويقي يفتح مجاناً للزوار</span>
            </label>
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!canMutate || mutating}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white disabled:opacity-50 cursor-pointer"
          >
            {mutating ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
            حفظ إعدادات العرض التسويقي
          </button>
        </div>
      </form>
    </div>
  );
}
