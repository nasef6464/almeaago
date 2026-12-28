import { Archive, Save } from 'lucide-react';
import { taxonomyAdminClient } from '../../../api/taxonomy-admin-client';
import { resolveColor } from '../../../components/pathDisplayPresentation';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';

export function SubjectSettingsTab() {
  const {
    setData,
    setBusy,
    setError,
    setNotice,
    setReload,
    setDeleteConfirm,
    selectedSubject,
    getCsrfToken,
    selectedPath,
  } = useTaxonomyAdmin();
  if (!selectedSubject || !selectedPath) return null;

  return (
    <div className="rounded-3xl border bg-white p-6 sm:p-8 shadow-xs space-y-6">
      <div className="border-b pb-4">
        <h3 className="text-lg font-black text-slate-900">التحكم بصفحة الطالب والعرض ({selectedSubject.name})</h3>
        <p className="text-xs text-slate-500 font-bold mt-1">
          تخصيص أيقونة المادة، لونها، رمزها، وحالتها داخل المسار.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-black text-slate-700 mb-1">اسم المادة</label>
          <input
            value={selectedSubject.name}
            onChange={(e) => {
              const next = { ...selectedSubject, name: e.target.value };
              setData((prev) => ({
                ...prev,
                subjects: prev.subjects.map((s) => (s.id === selectedSubject.id ? next : s)),
              }));
            }}
            className="w-full rounded-xl border p-2.5 text-xs font-bold"
          />
        </div>
        <div>
          <label className="block text-xs font-black text-slate-700 mb-1">كود المادة</label>
          <input
            value={selectedSubject.code}
            disabled
            className="w-full rounded-xl border p-2.5 text-xs font-mono font-bold uppercase bg-gray-50 text-gray-500"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-black text-slate-700 mb-1">لون المادة</label>
        <div className="flex flex-wrap gap-2">
          {['indigo', 'purple', 'emerald', 'teal', 'amber', 'orange', 'rose', 'blue'].map((colorName) => {
            const c = resolveColor(colorName);
            const isSelected = (selectedSubject.color || 'indigo') === colorName;
            return (
              <button
                key={colorName}
                type="button"
                onClick={() => {
                  const next = { ...selectedSubject, color: colorName };
                  setData((prev) => ({
                    ...prev,
                    subjects: prev.subjects.map((s) => (s.id === selectedSubject.id ? next : s)),
                  }));
                }}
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

      {/* إعدادات صفحة التعلم والتحكم بصفحة الطالب */}
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-6 space-y-4">
        <div>
          <h4 className="text-sm font-black text-slate-900">التحكم بما يظهر للطالب في صفحة التعلم ({selectedSubject.name})</h4>
          <p className="mt-1 text-xs font-bold text-slate-500">
            من هنا يمكنك التحكم بما يظهر للطالب في صفحة التعلم وحالات القفل لغير المشتركين.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            { key: 'showCourses', label: 'تبويب "الدورات والباقات"', desc: 'إظهار أو إخفاء تبويب الدورات بالكامل في صفحة المادة.', default: true },
            { key: 'showSkills', label: 'تبويب "التأسيس والمهارات"', desc: 'إظهار أو إخفاء تبويب التأسيس والموضوعات بالكامل.', default: true },
            { key: 'lockSkillsForNonSubscribers', label: 'قفل التأسيس لغير المشتركين', desc: 'سيظهر المحتوى وعليه علامة 🔒 للطلاب غير المشتركين.', default: false },
            { key: 'showBanks', label: 'تبويب "التدريب وبنك الأسئلة"', desc: 'إظهار أو إخفاء تبويب التدريب بالكامل.', default: true },
            { key: 'lockBanksForNonSubscribers', label: 'قفل التدريب الموروث لغير المشتركين', desc: 'التدريب الذي يرث إعداد الوصول يحتاج باقة؛ التدريب المحدد مجانيًا والتدريب الذاتي يبقيان مجانيين.', default: false },
            { key: 'showTests', label: 'تبويب "الاختبارات والتقييم"', desc: 'إظهار أو إخفاء تبويب الاختبارات بالكامل.', default: true },
            { key: 'showSubjectMocks', label: 'تبويب "محاكيات المادة"', desc: 'إظهار أو إخفاء المحاكيات المتخصصة داخل المادة بشكل مستقل عن الاختبارات العادية ومحاكيات المسار.', default: false },
            { key: 'lockTestsForNonSubscribers', label: 'قفل الاختبارات الموروثة لغير المشتركين', desc: 'الاختبار الذي يرث إعداد الوصول يحتاج باقة؛ الاختبار المحدد مجانيًا يبقى مجانيًا.', default: false },
            { key: 'showLibrary', label: 'تبويب "المكتبة والمراجع"', desc: 'إظهار أو إخفاء تبويب المكتبة بالكامل.', default: true },
            { key: 'lockLibraryForNonSubscribers', label: 'قفل المكتبة لغير المشتركين', desc: 'سيظهر الملف وعليه علامة 🔒 للطلاب غير المشتركين.', default: false },
          ].map((item) => {
            const currentSettings = selectedSubject.settings || {};
            const val = currentSettings[item.key] ?? item.default;
            return (
              <label
                key={item.key}
                onChange={() => {
                  const updated = {
                    ...selectedSubject,
                    settings: {
                      ...currentSettings,
                      [item.key]: !val,
                    },
                  };
                  setData((prev) => ({
                    ...prev,
                    subjects: prev.subjects.map((s) => (s.id === selectedSubject.id ? updated : s)),
                  }));
                }}
                className="flex items-center justify-between rounded-xl border border-gray-200 bg-white p-3.5 hover:border-indigo-300 hover:bg-indigo-50/20 transition cursor-pointer"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-black text-slate-800">{item.label}</div>
                  <div className="text-[11px] font-bold text-slate-500 leading-relaxed">{item.desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(val)}
                  aria-label={item.label}
                  onChange={() => {}}
                  className="h-4 w-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0 mr-3"
                />
              </label>
            );
          })}
        </div>
      </div>

      <div className="pt-4 border-t flex justify-between items-center">
        <button
          type="button"
          onClick={() => setDeleteConfirm({ open: true, type: 'subject', id: selectedSubject.id, name: selectedSubject.name })}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-black text-rose-700 hover:bg-rose-100 transition cursor-pointer"
        >
          <Archive size={14} />
          <span>أرشفة المادة</span>
        </button>
        <button
          type="button"
          onClick={async () => {
            try {
              setBusy(true);
              const csrf = await getCsrfToken();
              await taxonomyAdminClient.updateSubject(selectedSubject.id, {
                name: selectedSubject.name,
                color: selectedSubject.color,
                icon: selectedSubject.icon,
                settings: selectedSubject.settings || {},
              }, csrf);
              setNotice('تم حفظ إعدادات المادة بنجاح');
              setReload((r) => r + 1);
            } catch (err) {
              setError(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات');
            } finally {
              setBusy(false);
            }
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-xs font-black text-white hover:bg-indigo-700 transition"
        >
          <Save size={15} />
          <span>حفظ التعديلات</span>
        </button>
      </div>
    </div>
  );
}
