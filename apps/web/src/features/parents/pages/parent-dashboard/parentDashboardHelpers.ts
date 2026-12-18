export type ParentTab = 'overview' | 'results' | 'skills' | 'report' | 'link' | 'approvals';

export function scoreTone(score: number): string {
  if (score >= 80) return 'bg-emerald-50 text-emerald-700 border-emerald-100';
  if (score >= 60) return 'bg-amber-50 text-amber-800 border-amber-100';
  return 'bg-rose-50 text-rose-700 border-rose-100';
}

export function formatParentScore(value: number): string {
  return `${Math.round(value)}%`;
}

export function formatParentDate(value: string): string {
  return new Date(value).toLocaleDateString('ar-SA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
