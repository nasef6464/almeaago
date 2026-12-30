import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import type { ReportingOverview, ReportingResultPage } from '../api/reporting-types';

function formatPercent(value: number) {
  return `${Math.round(value)}%`;
}

export function ReportPrintPreviewModal({
  title,
  scopeLabel,
  dateFrom,
  dateTo,
  overview,
  results,
  detailMessage,
  onClose,
}: {
  title: string;
  scopeLabel: string;
  dateFrom: string;
  dateTo: string;
  overview: ReportingOverview;
  results: ReportingResultPage | null;
  detailMessage: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [preparedAt] = useState(() => new Date());
  const preparedLabel = preparedAt.toLocaleString('ar-SA-u-ca-gregory', {timeZone:'Asia/Riyadh', dateStyle:'medium', timeStyle:'short'});
  useEffect(() => {
    const node=dialog.current;
    node?.showModal();
    return ()=>{if(node?.open)node.close()};
  }, []);
  function close(){dialog.current?.close();onClose();}
  const { scope, assessment } = overview;
  const hasMeasuredResults = assessment.sampledResultCount > 0;
  const bounded = scope.isTruncated || assessment.resultsTruncated || assessment.attemptsTruncated;
  const reportContent = (showControls: boolean) => (
      <div className={showControls ? "max-h-[90vh] w-full max-w-4xl space-y-5 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl" : "w-full space-y-5"}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="text-xs font-black text-indigo-700">تقرير توثيقي مقيد بالصلاحيات — حقائق الخادم</div>
            <h2 className="mt-1 text-xl font-black text-slate-900">{title}</h2>
            <p className="mt-1 text-xs font-bold text-slate-600">
              النطاق: {scopeLabel} · الفترة: {dateFrom || 'بدون حد بداية'} — {dateTo || 'بدون حد نهاية'}
              <br/>وقت إعداد المعاينة (وقت الجهاز، الرياض): {preparedLabel}
            </p>
          </div>
          {showControls && <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-black text-white hover:bg-indigo-700"
            >
              <Printer size={14} /> طباعة / حفظ PDF
            </button>
            <button
              type="button"
              onClick={close}
              aria-label="إغلاق معاينة الطباعة"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-50"
            >
              إغلاق
            </button>
          </div>}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 p-3">
            <div className="text-[11px] font-bold text-slate-500">الطلاب في النطاق</div>
            <div className="mt-1 text-lg font-black text-slate-900">{overview.scope.studentCount}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 p-3">
            <div className="text-[11px] font-bold text-slate-500">{scope.isTruncated ? 'النتائج الموثقة في عينة الطلاب' : 'النتائج الموثقة'}</div>
            <div className="mt-1 text-lg font-black text-slate-900">{overview.assessment.resultCount}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 p-3">
            <div className="text-[11px] font-bold text-slate-500">متوسط الدرجة</div>
            <div className="mt-1 text-lg font-black text-slate-900">{hasMeasuredResults ? formatPercent(assessment.averageScore) : 'غير مقاس'}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 p-3">
            <div className="text-[11px] font-bold text-slate-500">نسبة النجاح</div>
            <div className="mt-1 text-lg font-black text-slate-900">{hasMeasuredResults ? formatPercent(assessment.passRate) : 'غير مقاس'}</div>
          </div>
        </div>

        <section aria-label="حدود أدلة التقرير" className="space-y-1 rounded-xl border border-slate-200 p-3 text-xs leading-6 text-slate-700">
          <h3 className="font-black">أدلة التقرير وحدودها</h3>
          <p>{`الطلاب في النظرة العامة: ${scope.sampledStudentCount} من ${scope.studentCount}`}</p>
          <p>{`النتائج المستخدمة في المتوسط ونسبة النجاح: ${assessment.sampledResultCount} من ${assessment.resultCount}`}</p>
          <p>{`حد عينة المحاولات المعلن: ${assessment.sampledAttemptCount} من ${assessment.attemptCount}`}</p>
          {bounded && <p className="font-bold text-amber-800">النظرة العامة محدودة بالعينة المعلنة، ولا تمثل بالضرورة كامل النطاق. قائمة النتائج مستقلة وتطبق صلاحيات النطاق والفترة.</p>}
          {!hasMeasuredResults && <p>لا توجد نتائج مقاسة لحساب المتوسط أو نسبة النجاح في العينة الحالية.</p>}
        </section>

        <div className="space-y-2">
          <h3 className="text-sm font-black text-slate-900">أبرز المهارات المحتاجة لدعم (3 أدلة على الأقل)</h3>
          {overview.weakestSkills.length ? (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 font-black text-slate-600">
                  <tr>
                    <th className="px-3 py-2">المهارة</th>
                    <th className="px-3 py-2">الإتقان</th>
                    <th className="px-3 py-2">عدد الأدلة</th>
                    <th className="px-3 py-2">الطلاب المتأثرون</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.weakestSkills.map((sk) => (
                    <tr key={sk.skillId}>
                      <td className="px-3 py-2 font-bold text-slate-900">{sk.skillName}</td>
                      <td className="px-3 py-2 font-black text-rose-700">{formatPercent(sk.mastery)}</td>
                      <td className="px-3 py-2">{sk.evidenceCount}</td>
                      <td className="px-3 py-2">{sk.affectedStudents}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-800">
              لا توجد مهارات ضعيفة مستوفية لحد الأدلة في هذا النطاق.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-black text-slate-900">سجل النتائج الأخيرة (بدون مفاتيح الإجابة)</h3>
          {results && <p className="text-xs text-slate-600">{`الصفحة الحالية تعرض ${results.items.length} من ${results.total} نتيجة ضمن النطاق المصرح`}{results.hasMore ? '؛ توجد نتائج أخرى خارج الصفحة.' : '.'}</p>}
          {results?.items.length ? (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 font-black text-slate-600">
                  <tr>
                    <th className="px-3 py-2">التقييم</th>
                    <th className="px-3 py-2">الطالب</th>
                    <th className="px-3 py-2">الدرجة</th>
                    <th className="px-3 py-2">صحيح / خطأ</th>
                    <th className="px-3 py-2">التاريخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {results.items.map((r) => (
                    <tr key={r.attemptId}>
                      <td className="px-3 py-2 font-bold text-slate-900">{r.title}</td>
                      <td className="px-3 py-2">{r.studentName || '—'}</td>
                      <td className="px-3 py-2 font-black text-indigo-700">{formatPercent(r.score)}</td>
                      <td className="px-3 py-2">
                        {r.correctAnswers} / {r.wrongAnswers}
                      </td>
                      <td className="px-3 py-2">{new Date(r.finalizedAt).toLocaleDateString('ar-SA-u-ca-gregory',{timeZone:'Asia/Riyadh'})}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-xl bg-slate-50 p-3 text-xs font-bold text-slate-500">{detailMessage}</p>
          )}
        </div>
      </div>
  );
  return createPortal(<>
    <dialog
      ref={dialog}
      onCancel={event=>{event.preventDefault();close()}}
      aria-modal="true"
      aria-label={title}
      data-testid="report-print-preview"
      dir="rtl"
      className="fixed inset-0 z-50 m-0 flex h-full w-full max-h-none max-w-none items-center justify-center overflow-hidden bg-slate-900/60 p-4 backdrop:bg-slate-900/60"
    >{reportContent(true)}</dialog>
    <div id="professional-report-print" className="hidden" aria-hidden="true" dir="rtl">
      <style>{`@media print {
        @page {size:A4;margin:12mm}
        html,html.dark,body,html.dark body{color-scheme:light!important;background:#fff!important;color:#111!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;overflow:visible!important}
        body > :not(#professional-report-print){display:none!important}
        dialog::backdrop{display:none!important}
        #professional-report-print{display:block!important;position:static!important;width:100%!important;height:auto!important;max-width:none!important;max-height:none!important;overflow:visible!important;margin:0!important;padding:0!important;border:0!important;background:#fff!important}
        #professional-report-print,#professional-report-print *{color:#111!important;background-color:#fff!important;border-color:#d1d5db!important;box-shadow:none!important}
        #professional-report-print .overflow-x-auto{overflow:visible!important;border-radius:0!important}
        #professional-report-print table{width:100%!important;table-layout:fixed}
        #professional-report-print td,#professional-report-print th{overflow-wrap:anywhere}
        #professional-report-print tr{break-inside:avoid}
        #professional-report-print thead{display:table-header-group}
      }`}</style>
      {reportContent(false)}
    </div>
  </>,document.body);
}
