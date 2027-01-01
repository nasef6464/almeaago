import type { ParentWeakSkill, ParentWeeklyChildReport, ParentWeeklyReport } from '../../api/parents-types';

export type ParentTab = 'overview' | 'results' | 'classroom' | 'skills' | 'report' | 'link' | 'approvals';

export function scoreTone(score: number): string {
  if (score >= 80) return 'bg-emerald-50 text-emerald-700 border-emerald-100';
  if (score >= 60) return 'bg-amber-50 text-amber-800 border-amber-100';
  return 'bg-rose-50 text-rose-700 border-rose-100';
}

export function formatParentScore(value: number): string {
  return `${Math.round(value)}%`;
}

export function describeParentWeeklyAverage(
  weeklyAssessmentCount: number,
  weeklyAverageScore: number,
): { display: string; label: string; valueClass: string; labelClass: string } {
  if (!weeklyAssessmentCount || weeklyAssessmentCount <= 0) {
    return {
      display: 'لا قياس',
      label: 'بيانات غير كافية',
      valueClass: 'text-slate-500',
      labelClass: 'text-slate-500',
    };
  }
  const rounded = Math.round(weeklyAverageScore);
  if (rounded >= 80) {
    return {
      display: `${rounded}%`,
      label: 'متوسط مرتفع في الاختبارات المسجلة',
      valueClass: 'text-emerald-700',
      labelClass: 'text-emerald-600',
    };
  }
  if (rounded >= 60) {
    return {
      display: `${rounded}%`,
      label: 'متوسط في الاختبارات المسجلة',
      valueClass: 'text-amber-700',
      labelClass: 'text-amber-600',
    };
  }
  return {
    display: `${rounded}%`,
    label: 'بحاجة إلى متابعة',
    valueClass: 'text-rose-700',
    labelClass: 'text-rose-600',
  };
}

export function formatParentDate(value: string): string {
  return new Date(value).toLocaleDateString('ar-SA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function describeParentSkillEvidence(skill:Pick<ParentWeakSkill,'evidenceCount'|'lastEvidenceAt'>,now=Date.now()){
 const t=Date.parse(skill.lastEvidenceAt);
 if(skill.evidenceCount<3)return {measured:false,label:'أدلة غير كافية',action:'استكمل قياس المهارة قبل الحكم على مستواها.'};
 if(!Number.isFinite(t)||t>now||now-t>60*86_400_000)return {measured:false,label:'قياس قديم',action:'أعد قياس المهارة للحصول على دليل حديث.'};
 return {measured:true,label:'أداء يحتاج متابعة في السجل',action:'راجع المهارة ثم أعد قياسها؛ لا يكفي هذا السجل للحكم على الجاهزية.'};
}
export function parentSkillDisplay(skill:ParentWeakSkill):string {const evidence=describeParentSkillEvidence(skill);return evidence.measured?formatParentScore(skill.mastery):evidence.label;}

/** Weekly activity and the current skill snapshot have different evidence windows. */
export function parentWeeklyAction(row: ParentWeeklyChildReport, now = Date.now()): string {
  if (row.assessmentCount <= 0) return 'اتفق مع ابنك على إكمال تقييم قصير، ثم راجع النتيجة معه.';
  const skill = row.weakSkills[0];
  if (!skill) return 'ناقش نتيجة الأسبوع مع ابنك، وحدد نشاط مراجعة ثم تابع نتيجة التقييم التالي.';
  return `ابدأ بمهارة «${skill.skillName}». ${describeParentSkillEvidence(skill, now).action}`;
}

export function parentWeeklySummaryText(report: ParentWeeklyReport): string {
  return [
    'ملخص متابعة ولي الأمر - منصة المئة',
    `الفترة: ${formatParentDate(report.periodStart)} — ${formatParentDate(report.periodEnd)}`,
    ...((report.hasMore || report.page > 1) ? ['يعرض هذا الملخص الأبناء في الصفحة الحالية فقط.'] : []),
    ...report.children.flatMap(row => [
      `${row.name}: ${row.assessmentCount} اختبار · المتوسط ${describeParentWeeklyAverage(row.assessmentCount, row.averageScore).display} · ${row.studyMinutes} دقيقة تقييم`,
      'شواهد المهارات من السجل الحالي؛ ليست محصورة بفترة الأسبوع.',
      row.weakSkills.length
        ? `مهارات للمتابعة: ${row.weakSkills.slice(0, 3).map(skill => `${skill.skillName} ${parentSkillDisplay(skill)}`).join('، ')}`
        : 'لا توجد مهارات تستوفي شرط المتابعة في السجل الحالي.',
      `الخطوة التالية: ${parentWeeklyAction(row)}`,
    ]),
  ].join('\n');
}
