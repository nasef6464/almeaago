import type { MathAuthoringFieldWarning } from '../../../lib/questionMathAuthoring';
import { authoringMathWarningLabel } from '../utils/questionAuthoringMathWarnings';

export function QuestionAuthoringMathWarnings({warnings}:{warnings:readonly MathAuthoringFieldWarning[]}) {
  if(!warnings.length)return null;
  return (
    <aside data-testid="question-authoring-math-warnings" role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
      <p className="font-black">تنبيهات الصياغة الرياضية قبل الاستيراد</p>
      <ul className="mt-1 max-h-48 overflow-y-auto list-disc space-y-1 ps-5">
        {warnings.map((warning,index)=><li key={index}>{authoringMathWarningLabel(warning)}</li>)}
      </ul>
      <p className="mt-1">الفحص المحلي تنبيه للصياغة فقط. عدم اكتمال الفحص لا يعني وجود خطأ؛ راجع هذه الأسئلة يدويًا قبل الاعتماد. الاستيراد يبقى قيد المراجعة.</p>
    </aside>
  );
}
