import { AlertTriangle, ClipboardList, Target, Users } from 'lucide-react';
import { useSupervisorTestsModel } from './SupervisorTestsContext';

export function SupervisorTestsSummary() {
  const { stats } = useSupervisorTestsModel();

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
        <div className="rounded-2xl border border-indigo-100 bg-white p-4 shadow-xs hover:shadow-sm transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500">إجمالي الاختبارات</span>
            <div className="rounded-xl bg-indigo-50 p-2 text-indigo-600"><ClipboardList size={18} /></div>
          </div>
          <p className="mt-2 text-2xl font-black text-gray-900">{stats.total}</p>
          <span className="text-[11px] font-bold text-indigo-600">اختبارات ومحاكيات وتدريبات</span>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-4 shadow-xs hover:shadow-sm transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500">نسبة المشاركة المدرسية</span>
            <div className="rounded-xl bg-blue-50 p-2 text-blue-600"><Users size={18} /></div>
          </div>
          <p className="mt-2 text-2xl font-black text-gray-900">غير متاح</p>
          <span className="text-[11px] font-bold text-blue-600">متوسط تفاعل الطلاب</span>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-xs hover:shadow-sm transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500">متوسط نتائج الاختبارات</span>
            <div className="rounded-xl bg-emerald-50 p-2 text-emerald-600"><Target size={18} /></div>
          </div>
          <p className="mt-2 text-2xl font-black text-gray-900">غير متاح</p>
          <span className="text-[11px] font-bold text-emerald-600">مستوى التحصيل العام</span>
        </div>

        <div className="rounded-2xl border border-rose-100 bg-white p-4 shadow-xs hover:shadow-sm transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500">اختبارات تحتاج تدخلاً</span>
            <div className="rounded-xl bg-rose-50 p-2 text-rose-600"><AlertTriangle size={18} /></div>
          </div>
          <p className="mt-2 text-2xl font-black text-gray-900">غير متاح</p>
          <span className="text-[11px] font-bold text-rose-600">متوسطها أقل من 65%</span>
        </div>
      </div>
    </>
  );
}
