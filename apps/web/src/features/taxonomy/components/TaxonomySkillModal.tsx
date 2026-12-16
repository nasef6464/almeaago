import { Award, X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { AdminTaxonomySkill, AdminTaxonomySubject } from '../api/taxonomy-admin-client';
import type { TaxonomySkillForm } from '../taxonomyModalForms';

type TaxonomySkillModalProps = {
  selectedSubject: AdminTaxonomySubject | null;
  subjectSkills: AdminTaxonomySkill[];
  editingSkill: AdminTaxonomySkill | null;
  skillForm: TaxonomySkillForm;
  setSkillForm: Dispatch<SetStateAction<TaxonomySkillForm>>;
  busy: boolean;
  onClose: () => void;
  onSave: () => void | Promise<void>;
};

export function TaxonomySkillModal({
  selectedSubject,
  subjectSkills,
  editingSkill,
  skillForm,
  setSkillForm,
  busy,
  onClose,
  onSave,
}: TaxonomySkillModalProps) {
  if (!selectedSubject) return null;
  const mainSkillsInSubject = subjectSkills.filter((s) => s.kind === 'main' && s.id !== editingSkill?.id);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-fade-in" dir="rtl">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Award size={20} />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">
                {editingSkill ? `تعديل المهارة: ${editingSkill.name}` : `إضافة مهارة جديدة (${selectedSubject.name})`}
              </h3>
              <p className="text-xs text-slate-400 font-bold">ربط المهارة بأسئلة وبنوك تقييم المادة</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onClose()}
            className="rounded-xl p-1 text-slate-400 hover:bg-slate-100"
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">نوع المهارة</label>
              <select
                disabled={Boolean(editingSkill)}
                value={skillForm.kind}
                onChange={(e) =>
                  setSkillForm({
                    ...skillForm,
                    kind: e.target.value as 'main' | 'sub',
                    parentSkillId: e.target.value === 'main' ? '' : skillForm.parentSkillId,
                  })
                }
                className="w-full rounded-xl border border-gray-200 bg-white p-2.5 text-xs font-bold"
              >
                <option value="main">مهارة رئيسية</option>
                <option value="sub">مهارة فرعية</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">كود المهارة (رمز فريد)</label>
              <input
                disabled={Boolean(editingSkill)}
                value={skillForm.code}
                onChange={(e) => setSkillForm({ ...skillForm, code: e.target.value.toUpperCase() })}
                placeholder="مثال: SKILL-01"
                className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-mono font-bold"
              />
            </div>
          </div>

          {skillForm.kind === 'sub' && (
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">المهارة الرئيسية التابعة لها</label>
              <select
                value={skillForm.parentSkillId}
                onChange={(e) => setSkillForm({ ...skillForm, parentSkillId: e.target.value })}
                className="w-full rounded-xl border border-gray-200 bg-white p-2.5 text-xs font-bold"
              >
                <option value="">اختر المهارة الرئيسية الأب</option>
                {mainSkillsInSubject.map((parent) => (
                  <option key={parent.id} value={parent.id}>
                    {parent.name} ({parent.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">اسم المهارة</label>
            <input
              value={skillForm.name}
              onChange={(e) => setSkillForm({ ...skillForm, name: e.target.value })}
              placeholder="مثال: استيعاب المقروء وحل المسائل اللفظية"
              className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">وصف المهارة وأهدافها</label>
            <textarea
              value={skillForm.description}
              onChange={(e) => setSkillForm({ ...skillForm, description: e.target.value })}
              placeholder="نبذة تشرح ما يقيسه هذا المحور وكيف يتدرب عليه الطالب..."
              className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold"
              rows={3}
            />
          </div>

          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">ترتيب الظهور</label>
            <input
              type="number"
              value={skillForm.sortOrder}
              onChange={(e) => setSkillForm({ ...skillForm, sortOrder: Number(e.target.value) || 0 })}
              className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold"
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
            disabled={busy || !skillForm.name.trim() || (!editingSkill && !skillForm.code.trim())}
            onClick={onSave}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {editingSkill ? 'حفظ التعديلات' : 'إضافة المهارة'}
          </button>
        </div>
      </div>
    </div>
  );
}
