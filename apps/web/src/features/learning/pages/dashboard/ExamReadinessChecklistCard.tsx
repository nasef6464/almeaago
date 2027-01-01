import { Link } from 'react-router-dom';
import type { SkillProgress } from '../../api/learning-client';
import { examReadinessChecklist } from './examReadinessChecklist';

export function ExamReadinessChecklistCard({ rows, hasMore }: { rows: SkillProgress[]; hasMore?: boolean }) {
  const check = examReadinessChecklist(rows, Date.now());
  const complete = !hasMore && check.gates.every((g) => g.done);
  return <section aria-label="اكتمال أدلة السجل" className="space-y-3 rounded-2xl border border-sky-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
    <h3 className="font-black text-sky-800 dark:text-sky-300">اكتمال أدلة سجلّك المعروض</h3>
    {check.total === 0 ? <p className="text-sm">لا مهارات معروضة بعد. عدم القياس لا يعني ضعفًا؛ ابدأ بقياس أو تدريب مناسب.</p> : <>
    <p className="text-sm">مقاسة بأدلة حديثة كافية {check.measured} من {check.total} مهارة معروضة · تحتاج دعمًا {check.support} · أدلة ناقصة أو قديمة {check.staleOrInsufficient}{hasMore ? ' · توجد مهارات أخرى خارج أول 50 معروضة، فلا حكم كامل هنا' : ''}</p>
    <ul className="space-y-2 text-sm font-bold text-slate-700 dark:text-slate-200">
      <li>{check.measured === check.total && !hasMore ? 'كل المعروضة مقاسة حديثًا.' : 'ينقص قياس حديث كافٍ لبعض المهارات.'}</li>
      <li>{check.support === 0 && check.measured === check.total ? 'لا مهارة معروضة تحتاج دعمًا الآن.' : 'عالج مهارات الدعم قبل المحاكاة الموقوتة.'}</li>
    </ul></>}
    <div className="flex flex-wrap gap-2">
      {complete
        ? <Link className="rounded-xl bg-sky-600 px-3 py-2 text-sm font-bold text-white" to="/dashboard?tab=mock-exams">اختبار محاكاة بوقت</Link>
        : <Link className="rounded-xl bg-sky-600 px-3 py-2 text-sm font-bold text-white" to="/plan">خطة المذاكرة والقياس</Link>}
    </div>
    <p className="text-xs text-slate-500 dark:text-slate-400">اكتمال أدلة فقط، ليس جاهزية اختبار ولا توقع درجة قدرات أو تحصيلي.</p>
  </section>;
}
