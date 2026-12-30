import { CheckCircle2, Key, UserCheck, Users } from 'lucide-react';
import { useSchoolsAdmin } from '../SchoolsAdminContext';
import { SchoolSuccessPanel } from './SchoolSuccessPanel';

export function SchoolOverviewTab() {
  const { setActiveTab, setSelectedClassId, classes, studentActiveCount, teachers, contractData, directorsList, codeSummary, codeSummaryLoading, codeSummaryError, refreshCodeSummary, openAssignDirectorModal } = useSchoolsAdmin();

  return (
    <div className="space-y-6">
      <SchoolSuccessPanel />
      <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
        <h2 className="text-lg font-black text-gray-900">الملخص التنفيذي للمدرسة</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-indigo-900 font-black text-xs">
                <UserCheck size={16} />
                <span>مدير المدرسة المفوض</span>
              </div>
              <button
                type="button"
                onClick={openAssignDirectorModal}
                className="text-[10px] font-black text-indigo-600 hover:underline cursor-pointer"
                data-testid="overview-assign-director-link"
              >
                {directorsList.length > 0 ? 'تعديل' : 'تعيين'}
              </button>
            </div>
            {directorsList.length > 0 ? (
              <div className="mt-2 text-xs">
                <div className="font-black text-gray-900">{directorsList[0].user?.name || 'مدير المدرسة'}</div>
                <div className="text-[11px] font-mono text-gray-500 truncate">{directorsList[0].user?.email}</div>
                <span className="inline-block mt-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800">
                  صلاحيات نشطة
                </span>
              </div>
            ) : (
              <div className="mt-2 text-xs">
                <p className="font-bold text-gray-500">لم يتم تعيين مدير بعد.</p>
                <button
                  type="button"
                  onClick={openAssignDirectorModal}
                  className="mt-1.5 text-[11px] font-black text-indigo-700 hover:underline"
                >
                  + تعيين مدير المدرسة
                </button>
              </div>
            )}
          </div>
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4">
            <div className="flex items-center gap-2 text-emerald-800 font-black text-xs">
              <CheckCircle2 size={16} />
              <span>حالة التشغيل الأكاديمي</span>
            </div>
            <p className="mt-2 text-xs font-bold text-gray-600 leading-5">
              {contractData?.modules.includes('SMART_CLASSROOM') ? 'الفصول الذكية مفعّلة في العقد.' : 'راجع الوحدات المتاحة في تبويب العقد والإعدادات.'}
            </p>
          </div>
          <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-4">
            <div className="flex items-center gap-2 text-blue-800 font-black text-xs">
              <Users size={16} />
              <span>توزيع المنسوبين</span>
            </div>
            <p className="mt-2 text-xs font-bold text-gray-600 leading-5">
              {classes.length} فصول معتمدة، {studentActiveCount ?? "غير متاح"} طالب نشط، {teachers.length} معلمين مسندين.
            </p>
          </div>
          <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-4">
            <div className="flex items-center gap-2 text-amber-800 font-black text-xs">
              <Key size={16} />
              <span>تراخيص B2B والأكواد</span>
            </div>
            <p className="mt-2 text-xs font-bold text-gray-600 leading-5">
              {codeSummaryLoading?'جارٍ تحميل ملخص الأكواد…':codeSummaryError||!codeSummary?'ملخص الأكواد غير متاح.':codeSummary.totalCodes===0?'لم يتم إصدار أكواد تفعيل لهذه المدرسة بعد.':
                `إجمالي الأكواد: ${codeSummary.totalCodes} · النشطة: ${codeSummary.availableCodes} · الاستخدامات المسجلة: ${codeSummary.totalRegisteredUses}`}
            </p>
            {codeSummaryError&&<button type="button" onClick={refreshCodeSummary} className="text-[11px] font-bold underline">إعادة تحميل ملخص الأكواد</button>}
          </div>
        </div>
      </div>

      {/* Quick Class Overview */}
      <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-black text-gray-900">الفصول النشطة في المدرسة</h3>
          <button
            onClick={() => setActiveTab('classes')}
            className="text-xs font-black text-indigo-600 hover:text-indigo-800"
          >
            عرض التفاصيل وإدارة الفصول ←
          </button>
        </div>
        {classes.length === 0 ? (
          <p className="text-xs font-bold text-gray-400">لا توجد فصول مضافة بعد.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {classes.map((cls) => (
              <div key={cls.id} className="rounded-2xl border border-gray-100 bg-gray-50 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-black text-sm text-gray-800">{cls.name}</span>
                  <span className="text-[10px] font-bold text-gray-400">{cls.code}</span>
                </div>
                <div className="mt-2 text-xs font-bold text-gray-500">
                  <button type="button" className="text-indigo-700 underline" onClick={()=>{setSelectedClassId(cls.id);setActiveTab('classes');}}>عرض كشف الفصل</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
