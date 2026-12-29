import React from 'react';
import type { ParentChildSummary } from '../../api/parents-types';
import { formatParentScore, scoreTone, describeParentSkillEvidence } from '../../pages/parent-dashboard/parentDashboardHelpers';
import { ParentChildSelector } from '../ParentChildSelector';

interface ParentSkillsTabProps {
  children: ParentChildSummary[];
  selectedId: string;
  selected: ParentChildSummary | null;
  onSelect: (id: string) => void;
}

export function ParentSkillsTab({ children, selectedId, selected, onSelect }: ParentSkillsTabProps) {
  return (
    <section className="rounded-3xl border border-slate-100 bg-white p-5 sm:p-6 shadow-xs">
      <div>
        <h2 className="text-xl font-black text-slate-900">المهارات التي تحتاج متابعة</h2>
        <p className="mt-1 text-xs text-slate-500 font-bold">تصف الشواهد المسجلة للابن المحدد. عدم ظهور مهارة تحتاج متابعة لا يثبت قياس كل المهارات أو الجاهزية للاختبار.</p>
        <ParentChildSelector children={children} selectedId={selectedId} onSelect={onSelect} />
      </div>

      {!selected ? <p className="mt-5 text-sm font-bold text-slate-600">اختر ابنًا مرتبطًا لعرض شواهده.</p> : selected.weakSkills.length ? (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {selected.weakSkills.map((item) => {const evidence=describeParentSkillEvidence(item);return (
            <article key={item.pathId+":"+item.subjectId+":"+item.skillId} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-black text-slate-900 text-sm">{item.skillName}</div>
                  <div className="mt-1 text-xs font-bold text-slate-600">{evidence.label} · {item.evidenceCount} أدلة قياس</div>
                </div>
                <span className={`rounded-xl border px-3 py-1.5 text-base font-black ${evidence.measured?scoreTone(item.mastery):"bg-slate-50 text-slate-700 border-slate-200"}`}>
                  {evidence.measured?formatParentScore(item.mastery):"لا حكم"}
                </span>
              </div>
              <div className="mt-3 rounded-xl bg-white p-3 text-xs font-bold leading-6 text-indigo-900 border border-slate-100">
                <b className="block text-indigo-950 font-black mb-0.5">الخطوة التالية:</b>
                {evidence.action}
              </div>
            </article>
          );})}
        </div>
      ) : selected && !selected.hasLearningEvidence ? (
        <div className="mt-5 rounded-2xl bg-slate-50 p-6 text-xs sm:text-sm font-bold text-slate-600">
          بيانات غير كافية عن مهارات هذا الطالب بعد — فلا يمكن الحكم على مستوى الإتقان.
        </div>
      ) : (
        <div className="mt-5 rounded-2xl bg-emerald-50 p-6 text-xs sm:text-sm font-bold text-emerald-800">
          لا توجد مهارات تستوفي شرط المتابعة في الشواهد المتاحة حاليًا. هذا لا يعني قياس جميع مهارات الهدف أو الجاهزية للاختبار.
        </div>
      )}
    </section>
  );
}
