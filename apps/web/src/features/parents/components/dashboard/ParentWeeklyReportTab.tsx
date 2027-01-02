import React from 'react';
import { CalendarDays } from 'lucide-react';
import type { ParentWeeklyReport } from '../../api/parents-types';
import {
  formatParentDate,
  describeParentWeeklyAverage,
  parentSkillDisplay,
  parentWeeklyAction,
  scoreTone,
} from '../../pages/parent-dashboard/parentDashboardHelpers';
import { ParentLoadingState } from './ParentLoadingState';
import { ReportPrintSheet } from '../../../../shared/components/ReportPrintSheet';

interface ParentWeeklyReportTabProps {
  weekly: ParentWeeklyReport | null;
  detailBusy: boolean;
  copied: boolean;
  onCopySummary: () => void;
}

export function ParentWeeklyReportTab({
  weekly,
  detailBusy,
  copied,
  onCopySummary,
}: ParentWeeklyReportTabProps) {
  const content = (showActions: boolean) => (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <CalendarDays className="mt-1 text-emerald-600" size={22} />
          <div>
            <h2 className="text-xl font-black text-slate-900">التقرير الأسبوعي المبسط</h2>
            <p className="mt-1 text-xs text-slate-500 font-bold">يُحسب المتوسط من اختبارات آخر 7 أيام فقط. يظهر «لا قياس» إذا لم يُكمل الطالب أي اختبار خلال هذه الفترة.</p>
          </div>
        </div>

        {showActions && weekly && !detailBusy && weekly.children.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div data-testid="weekly-report-period" className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-800 border border-emerald-100">
              {formatParentDate(weekly.periodStart)} — {formatParentDate(weekly.periodEnd)}
            </div>
            <button
              type="button"
              onClick={onCopySummary}
              className="report-actions min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-50"
            >
              {copied ? 'تم نسخ الملخص' : 'نسخ ملخص الأسبوع'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="report-actions min-h-11 rounded-xl bg-slate-900 px-3 py-2 text-xs font-black text-white hover:bg-slate-800"
            >
              طباعة / حفظ PDF
            </button>
          </div>
        )}
      </div>

      {!showActions && weekly && !detailBusy && weekly.children.length > 0 && (
        <p className="mt-3 text-xs font-black">الفترة: {formatParentDate(weekly.periodStart)} — {formatParentDate(weekly.periodEnd)}</p>
      )}
      {detailBusy ? (
        <ParentLoadingState />
      ) : (
        <div className="mt-5 space-y-4">
          {(weekly && (weekly.hasMore || weekly.page > 1)) && <p className="rounded-xl border border-amber-100 bg-amber-50 p-3 text-sm text-amber-900">يعرض هذا التقرير الأبناء في الصفحة الحالية فقط.</p>}
          {weekly?.children.length ? (
            weekly.children.map((row) => (
              <article key={row.studentId} className="rounded-2xl border border-slate-100 bg-slate-50/50 p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="font-black text-slate-900 text-base">{row.name}</div>
                    <div className="mt-1 text-xs font-bold text-slate-500">
                      {row.assessmentCount} اختبار منجز · {row.studyMinutes} دقيقة تقييم خلال الأسبوع
                    </div>
                  </div>
                  <div className={`rounded-xl border px-3 py-1.5 text-xl font-black ${row.assessmentCount > 0 ? scoreTone(Math.round(row.averageScore)) : 'bg-slate-50 text-slate-500 border-slate-200'}`}>
                    {describeParentWeeklyAverage(row.assessmentCount, row.averageScore).display}
                  </div>
                </div>

                {row.weakSkills.length ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <p className="w-full text-xs font-bold text-slate-600">مهارات للمتابعة من السجل الحالي (ليست محصورة بالأسبوع)</p>
                    {row.weakSkills.map((skill) => (
                      <span key={skill.skillId} className="rounded-full bg-amber-50 px-3 py-1 text-xs font-black text-amber-800 border border-amber-200">
                        {skill.skillName} ({parentSkillDisplay(skill)})
                      </span>
                    ))}
                  </div>
                ) : null}

                <div className="mt-3 rounded-xl bg-white p-3 text-xs font-bold text-indigo-900 border border-slate-100">
                  <h3 className="mb-1 text-sm font-black">خطوة عملية للأسبوع القادم</h3>
                  {parentWeeklyAction(row)}
                </div>
              </article>
            ))
          ) : (
            <div className="p-10 text-center text-xs font-bold text-slate-400">
              لا توجد بيانات أسبوعية مسجلة للأبناء المرتبطين.
            </div>
          )}
        </div>
      )}
    </>
  );
  return (
    <>
      <section dir="rtl" aria-label="التقرير الأسبوعي للأبناء" className="rounded-3xl border border-slate-100 bg-white p-5 sm:p-6 shadow-xs animate-fade-in">
        {content(true)}
      </section>
      <ReportPrintSheet id="parent-weekly-print">
        <div className="space-y-4">{content(false)}</div>
      </ReportPrintSheet>
    </>
  );
}
