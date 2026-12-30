import type { ParentChildSummary } from '../../api/parents-types';
import { ParentChildSelector } from '../ParentChildSelector';
import { ParentResultsList } from './ParentResultsList';

interface ParentResultsTabProps {
  parentId: string;
  children: ParentChildSummary[];
  selectedId: string;
  onSelect: (id: string) => void;
}

export function ParentResultsTab({ parentId, children, selectedId, onSelect }: ParentResultsTabProps) {
  const hasChild = Boolean(parentId && selectedId && children.some(child => child.studentId === selectedId));
  return (
    <section aria-labelledby="parent-results-heading" className="rounded-3xl border border-slate-100 bg-white shadow-xs animate-fade-in">
      <div className="border-b border-slate-100 p-5 sm:p-6">
        <h2 id="parent-results-heading" className="text-xl font-black text-slate-900">سجل نتائج الاختبارات المعتمدة</h2>
        <p className="mt-1 text-xs text-slate-500 font-bold">ملخص النتيجة فقط؛ لا تعرض لوحة ولي الأمر إجابات الطالب أو مفاتيح الإجابة.</p>
        <ParentChildSelector children={children} selectedId={selectedId} onSelect={onSelect} />
      </div>
      {hasChild ? <ParentResultsList key={JSON.stringify([parentId, selectedId])} studentId={selectedId} /> :
        <p className="p-10 text-center text-sm font-bold text-slate-500">اختر ابنًا مرتبطًا لعرض سجله.</p>}
    </section>
  );
}
