import type { SkillProgress } from '../../api/learning-client';

export type EvidenceBand = 'unmeasured' | 'insufficient' | 'stale' | 'support' | 'developing' | 'strong';
/** These are historical progress-display categories, not a goal-readiness policy.
 * The platform's existing progress model uses 3 evidence records and recency bands.
 */
export function evidenceBand(s: SkillProgress, now: number): EvidenceBand {
  if (s.evidenceCount <= 0) return 'unmeasured';
  const timestamp = Date.parse(s.lastEvidenceAt);
  if (!Number.isFinite(timestamp) || timestamp > now || now - timestamp > 60 * 86_400_000) return 'stale';
  if (s.evidenceCount < 3) return 'insufficient';
  if (s.status === 'weak') return 'support';
  if (s.status === 'good' || s.status === 'mastered') return 'strong';
  return 'developing';
}
