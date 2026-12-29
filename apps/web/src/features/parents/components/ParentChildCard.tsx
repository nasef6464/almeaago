import React from 'react';
import { BookOpen, ChevronLeft, Clock3 } from 'lucide-react';
import type { ParentChildSummary } from '../api/parents-types';
import { formatParentScore,describeParentSkillEvidence } from '../pages/parent-dashboard/parentDashboardHelpers';

interface ParentChildCardProps {
  child: ParentChildSummary;
  onResults: () => void;
  onSkills: () => void;
}

export function ParentChildCard({ child, onResults, onSkills }: ParentChildCardProps) {
  const latest = child.recentResults[0];
  return (
    <article data-testid="parent-child-card" className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs flex flex-col justify-between">
      <div>
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl bg-emerald-100 font-black text-emerald-800">
            {child.avatarUrl && child.avatarUrl.trim() !== '' ? <img src={child.avatarUrl} alt="" loading="lazy" className="h-full w-full object-cover" /> : child.name.slice(0, 1)}
          </div>
          <div>
            <h2 className="font-black text-slate-900 text-sm">{child.name}</h2>
            <div className="mt-0.5 text-[11px] font-bold text-slate-400">
              {child.schoolIds.length ? 'مرتبط بمدرسة' : 'علاقة ولي أمر موثقة'}
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-blue-50/70 p-3 border border-blue-100/50">
            <div className="text-[10px] font-bold text-blue-700">آخر نتيجة اختبار</div>
            <div className="mt-1 text-xl font-black text-blue-900">{latest ? formatParentScore(latest.score) : '—'}</div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3 border border-slate-100">
            <div className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
              <Clock3 size={11} /> وقت التقييم الأسبوعي
            </div>
            <div className="mt-1 text-xl font-black text-slate-900">{child.weeklyStudyMinutes} دقيقة</div>
          </div>
        </div>

        <div className="mt-3 rounded-2xl bg-indigo-50/70 p-3 text-xs font-bold leading-5 text-indigo-900 border border-indigo-100/50">
          {child.weakSkills.length?describeParentSkillEvidence(child.weakSkills[0]).action:'لا تظهر مهارات تستوفي شرط المتابعة في السجل الحالي؛ لا يكفي ذلك للحكم على الجاهزية.'}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 flex gap-2">
        <button
          type="button"
          onClick={onResults}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-2 text-xs font-black text-white transition-all"
        >
          النتائج <ChevronLeft size={13} />
        </button>
        <button
          type="button"
          onClick={onSkills}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-black text-slate-700 transition-all"
        >
          <BookOpen size={13} /> المهارات
        </button>
      </div>
    </article>
  );
}
