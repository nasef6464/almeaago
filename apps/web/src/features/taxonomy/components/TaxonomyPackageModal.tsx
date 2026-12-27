import { X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { CommerceContentType } from '../../commerce/api/commerce-types';
import type { AdminTaxonomyPath, AdminTaxonomySubject } from '../api/taxonomy-admin-client';
import type { TaxonomyPackageForm } from '../taxonomyModalForms';

type TaxonomyPackageModalProps = {
  selectedPath: AdminTaxonomyPath | null;
  subjects: AdminTaxonomySubject[];
  pkgForm: TaxonomyPackageForm;
  setPkgForm: Dispatch<SetStateAction<TaxonomyPackageForm>>;
  pending: string;
  onClose: () => void;
  onSave: () => void | Promise<void>;
};

export function TaxonomyPackageModal({
  selectedPath,
  subjects,
  pkgForm,
  setPkgForm,
  pending,
  onClose,
  onSave,
}: TaxonomyPackageModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-fade-in" dir="rtl">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h3 className="text-lg font-black text-slate-900">إنشاء باقة جديدة لمسار {selectedPath?.name}</h3>
          <button type="button" onClick={() => onClose()} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">اسم الباقة</label>
            <input
              value={pkgForm.name}
              onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })}
              placeholder="مثال: باقة القدرات الشاملة"
              className="w-full rounded-xl border p-2.5 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">كود الباقة</label>
            <input
              value={pkgForm.code}
              onChange={(e) => setPkgForm({ ...pkgForm, code: e.target.value.toUpperCase() })}
              placeholder="مثال: QUDRAT-ALL"
              className="w-full rounded-xl border p-2.5 text-xs font-mono font-bold uppercase"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">السعر بالهللة (100 هللة = 1 ريال)</label>
            <input
              type="number"
              min={1}
              step={1}
              aria-label="السعر بالهللة"
              value={pkgForm.priceMinor}
              onChange={(e) => setPkgForm({ ...pkgForm, priceMinor: Number(e.target.value) || 0 })}
              className="w-full rounded-xl border p-2.5 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">نطاق الباقة</label>
            <select
              value={pkgForm.subjectId}
              onChange={(e) => setPkgForm({ ...pkgForm, subjectId: e.target.value })}
              className="w-full rounded-xl border p-2.5 text-xs font-bold bg-white"
            >
              <option value="">المسار الحالي كاملًا</option>
              {subjects.filter((subject) => subject.status === 'active').map((subject) => (
                <option key={subject.id} value={subject.id}>{subject.name}</option>
              ))}
            </select>
          </div>
          <fieldset className="space-y-2 rounded-xl border p-3">
            <legend className="px-1 text-xs font-black text-slate-700">ماذا تفتح الباقة داخل النطاق؟</legend>
            {([
              ['all', 'جميع المحتويات'], ['courses', 'الدورات'], ['foundation', 'التأسيس'],
              ['banks', 'التدريبات'], ['tests', 'الاختبارات'], ['mock_exams', 'المحاكيات'], ['library', 'المكتبة'],
            ] as [CommerceContentType, string][]).map(([kind, label]) => (
              <label key={kind} className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <input type="checkbox" checked={pkgForm.contentTypes.includes(kind)} onChange={(event) => {
                  setPkgForm((current) => ({ ...current, contentTypes: kind === 'all'
                    ? (event.target.checked ? ['all'] : [])
                    : event.target.checked
                      ? [...current.contentTypes.filter((value) => value !== 'all'), kind]
                      : current.contentTypes.filter((value) => value !== kind) }));
                }} />
                {label}
              </label>
            ))}
          </fieldset>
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
            disabled={pending.includes('package')}
            onClick={() => void onSave()}
            className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending.includes('package') ? 'جاري الإنشاء...' : 'إنشاء وتفعيل الباقة'}
          </button>
        </div>
      </div>
    </div>
  );
}
