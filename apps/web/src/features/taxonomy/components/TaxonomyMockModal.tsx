import { X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { AdminTaxonomyPath } from '../api/taxonomy-admin-client';
import type { TaxonomyMockForm } from '../taxonomyModalForms';

type TaxonomyMockModalProps = {
  selectedPath: AdminTaxonomyPath | null;
  mockForm: TaxonomyMockForm;
  setMockForm: Dispatch<SetStateAction<TaxonomyMockForm>>;
  busy: boolean;
  onClose: () => void;
  onSave: () => void | Promise<void>;
};

export function TaxonomyMockModal({
  selectedPath,
  mockForm,
  setMockForm,
  busy,
  onClose,
  onSave,
}: TaxonomyMockModalProps) {
  if (!selectedPath) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-fade-in" dir="rtl">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h3 className="text-lg font-black text-slate-900">إنشاء اختبار محاكي لمسار {selectedPath.name}</h3>
          <button type="button" onClick={() => onClose()} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">عنوان الاختبار المحاكي</label>
            <input
              value={mockForm.title}
              onChange={(e) => setMockForm({ ...mockForm, title: e.target.value })}
              placeholder="مثال: الاختبار المحاكي الشامل الأول"
              className="w-full rounded-xl border p-2.5 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">كود الاختبار</label>
            <input
              value={mockForm.code}
              onChange={(e) => setMockForm({ ...mockForm, code: e.target.value.toUpperCase() })}
              placeholder="مثال: QUDRAT-MOCK-01"
              className="w-full rounded-xl border p-2.5 text-xs font-mono font-bold uppercase"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">المدة بالدقائق</label>
              <input
                type="number"
                min={10}
                value={mockForm.durationMinutes}
                onChange={(e) => setMockForm({ ...mockForm, durationMinutes: Number(e.target.value) || 60 })}
                className="w-full rounded-xl border p-2.5 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">درجة الاجتياز (%)</label>
              <input
                type="number"
                min={1}
                max={100}
                value={mockForm.passingScore}
                onChange={(e) => setMockForm({ ...mockForm, passingScore: Number(e.target.value) || 60 })}
                className="w-full rounded-xl border p-2.5 text-xs font-bold"
              />
            </div>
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
            disabled={busy || !mockForm.title.trim()}
            onClick={() => void onSave()}
            className="rounded-xl bg-purple-700 px-5 py-2 text-xs font-black text-white hover:bg-purple-800 disabled:opacity-50"
          >
            إنشاء الاختبار المحاكي
          </button>
        </div>
      </div>
    </div>
  );
}
