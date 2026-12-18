import { ClipboardList, Plus, LayoutGrid, ListFilter } from 'lucide-react';
import { useSupervisorTestsModel } from './SupervisorTestsContext';

export function SupervisorTestsHeader() {
  const { setFeedback, setCreateModalOpen, setComposeError, viewMode, setViewMode, roleMode } = useSupervisorTestsModel();

  return (
    <>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-black text-gray-900">
            <ClipboardList className="text-indigo-600" /> {roleMode === 'teacher' ? 'اختباراتي وتكليفاتي الصفية' : roleMode === 'director' ? 'إدارة الاختبارات المدرسية المركزية' : 'بطاقات وإدارة الاختبارات الميدانية'}
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {roleMode === 'teacher'
              ? 'إدارة وتكليف ومتابعة الاختبارات والتدريبات الموجهة لفصولك المسندة · سهولة وبساطة العرض بدون تكدس.'
              : roleMode === 'director'
              ? 'منظومة إدارة الاختبارات المدرسية المركزية والتشخيصية ومحاكيات الوزارة لكافة الفصول والمسارات التعليمية · سهولة وبساطة العرض بدون تكدس.'
              : 'منظومة الفلترة المتقدمة للأداء حسب المسارات والمواد والمراحل والفصول · سهولة وبساطة العرض بدون تكدس.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Toggle */}
          <div className="flex items-center rounded-2xl border border-gray-200 bg-white p-1 shadow-2xs">
            <button
              onClick={() => setViewMode('cards')}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition-all cursor-pointer ${
                viewMode === 'cards' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-gray-600 hover:bg-gray-100'
              }`}
              title="عرض البطاقات الذكية"
            >
              <LayoutGrid size={15} />
              <span className="hidden sm:inline">بطاقات</span>
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition-all cursor-pointer ${
                viewMode === 'table' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-gray-600 hover:bg-gray-100'
              }`}
              title="عرض الجدول المدمج لتفادي التكدس"
            >
              <ListFilter size={15} />
              <span className="hidden sm:inline">جدول منظم</span>
            </button>
          </div>



          <button
            type="button"
            onClick={() => {
              setFeedback('');
              setComposeError('');
              setCreateModalOpen(true);
            }}
            className="flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-2.5 text-xs sm:text-sm font-black text-white hover:bg-indigo-700 shadow-md transition-all hover:scale-102 cursor-pointer"
          >
            <Plus size={18} /> إنشاء اختبار جديد
          </button>
        </div>
      </div>
    </>
  );
}
