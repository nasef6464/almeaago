import { X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { AdminTaxonomyLevel, AdminTaxonomySubject } from '../api/taxonomy-admin-client';
import type { TaxonomySubjectForm } from '../taxonomyModalForms';
import { EducationalIconPicker } from './EducationalIconPicker';
import { resolveColor } from './pathDisplayPresentation';

type TaxonomySubjectModalProps = {
  levels: AdminTaxonomyLevel[];
  editingSubject: AdminTaxonomySubject | null;
  subjectForm: TaxonomySubjectForm;
  setSubjectForm: Dispatch<SetStateAction<TaxonomySubjectForm>>;
  pending: string;
  error: string;
  onClose: () => void;
  onSave: () => void | Promise<void>;
};

export function TaxonomySubjectModal({
  levels,
  editingSubject,
  subjectForm,
  setSubjectForm,
  pending,
  error,
  onClose,
  onSave,
}: TaxonomySubjectModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-fade-in" dir="rtl">
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h3 className="text-lg font-black text-slate-900">
            {editingSubject ? `تعديل مادة ${editingSubject.name}` : 'إضافة مادة دراسية جديدة'}
          </h3>
          <button type="button" onClick={() => onClose()} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>

        {error ? <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 font-bold text-rose-700">{error}</div> : null}

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">اسم المادة</label>
              <input
                value={subjectForm.name}
                onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
                placeholder="مثال: القدرات الكمي"
                className="w-full rounded-xl border p-2.5 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">كود المادة</label>
              <input
                value={subjectForm.code}
                disabled={Boolean(editingSubject)}
                onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value.toUpperCase() })}
                placeholder="مثال: QUANT"
                className="w-full rounded-xl border p-2.5 text-xs font-mono font-bold uppercase disabled:bg-gray-100"
              />
            </div>
          </div>

          {levels.length > 0 && (
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">المرحلة الدراسية التابعة</label>
              <select
                value={subjectForm.levelId}
                onChange={(e) => setSubjectForm({ ...subjectForm, levelId: e.target.value })}
                className="w-full rounded-xl border p-2.5 text-xs font-bold bg-white"
              >
                <option value="">بدون مرحلة محددة (مادة عامة في المسار)</option>
                {levels.map((lvl) => (
                  <option key={lvl.id} value={lvl.id}>
                    {lvl.name} ({lvl.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">لون المادة</label>
            <div className="flex flex-wrap gap-2">
              {['indigo', 'purple', 'emerald', 'amber', 'rose', 'blue', 'gray'].map((colorName) => {
                const c = resolveColor(colorName);
                const isSelected = subjectForm.color === colorName;
                return (
                  <button
                    key={colorName}
                    type="button"
                    onClick={() => setSubjectForm({ ...subjectForm, color: colorName })}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                      isSelected ? 'ring-2 ring-indigo-500 shadow-xs' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c.soft, borderColor: c.border, color: c.text }}
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.text }} />
                    <span>{colorName}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <EducationalIconPicker
            selectedIcon={subjectForm.icon}
            selectedIconUrl={subjectForm.iconUrl}
            color={subjectForm.color}
            onSelectIcon={(icon) => setSubjectForm({ ...subjectForm, icon })}
            onClearIconUrl={() => setSubjectForm({ ...subjectForm, iconUrl: '' })}
            label="أيقونة المادة"
          />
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
            disabled={pending.includes('subject')}
            onClick={() => void onSave()}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {pending.includes('subject') ? 'جاري الحفظ...' : 'حفظ المادة'}
          </button>
        </div>
      </div>
    </div>
  );
}
