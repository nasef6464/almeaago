import React from 'react';
import type { ParentChildSummary } from '../../api/parents-types';
import { formatParentScore, scoreTone } from '../../pages/parent-dashboard/parentDashboardHelpers';
import { ParentChildSelector } from '../ParentChildSelector';

interface ParentSkillsTabProps {
  children: ParentChildSummary[];
  selectedId: string;
  selected: ParentChildSummary | null;
  onSelect: (id: string) => void;
}

export function ParentSkillsTab({ children, selectedId, selected, onSelect }: ParentSkillsTabProps) {
  return (
    <section className="rounded-3xl border border-slate-100 bg-white p-5 sm:p-6 shadow-xs animate-fade-in">
      <div>
        <h2 className="text-xl font-black text-slate-900">المهارات التي تحتاج متابعة</h2>
        <p className="mt-1 text-xs text-slate-500 font-bold">مبنية على أداء الطالب في محرك التعلّم وتوضح الخطوة العلاجية الموصى بها.</p>
        <ParentChildSelector children={children} selectedId={selectedId} onSelect={onSelect} />
      </div>

      {selected?.weakSkills.length ? (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {selected.weakSkills.map((item) => (
            <article key={item.skillId} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-black text-slate-900 text-sm">{item.skillName}</div>
                  <div className="mt-1 text-xs font-bold text-slate-600">{item.status === 'weak' ? 'تحتاج متابعة' : item.status} · {item.evidenceCount} أدلة قياس</div>
                </div>
                <span className={`rounded-xl border px-3 py-1.5 text-base font-black ${scoreTone(item.mastery)}`}>
                  {formatParentScore(item.mastery)}
                </span>
              </div>
              <div className="mt-3 rounded-xl bg-white p-3 text-xs font-bold leading-6 text-indigo-900 border border-slate-100">
                <b className="block text-indigo-950 font-black mb-0.5">التوصية العلاجية:</b>
                {item.recommendedAction}
              </div>
            </article>
          ))}
        </div>
      ) : selected && !selected.hasLearningEvidence ? (
        <div className="mt-5 rounded-2xl bg-slate-50 p-6 text-xs sm:text-sm font-bold text-slate-600">
          بيانات غير كافية عن مهارات هذا الطالب بعد — فلا يمكن الحكم على مستوى الإتقان.
        </div>
      ) : (
        <div className="mt-5 rounded-2xl bg-emerald-50 p-6 text-xs sm:text-sm font-bold text-emerald-800">
          جميع المهارات فوق 75% لهذا الطالب. مستوى الإتقان ممتاز!
        </div>
      )}
    </section>
  );
}
