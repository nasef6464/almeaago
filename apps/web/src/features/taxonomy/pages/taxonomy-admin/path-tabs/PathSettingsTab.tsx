import { pathCardVisible } from '../../../../../shared/pathCardVisibility';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';

export function PathSettingsTab() {
  const {
    selectedPath,
    togglePathSetting,
  } = useTaxonomyAdmin();
  if (!selectedPath) return null;

  return (
    <div className="space-y-4">
      <div className="rounded-3xl border bg-white p-6 shadow-xs space-y-6">
        <div>
          <h3 className="text-lg font-black text-slate-900">إعدادات الظهور في المنصة وتجربة الطالب</h3>
          <p className="text-xs text-slate-500 font-bold mt-1">
            التحكم المباشر في كيفية عرض المسار للطلاب في القائمة العلوية وشبكة البطاقات.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Toggle: Navbar */}
          <div className="flex items-center justify-between rounded-2xl border border-gray-100 bg-slate-50/50 p-4">
            <div>
              <strong className="text-sm font-black text-slate-900 block">إظهار في القائمة العلوية</strong>
              <span className="text-xs text-slate-500">يظهر المسار في شريط التنقل العلوي للزوار والطلاب</span>
            </div>
            <button
              type="button"
              onClick={() => void togglePathSetting('showInNavbar', selectedPath.showInNavbar)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                selectedPath.showInNavbar !== false ? 'bg-indigo-600' : 'bg-gray-200'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                  selectedPath.showInNavbar !== false ? '-translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Toggle: Subject Cards */}
          <div className="flex items-center justify-between rounded-2xl border border-gray-100 bg-slate-50/50 p-4">
            <div>
              <strong className="text-sm font-black text-slate-900 block">إظهار بطاقات المواد</strong>
              <span className="text-xs text-slate-500">عرض شبكة بطاقات المواد الملونة داخل صفحة المسار</span>
            </div>
            <button
              type="button"
              onClick={() => void togglePathSetting('showSubjectCards', pathCardVisible(selectedPath, 'showSubjectCards'))}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                pathCardVisible(selectedPath, 'showSubjectCards') ? 'bg-indigo-600' : 'bg-gray-200'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                  pathCardVisible(selectedPath, 'showSubjectCards') ? '-translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Toggle: Mock Exam Card */}
          <div className="flex items-center justify-between rounded-2xl border border-gray-100 bg-slate-50/50 p-4">
            <div>
              <strong className="text-sm font-black text-slate-900 block">إظهار بطاقة الاختبارات المحاكية</strong>
              <span className="text-xs text-slate-500">عرض بطاقة دخول المحاكيات البنفسجية في صفحة المسار</span>
            </div>
            <button
              type="button"
              onClick={() => void togglePathSetting('showMockExamCard', pathCardVisible(selectedPath, 'showMockExamCard'))}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                pathCardVisible(selectedPath, 'showMockExamCard') ? 'bg-indigo-600' : 'bg-gray-200'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                  pathCardVisible(selectedPath, 'showMockExamCard') ? '-translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Toggle: Package Card */}
          <div className="flex items-center justify-between rounded-2xl border border-gray-100 bg-slate-50/50 p-4">
            <div>
              <strong className="text-sm font-black text-slate-900 block">إظهار بطاقة العروض والباقات</strong>
              <span className="text-xs text-slate-500">عرض بطاقة العروض الخضراء المخصصة لفتح محتوى المسار</span>
            </div>
            <button
              type="button"
              onClick={() => void togglePathSetting('showPackageCard', pathCardVisible(selectedPath, 'showPackageCard'))}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                pathCardVisible(selectedPath, 'showPackageCard') ? 'bg-indigo-600' : 'bg-gray-200'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                  pathCardVisible(selectedPath, 'showPackageCard') ? '-translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
