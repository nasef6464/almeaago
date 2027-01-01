import { UnifiedFileInput } from '../../shared/components/UnifiedFileInput';
import { UPLOAD_POLICIES } from '../../shared/upload/unifiedUpload';
import { Image as ImageIcon, Upload } from 'lucide-react';
import type { HomepageSettings } from './homepage-types';
import { TextField } from './HomepageManagerControls';

interface HomepageBrandSectionProps {
  brand: HomepageSettings['brand'];
  onUpdateBrandField: (field: keyof NonNullable<HomepageSettings['brand']>, value: string) => void;
  onUploadBrandLogo: (file?: File | null) => void;
}

export function HomepageBrandSection({
  brand,
  onUpdateBrandField,
  onUploadBrandLogo,
}: HomepageBrandSectionProps) {
  return (
    <section id="brand-section" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5 scroll-mt-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
          <ImageIcon size={18} />
        </div>
        <div>
          <h2 className="font-bold text-gray-900">شعار المنصة</h2>
          <p className="text-sm text-gray-500">يتحكم في شعار الهيدر ونصه بدون تغيير مكانه أو تصميمه.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="md:col-span-2 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">صورة الشعار</label>
              <p className="text-xs leading-6 text-gray-500">
                الأفضل PNG/WebP شفاف أقل من 300KB. اتركها فارغة لو أردت استخدام شعار النص الحالي فقط.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-bold text-blue-700 border border-blue-100 hover:bg-blue-50">
              <Upload size={16} />
              رفع شعار
              <UnifiedFileInput
                policy={UPLOAD_POLICIES.brandLogo}
                className="hidden"
                onFile={({ file }) => onUploadBrandLogo(file)}
              />
            </label>
          </div>
          <TextField label="رابط الشعار أو الصورة المرفوعة" value={brand?.logoUrl || ''} onChange={(value) => onUpdateBrandField('logoUrl', value)} />
          <TextField label="وصف الشعار" value={brand?.logoAlt || ''} onChange={(value) => onUpdateBrandField('logoAlt', value)} />
          {brand?.logoUrl ? (
            <img loading="lazy" decoding="async" src={brand.logoUrl} alt="" className="h-16 max-w-[220px] rounded-2xl object-contain border border-white bg-white p-2 shadow-sm" />
          ) : null}
        </div>
        <TextField label="نص الشعار الأول" value={brand?.logoText || ''} onChange={(value) => onUpdateBrandField('logoText', value)} />
        <TextField label="نص الشعار المميز" value={brand?.logoAccentText || ''} onChange={(value) => onUpdateBrandField('logoAccentText', value)} />
      </div>
    </section>
  );
}
