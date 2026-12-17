import { Check, Printer } from 'lucide-react';

export function SchoolReportsTab() {

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-black text-gray-900">تقارير التسليم والجاهزية التشغيلية (Handover)</h2>
            <p className="text-xs font-bold text-gray-500">
              تقرير الجاهزية الشامل للتسليم إلى إدارة المدرسة والمشرفين.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-black text-white hover:bg-slate-800"
          >
            <Printer size={15} />
            <span>طباعة وثيقة التسليم</span>
          </button>
        </div>

        <div className="rounded-2xl border border-gray-100 bg-gray-50 p-5 space-y-3">
          <div className="text-xs font-black text-gray-700">عناصر وثيقة التسليم المعتمدة:</div>
          <div className="grid gap-2 sm:grid-cols-2 text-xs font-bold text-gray-600">
            <div className="flex items-center gap-2">
              <Check size={14} className="text-emerald-600" />
              <span>بيانات المدرسة وحسابات القيادة المدرسية</span>
            </div>
            <div className="flex items-center gap-2">
              <Check size={14} className="text-emerald-600" />
              <span>الفصول الدراسية وقوائم الطلاب المسجلين</span>
            </div>
            <div className="flex items-center gap-2">
              <Check size={14} className="text-emerald-600" />
              <span>أكواد التفعيل ورابط الوصول السريع</span>
            </div>
            <div className="flex items-center gap-2">
              <Check size={14} className="text-emerald-600" />
              <span>صلاحيات المشرفين والمعلمين الأكاديمية</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
