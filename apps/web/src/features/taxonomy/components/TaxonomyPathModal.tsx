import { X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { AdminTaxonomyPath } from '../api/taxonomy-admin-client';
import type { TaxonomyPathForm } from '../taxonomyModalForms';
import { EducationalIconPicker } from './EducationalIconPicker';
import { resolveColor } from './pathDisplayPresentation';

type TaxonomyPathModalProps = {
  paths: AdminTaxonomyPath[];
  editingPath: AdminTaxonomyPath | null;
  pathForm: TaxonomyPathForm;
  setPathForm: Dispatch<SetStateAction<TaxonomyPathForm>>;
  pending: string;
  error: string;
  onClose: () => void;
  onSave: () => void | Promise<void>;
};

export function TaxonomyPathModal({
  paths,
  editingPath,
  pathForm,
  setPathForm,
  pending,
  error,
  onClose,
  onSave,
}: TaxonomyPathModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-fade-in" dir="rtl">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h3 className="text-lg font-black text-slate-900">
            {editingPath ? `تعديل مسار ${editingPath.name}` : 'إضافة مسار تعليمي جديد'}
          </h3>
          <button type="button" onClick={() => onClose()} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>

        {error ? <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 font-bold text-rose-700">{error}</div> : null}

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">اسم المسار</label>
              <input
                aria-label="اسم المسار الجديد"
                value={pathForm.name}
                onChange={(e) => setPathForm({ ...pathForm, name: e.target.value })}
                placeholder="مثال: القدرات العامة"
                className="w-full rounded-xl border p-2.5 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">كود المسار الثابت</label>
              <input
                aria-label="كود المسار الجديد"
                value={pathForm.code}
                disabled={Boolean(editingPath)}
                onChange={(e) => setPathForm({ ...pathForm, code: e.target.value.toUpperCase() })}
                placeholder="مثال: QUDRAT"
                className="w-full rounded-xl border p-2.5 text-xs font-mono font-bold uppercase disabled:bg-gray-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">المسار الرئيسي</label>
            <select
              value={pathForm.parentPathId}
              onChange={(e) => setPathForm({ ...pathForm, parentPathId: e.target.value })}
              className="w-full rounded-xl border p-2.5 text-xs font-bold"
            >
              <option value="">مسار رئيسي</option>
              {paths.filter((path) => !path.parentPathId && path.id !== editingPath?.id).map((path) => (
                <option key={path.id} value={path.id}>{path.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-black text-slate-700 mb-1.5">لون المسار الرئيسي (يظهر في البطاقات والشريط الخارجي)</label>
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'purple', label: 'بنفسجي (القدرات)' },
                { id: 'emerald', label: 'زمردي (نافس)' },
                { id: 'blue', label: 'كوبالتي (التحصيلي)' },
                { id: 'indigo', label: 'نيلي' },
                { id: 'teal', label: 'تركواز' },
                { id: 'amber', label: 'ذهبي' },
                { id: 'rose', label: 'وردي' },
                { id: 'cyan', label: 'سماوي' },
                { id: 'gray', label: 'رمادي' },
              ].map((colorItem) => {
                const c = resolveColor(colorItem.id);
                const isSelected = pathForm.color === colorItem.id;
                return (
                  <button
                    key={colorItem.id}
                    type="button"
                    onClick={() => setPathForm({ ...pathForm, color: colorItem.id })}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                      isSelected ? 'ring-2 ring-indigo-500 shadow-sm scale-105' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c.soft, borderColor: c.border, color: c.text }}
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.text }} />
                    <span>{colorItem.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Places where path is displayed */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
            <span className="block text-xs font-black text-slate-800">أماكن ظهور المسار في المنصة:</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-center gap-2.5 cursor-pointer text-xs font-bold text-slate-700 bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs hover:border-indigo-400 transition">
                <input
                  type="checkbox"
                  checked={pathForm.showInHome}
                  onChange={(e) => setPathForm({ ...pathForm, showInHome: e.target.checked })}
                  className="h-4 w-4 rounded text-indigo-600 focus:ring-indigo-500"
                />
                <span>إظهار في الصفحة الرئيسية</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer text-xs font-bold text-slate-700 bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs hover:border-indigo-400 transition">
                <input
                  type="checkbox"
                  checked={pathForm.showInNavbar}
                  onChange={(e) => setPathForm({ ...pathForm, showInNavbar: e.target.checked })}
                  className="h-4 w-4 rounded text-indigo-600 focus:ring-indigo-500"
                />
                <span>إظهار في الشريط العلوي (القائمة)</span>
              </label>
            </div>
          </div>

          {/* Icon Picker Component */}
          <EducationalIconPicker
            selectedIcon={pathForm.icon}
            selectedIconUrl={pathForm.iconUrl}
            color={pathForm.color}
            onSelectIcon={(icon) => setPathForm({ ...pathForm, icon })}
            onClearIconUrl={() => setPathForm({ ...pathForm, iconUrl: '' })}
            label="أيقونة المسار"
          />

          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">وصف المسار</label>
            <textarea
              value={pathForm.description}
              onChange={(e) => setPathForm({ ...pathForm, description: e.target.value })}
              placeholder="وصف مختصر لمحتوى وأهداف المسار..."
              className="w-full rounded-xl border p-2.5 text-xs font-medium min-h-20"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t pt-4">
          <button
            type="button"
            onClick={() => onClose()}
            className="rounded-xl border px-4 py-2 text-xs font-black text-slate-600 hover:bg-slate-50"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={pending.includes('path')}
            onClick={() => void onSave()}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {pending.includes('path') ? 'جاري الحفظ...' : editingPath ? 'حفظ المسار' : 'إنشاء المسار'}
          </button>
        </div>
      </div>
    </div>
  );
}
