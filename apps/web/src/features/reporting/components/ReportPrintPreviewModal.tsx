import { ReportPrintSheet } from '../../../shared/components/ReportPrintSheet';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import type { ReportingOverview, ReportingResultPage } from '../api/reporting-types';
import { DataTable } from '../../../shared/components/DataTable';

function formatPercent(value: number) {
  return `${Math.round(value)}%`;
}

export interface ProfessionalReportPrintProps {
  title: string;
  scopeLabel: string;
  dateFrom: string;
  dateTo: string;
  overview: ReportingOverview;
  results: ReportingResultPage | null;
  detailMessage: string;
}

function ReportContent({ title, scopeLabel, dateFrom, dateTo, overview, results, detailMessage, showControls, onClose }: ProfessionalReportPrintProps & { showControls: boolean; onClose?: () => void }) {
  const [preparedAt] = useState(() => new Date());
  const preparedLabel = preparedAt.toLocaleString('ar-SA-u-ca-gregory', {timeZone:'Asia/Riyadh', dateStyle:'medium', timeStyle:'short'});
  const { scope, assessment } = overview;
  const hasMeasuredResults = assessment.sampledResultCount > 0;
  const canPrintDetails = scope.canDetail === true && scope.canExport === true;
  const bounded = scope.isTruncated || assessment.resultsTruncated || assessment.attemptsTruncated;
  return (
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
              onClick={onClose}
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
            <DataTable
              caption="أبرز المهارات المحتاجة لدعم"
              containerClassName=""
              scrollClassName="overflow-x-auto rounded-2xl border border-slate-200"
              tableClassName="w-full text-right text-xs"
              theadClassName="bg-slate-50 font-black text-slate-600"
              tbodyClassName="divide-y divide-slate-100"
              rowClassName=""
              rows={overview.weakestSkills}
              rowKey={(sk)=>sk.skillId}
              columns={[
                {id:'skill',header:'المهارة',headerClassName:'px-3 py-2',className:'px-3 py-2 font-bold text-slate-900',cell:(sk)=>sk.skillName},
                {id:'mastery',header:'الإتقان',headerClassName:'px-3 py-2',className:'px-3 py-2 font-black text-rose-700',cell:(sk)=>formatPercent(sk.mastery)},
                {id:'evidence',header:'عدد الأدلة',headerClassName:'px-3 py-2',className:'px-3 py-2',cell:(sk)=>sk.evidenceCount},
                {id:'students',header:'الطلاب المتأثرون',headerClassName:'px-3 py-2',className:'px-3 py-2',cell:(sk)=>sk.affectedStudents},
              ]}
            />
          ) : (
            <p className="rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-800">
              لا توجد مهارات ضعيفة مستوفية لحد الأدلة في هذا النطاق.
            </p>
          )}
        </div>

        {canPrintDetails ? <div className="space-y-2">
          <h3 className="text-sm font-black text-slate-900">سجل النتائج الأخيرة (بدون مفاتيح الإجابة)</h3>
          {results && <p className="text-xs text-slate-600">{`الصفحة الحالية تعرض ${results.items.length} من ${results.total} نتيجة ضمن النطاق المصرح`}{results.hasMore ? '؛ توجد نتائج أخرى خارج الصفحة.' : '.'}</p>}
          {results?.items.length ? (
            <DataTable
              caption="سجل النتائج الأخيرة"
              containerClassName=""
              scrollClassName="overflow-x-auto rounded-2xl border border-slate-200"
              tableClassName="w-full text-right text-xs"
              theadClassName="bg-slate-50 font-black text-slate-600"
              tbodyClassName="divide-y divide-slate-100"
              rowClassName=""
              rows={results.items}
              rowKey={(r)=>r.attemptId}
              columns={[
                {id:'assessment',header:'التقييم',headerClassName:'px-3 py-2',className:'px-3 py-2 font-bold text-slate-900',cell:(r)=>r.title},
                {id:'student',header:'الطالب',headerClassName:'px-3 py-2',className:'px-3 py-2',cell:(r)=>r.studentName || '—'},
                {id:'score',header:'الدرجة',headerClassName:'px-3 py-2',className:'px-3 py-2 font-black text-indigo-700',cell:(r)=>formatPercent(r.score)},
                {id:'correctWrong',header:'صحيح / خطأ',headerClassName:'px-3 py-2',className:'px-3 py-2',cell:(r)=><>{r.correctAnswers} / {r.wrongAnswers}</>},
                {id:'date',header:'التاريخ',headerClassName:'px-3 py-2',className:'px-3 py-2',cell:(r)=>new Date(r.finalizedAt).toLocaleDateString('ar-SA-u-ca-gregory',{timeZone:'Asia/Riyadh'})},
              ]}
            />
          ) : (
            <p className="rounded-xl bg-slate-50 p-3 text-xs font-bold text-slate-500">{detailMessage}</p>
          )}
        </div> : (
          <p className="rounded-xl bg-slate-50 p-3 text-xs font-bold text-slate-700">
            {!scope.canDetail && scope.canExport
              ? 'التصدير الفردي يتطلب صلاحيتي عرض التفاصيل والتصدير معًا؛ تقتصر الطباعة على المؤشرات الإجمالية.'
              : !scope.canDetail
                ? 'تفاصيل النتائج غير متاحة لصلاحيات هذا النطاق.'
                : 'تقتصر الطباعة على المؤشرات الإجمالية؛ صلاحيات هذا النطاق لا تسمح بتصدير النتائج الفردية.'}
          </p>
        )}
      </div>
  );
}

// The unified A4 sheet, mounted by ReportsPage as soon as the report data is
// ready — not only inside the preview modal — so Ctrl+P on the reports route
// prints this sheet alone instead of the dashboard, filters, and buttons.
export function ProfessionalReportPrintSheet(props: ProfessionalReportPrintProps) {
  return <ReportPrintSheet id="professional-report-print"><ReportContent {...props} showControls={false} /></ReportPrintSheet>;
}

export function ReportPrintPreviewModal(props: ProfessionalReportPrintProps & { onClose: () => void }) {
  const { title, onClose } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node=dialog.current;
    node?.showModal();
    return ()=>{if(node?.open)node.close()};
  }, []);
  function close(){dialog.current?.close();onClose();}
  return createPortal(
    <dialog
      ref={dialog}
      onCancel={event=>{event.preventDefault();close()}}
      aria-modal="true"
      aria-label={title}
      data-testid="report-print-preview"
      dir="rtl"
      className="fixed inset-0 z-50 m-0 flex h-full w-full max-h-none max-w-none items-center justify-center overflow-hidden bg-slate-900/60 p-4 backdrop:bg-slate-900/60"
    ><ReportContent {...props} showControls onClose={close} /></dialog>,
    document.body,
  );
}
