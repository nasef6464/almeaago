import { lintQuestionMathFields, type MathAuthoringField, type MathAuthoringFieldWarning } from '../../../lib/questionMathAuthoring.ts';

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : {};
}

/** Accept canonical authoring version(s), not learner answers or other records. */
export function inspectAuthoringMath(versions: readonly unknown[]): MathAuthoringFieldWarning[] {
  const fields: MathAuthoringField[] = [];
  versions.slice(0,100).forEach((value,index) => {
    const version = object(value);
    const prefix = versions.length > 1 ? `سؤال ${index+1} — ` : '';
    const add = (label: string, content: unknown) => {
      if (typeof content === 'string' && content.trim()) fields.push({ label: prefix+label, value:content });
    };
    add('نص السؤال', version.text);
    add('القطعة', object(version.sourceMeta).passage);
    add('الشرح', version.explanation);
    add('التلميح', version.hint);
    add('استراتيجية الحل', version.solvingStrategy);
    if (Array.isArray(version.options)) version.options.slice(0,12).forEach((option,i)=>add(`الخيار ${i+1}`,object(option).text));
  });
  return lintQuestionMathFields(fields);
}

export function authoringMathWarningLabel(warning: MathAuthoringFieldWarning): string {
  const message = warning.warning === 'invalid_tex' ? 'صياغة LaTeX غير قابلة للتحليل؛ راجع المعاينة'
    : warning.warning === 'unclosed_delimiter' ? 'علامة بداية أو نهاية المعادلة غير مكتملة'
    : 'تجاوز حد الفحص المحلي؛ يحتاج مراجعة يدوية';
  return `${warning.label}: ${message}`;
}

/** Never alter or silently reject legacy content; author must explicitly confirm
 * continuing with a draft when the syntax checker cannot certify it. */
export function confirmAuthoringMathWarnings(warnings: readonly MathAuthoringFieldWarning[]): boolean {
  if (!warnings.length) return true;
  const summary = warnings.slice(0,5).map(authoringMathWarningLabel).join('\n');
  const remainder = warnings.length>5 ? `\nو${warnings.length-5} تنبيهات أخرى.` : '';
  return window.confirm(`تنبيه قبل الحفظ: الصياغة الرياضية تحتاج مراجعة.\n${summary}${remainder}\n\nهل تريد متابعة حفظ المسودة دون اعتمادها؟`);
}
