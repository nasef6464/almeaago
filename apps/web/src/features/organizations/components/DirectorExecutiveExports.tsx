import { Download, FileText } from 'lucide-react';
import type { DirectorOverview } from '../api/organizations-client';

export function DirectorExecutiveExports({schoolId,schoolName,overview,canExportStudents,loadingStudents,onExportStudents}: {
  schoolId:string;schoolName:string;overview:DirectorOverview|null;canExportStudents:boolean;loadingStudents:boolean;onExportStudents:()=>void;
}) {
  const metrics=overview?.school.schoolId===schoolId ? overview.metrics : undefined;
  return <section aria-label="التقارير والتصدير التنفيذي" className="mt-6 space-y-5">
    <style>{`@media print { body *{visibility:hidden!important} #director-executive-report,#director-executive-report *{visibility:visible!important} #director-executive-report{position:absolute!important;inset:0!important;padding:18px!important;background:white!important;color:black!important} #director-executive-report .no-print{display:none!important} #director-executive-report .metric-card{break-inside:avoid} }`}</style>
    <div className="rounded-3xl border bg-white p-5">
      <h2 className="text-xl font-black text-slate-900">مركز تقارير المدرسة</h2>
      <p className="mt-1 text-sm text-slate-600">كشف الطلاب الكامل وملخص التشغيل الفعلي بحسب الصلاحيات.</p>
      <button type="button" disabled={!canExportStudents||loadingStudents} onClick={onExportStudents} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
        <Download size={17}/>{loadingStudents?'جارٍ تحميل كشف المدرسة…':'تصدير كشف الطلاب الكامل (CSV)'}
      </button>
      {!canExportStudents&&<p className="mt-2 text-xs text-slate-600">تصدير الكشف الاسمي يتطلب صلاحية عرض الطلاب والتصدير التنفيذي معًا.</p>}
    </div>
    <div id="director-executive-report" className="rounded-3xl border bg-white p-5 space-y-4">
      <h3 className="text-lg font-black flex items-center gap-2"><FileText size={19}/> الملخص التشغيلي للمدرسة</h3>
      <p className="font-bold">{schoolName}</p>
      <p className="text-xs text-slate-600">لقطة تشغيلية عند العرض، وليست تقريرًا شهريًا أو مقارنة زمنية.</p>
      {metrics?<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          ['الطلاب',metrics.students],['الفصول',metrics.classes],['المعلمون',metrics.teachers],
          ['المشرفون',metrics.supervisors],['الاختبارات المدرسية',metrics.schoolAssessments],['الحصص المكتملة',metrics.completedSmartClasses],
        ].map(([label,value])=><div className="metric-card rounded-xl border p-3" key={label}><p className="text-xs text-slate-600">{label}</p><strong className="text-xl">{value}</strong></div>)}
      </div>:<p className="rounded-xl border p-3 text-sm text-slate-600">لا تتوفر مؤشرات الملخص أو لا تملك صلاحية عرضها.</p>}
      <p className="text-xs text-slate-600">هذا ملخص التشغيل، وليس تقرير إتقان أو درجات قياس.</p>
      <button type="button" disabled={!metrics} onClick={()=>window.print()} className="no-print min-h-11 rounded-xl border border-indigo-200 px-4 py-2 text-sm font-bold text-indigo-700 disabled:opacity-40">طباعة الملخص / حفظ PDF</button>
    </div>
  </section>;
}
