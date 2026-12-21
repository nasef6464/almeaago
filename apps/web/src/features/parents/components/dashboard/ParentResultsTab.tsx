import React from 'react';
import type { ParentChildSummary, ParentResultPage } from '../../api/parents-types';
import {
  formatParentDate,
  formatParentScore,
  scoreTone,
} from '../../pages/parent-dashboard/parentDashboardHelpers';
import { ParentChildSelector } from '../ParentChildSelector';
import { ParentLoadingState } from './ParentLoadingState';

interface ParentResultsTabProps {
  children: ParentChildSummary[];
  selectedId: string;
  onSelect: (id: string) => void;
  detailBusy: boolean;
  results: ParentResultPage | null;
  resultsStudentId: string;
}

export function ParentResultsTab({
  children,
  selectedId,
  onSelect,
  detailBusy,
  results,
  resultsStudentId,
}: ParentResultsTabProps) {
  return (
    <section className="rounded-3xl border border-slate-100 bg-white shadow-xs animate-fade-in">
      <div className="border-b border-slate-100 p-5 sm:p-6">
        <h2 className="text-xl font-black text-slate-900">سجل نتائج الاختبارات المعتمدة</h2>
        <p className="mt-1 text-xs text-slate-500 font-bold">ملخص النتيجة فقط؛ لا تعرض لوحة ولي الأمر إجابات الطالب أو مفاتيح الإجابة.</p>
        <ParentChildSelector children={children} selectedId={selectedId} onSelect={onSelect} />
      </div>

      {detailBusy ? (
        <ParentLoadingState />
      ) : (
        <div className="divide-y divide-slate-100">
          {resultsStudentId === selectedId && results?.items.length ? (
            results.items.map((row) => (
              <article key={row.attemptId} className="grid gap-3 p-5 sm:grid-cols-[1fr_auto] sm:items-center hover:bg-slate-50/50 transition-colors">
                <div>
                  <div className="font-black text-slate-900 text-sm">{row.title}</div>
                  <div className="mt-1 text-xs font-bold text-slate-500">
                    المحاولة #{row.attemptNumber} · تاريخ الإتمام: {formatParentDate(row.finalizedAt)} · استغرق: {Math.round(row.timeSpentSeconds / 60)} دقيقة
                  </div>
                  <div className="mt-2 text-xs font-bold text-slate-500 flex items-center gap-3">
                    <span className="text-emerald-700">صحيح: {row.correctAnswers} ✓</span>
                    <span className="text-rose-700">خطأ: {row.wrongAnswers} ✗</span>
                    <span className="text-slate-600">دون إجابة: {row.unanswered}</span>
                  </div>
                </div>
                <div className={`rounded-2xl border px-4 py-3 text-2xl font-black text-center ${scoreTone(row.score)}`}>
                  {formatParentScore(row.score)}
                </div>
              </article>
            ))
          ) : (
            <div className="p-10 text-center text-xs font-bold text-slate-600">
              لا توجد اختبارات مسجلة لهذا الطالب في الفترة الحالية.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
