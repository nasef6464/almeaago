import { X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { AdminTaxonomyPath, AdminTaxonomySubject } from '../api/taxonomy-admin-client';
import type { TaxonomyLibraryForm } from '../taxonomyModalForms';

type TaxonomyLibraryModalProps = {
  selectedPath: AdminTaxonomyPath | null;
  selectedSubject: AdminTaxonomySubject | null;
  libraryForm: TaxonomyLibraryForm;
  setLibraryForm: Dispatch<SetStateAction<TaxonomyLibraryForm>>;
  busy: boolean;
  onClose: () => void;
  onSave: () => void | Promise<void>;
};

export function TaxonomyLibraryModal({
  selectedPath,
  selectedSubject,
  libraryForm,
  setLibraryForm,
  busy,
  onClose,
  onSave,
}: TaxonomyLibraryModalProps) {
  if (!selectedPath || !selectedSubject) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-fade-in" dir="rtl">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h3 className="text-lg font-black text-slate-900">إضافة ملف للمكتبة ({selectedSubject.name})</h3>
          <button type="button" onClick={() => onClose()} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">عنوان الملف أو المرجع</label>
            <input
              value={libraryForm.title}
              onChange={(e) => setLibraryForm({ ...libraryForm, title: e.target.value })}
              placeholder="مثال: مذكرة التأسيس الشاملة PDF"
              className="w-full rounded-xl border p-2.5 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">رابط الملف (URL)</label>
            <input
              value={libraryForm.url}
              onChange={(e) => setLibraryForm({ ...libraryForm, url: e.target.value })}
              placeholder="https://... / ملف PDF"
              className="w-full rounded-xl border p-2.5 text-xs font-bold font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">وصف الملف</label>
            <textarea
              value={libraryForm.description}
              onChange={(e) => setLibraryForm({ ...libraryForm, description: e.target.value })}
              placeholder="نبذة عن الملف ومحتواه وملاحظات المذاكرة..."
              className="w-full rounded-xl border p-2.5 text-xs font-bold"
              rows={3}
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
            disabled={busy || !libraryForm.title.trim() || !libraryForm.url.trim()}
            onClick={() => void onSave()}
            className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-black text-white hover:bg-black disabled:opacity-50"
          >
            إضافة الملف للمكتبة
          </button>
        </div>
      </div>
    </div>
  );
}
