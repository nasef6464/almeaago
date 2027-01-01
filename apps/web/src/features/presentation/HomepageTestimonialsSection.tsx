import { UnifiedFileInput } from '../../shared/components/UnifiedFileInput';
import { UPLOAD_POLICIES } from '../../shared/upload/unifiedUpload';
import { Plus, Trash2, Upload } from 'lucide-react';
import type { HomepageTestimonial } from './homepage-types';
import { TextAreaField, TextField } from './HomepageManagerControls';

interface HomepageTestimonialsSectionProps {
  testimonials: HomepageTestimonial[];
  onAddTestimonial: () => void;
  onUpdateTestimonial: (index: number, updates: Partial<HomepageTestimonial>) => void;
  onUploadTestimonialImage: (index: number, file?: File | null) => void;
  onDeleteTestimonial: (index: number) => void;
}

export function HomepageTestimonialsSection({
  testimonials,
  onAddTestimonial,
  onUpdateTestimonial,
  onUploadTestimonialImage,
  onDeleteTestimonial,
}: HomepageTestimonialsSectionProps) {
  return (
    <section id="testimonials-section" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5 scroll-mt-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-bold text-gray-900">آراء الطلاب</h2>
          <p className="text-sm text-gray-500">ثلاث بطاقات بسيطة تكفي وتناسب الصفحة الرئيسية.</p>
        </div>
        <button
          onClick={onAddTestimonial}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 text-sm font-bold text-gray-700 hover:bg-gray-50"
        >
          <Plus size={16} />
          إضافة رأي
        </button>
      </div>

      <div className="space-y-4">
        {testimonials.map((testimonial, index) => (
          <div key={testimonial.id} className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <TextField label="اسم الطالب" value={testimonial.name} onChange={(value) => onUpdateTestimonial(index, { name: value })} />
              <TextField label="النتيجة/الشارة" value={testimonial.degree || ''} onChange={(value) => onUpdateTestimonial(index, { degree: value })} />
              <div className="space-y-2">
                <TextField label="الصورة" value={testimonial.image || ''} onChange={(value) => onUpdateTestimonial(index, { image: value })} />
                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-bold text-blue-700 border border-blue-100 hover:bg-blue-50">
                    <Upload size={14} />
                    رفع صورة
                    <UnifiedFileInput
                      policy={UPLOAD_POLICIES.testimonialImage}
                      className="hidden"
                      onFile={({ file }) => onUploadTestimonialImage(index, file)}
                    />
                  </label>
                  {testimonial.image ? (
                    <img loading="lazy" decoding="async" src={testimonial.image} alt="" className="h-9 w-9 rounded-full border border-white object-cover shadow-sm" />
                  ) : null}
                </div>
                <p className="text-[11px] text-gray-400">الأفضل صورة مربعة أقل من 500KB.</p>
              </div>
            </div>
            <TextAreaField label="النص" value={testimonial.text} onChange={(value) => onUpdateTestimonial(index, { text: value })} rows={3} />
            <div className="flex justify-end">
              <button
                onClick={() => onDeleteTestimonial(index)}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-bold text-rose-600 hover:bg-rose-50"
              >
                <Trash2 size={15} />
                حذف
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
