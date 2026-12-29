import { Link } from 'react-router-dom';
import type { SkillProgress } from '../../api/learning-client';
import { dailyLearningAction } from './dailyLearningAction';

export function DailyLearningActionCard({rows,pathId,subjectId}:{rows:SkillProgress[];pathId:string;subjectId:string}) {
  const suggestion = dailyLearningAction(rows,pathId,subjectId,Date.now());
  const reviewUrl = '/review/practice?' + new URLSearchParams({pathId,subjectId,tab:'all'});
  const category = '/category/' + encodeURIComponent(pathId);
  return <section aria-label="خطوة اليوم" className="space-y-3 rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
    <h3 className="font-black text-emerald-700 dark:text-emerald-400">خطوة اليوم</h3>
    {suggestion.kind === 'support' ? <>
      <p className="text-sm">من المهارات المعروضة، تشير الأدلة الحديثة إلى حاجة للدعم في {suggestion.skill.skillTitle || suggestion.skill.topicTitle || 'هذه المهارة'}. راجع الشرح ثم تدرّب وأعد القياس باختبار مستقل.</p>
      <Link className="inline-flex rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white" to={category+'?'+new URLSearchParams({subject:suggestion.skill.subjectId,tab:'skills',topic:suggestion.skill.topicId!,content:'lessons'})}>ابدأ شرح المهارة</Link>
    </> : suggestion.kind === 'measure' ? <>
      <p className="text-sm">نحتاج قياسًا حديثًا أو أدلة إضافية قبل الحكم على مستواك. اختر اختبارًا مناسبًا؛ عدم القياس لا يعني ضعفًا.</p>
      <Link className="inline-flex rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white" to={category+'?'+new URLSearchParams({subject:suggestion.subjectId,tab:'tests'})}>استعرض الاختبارات</Link>
    </> : <p className="text-sm">واصل التعلم والمراجعة. لا يكفي هذا السجل وحده لإثبات جاهزية الاختبار.</p>}
    <div className="flex flex-wrap gap-2 border-t pt-3 text-sm font-bold dark:border-slate-800">
      <Link className="rounded-xl border px-3 py-2 text-emerald-700 dark:text-emerald-400" to={reviewUrl}>راجع البطاقات المستحقة</Link>
      <Link className="rounded-xl border px-3 py-2" to="/plan">افتح خطة المذاكرة</Link>
    </div>
    <p className="text-xs text-slate-500 dark:text-slate-400">اقتراح من الأدلة المعروضة فقط. يحدد النظام مواعيد المراجعة؛ هذا الاقتراح ليس خطة معتمدة أو اختبارًا تشخيصيًا.</p>
  </section>;
}
