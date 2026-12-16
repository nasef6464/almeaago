import { X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { AdminTaxonomyLevel } from '../api/taxonomy-admin-client';
import type { TaxonomyLevelForm } from '../taxonomyModalForms';

type TaxonomyLevelModalProps = {
  editingLevel: AdminTaxonomyLevel | null;
  levelForm: TaxonomyLevelForm;
  setLevelForm: Dispatch<SetStateAction<TaxonomyLevelForm>>;
  pending: string;
  error: string;
  onClose: () => void;
  onSave: () => void | Promise<void>;
};

export function TaxonomyLevelModal({
  editingLevel,
  levelForm,
  setLevelForm,
  pending,
  error,
  onClose,
  onSave,
}: TaxonomyLevelModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-fade-in" dir="rtl">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h3 className="text-lg font-black text-slate-900">
            {editingLevel ? `تعديل مرحلة ${editingLevel.name}` : 'إضافة مرحلة دراسية جديدة'}
          </h3>
          <button type="button" onClick={() => onClose()} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>

        {error ? <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 font-bold text-rose-700">{error}</div> : null}

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">اسم المرحلة</label>
            <input
              value={levelForm.name}
              onChange={(e) => setLevelForm({ ...levelForm, name: e.target.value })}
              placeholder="مثال: المرحلة الابتدائية - الصف الثالث"
              className="w-full rounded-xl border p-2.5 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">كود المرحلة</label>
            <input
              value={levelForm.code}
              disabled={Boolean(editingLevel)}
              onChange={(e) => setLevelForm({ ...levelForm, code: e.target.value.toUpperCase() })}
              placeholder="مثال: ELEM_3"
              className="w-full rounded-xl border p-2.5 text-xs font-mono font-bold uppercase disabled:bg-gray-100"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">أيقونة المرحلة</label>
            <input
              value={levelForm.icon}
              onChange={(e) => setLevelForm({ ...levelForm, icon: e.target.value })}
              placeholder="🎒 أو 🏫 أو 🎓"
              className="w-full rounded-xl border p-2.5 text-xs font-bold"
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
            disabled={pending.includes('level')}
            onClick={() => void onSave()}
            className="rounded-xl bg-sky-700 px-5 py-2 text-xs font-black text-white hover:bg-sky-800 disabled:opacity-50"
          >
            {pending.includes('level') ? 'جاري الحفظ...' : 'حفظ المرحلة'}
          </button>
        </div>
      </div>
    </div>
  );
}
