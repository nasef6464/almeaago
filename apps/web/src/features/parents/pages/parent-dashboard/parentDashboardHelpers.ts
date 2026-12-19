export type ParentTab = 'overview' | 'results' | 'skills' | 'report' | 'link' | 'approvals';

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
      label: 'مستوى إتقان ممتاز',
      valueClass: 'text-emerald-700',
      labelClass: 'text-emerald-600',
    };
  }
  if (rounded >= 60) {
    return {
      display: `${rounded}%`,
      label: 'مستوى إتقان جيد',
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
