export type DiagnosticDraftPhase = 'baseline' | 'followup';

// Editable title and student-facing instructions, not a psychometric type,
// linked-form identifier, readiness policy, or change in grading/access.
export function diagnosticDraftTemplate(phase: DiagnosticDraftPhase, subjectName: string) {
  return {
    title: `قياس ${phase === 'baseline' ? 'قبلي' : 'بعدي'} — ${subjectName}`,
    description: phase === 'baseline'
      ? 'أجب عن الأسئلة بشكل مستقل قبل بدء التدريب لتحديد المهارات التي تحتاج مراجعة. هذا قياس تعليمي وليس درجة رسمية أو حكمًا نهائيًا على الجاهزية.'
      : 'أجب عن الأسئلة بشكل مستقل بعد التدريب لمتابعة أدائك. هذا قياس تعليمي وليس درجة رسمية؛ لا يُستنتج النمو من مقارنة نموذجين مختلفين دون تحقق من قابليتهما للمقارنة.',
  };
}
