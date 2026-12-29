import type { SkillProgress } from '../../api/learning-client';
import { evidenceBand } from './smartPathEvidence.ts';

export function dailyLearningAction(rows: readonly SkillProgress[], pathId: string, subjectId: string, now: number) {
  const scoped = rows.filter(s => s.pathId === pathId && (!subjectId || s.subjectId === subjectId));
  const support = scoped.find(s => s.topicId && evidenceBand(s, now) === 'support');
  if (support) return { kind: 'support' as const, skill: support };
  const measurement = scoped.find(s => ['unmeasured','insufficient','stale'].includes(evidenceBand(s, now)));
  if (measurement) return { kind: 'measure' as const, subjectId: measurement.subjectId };
  if (!scoped.length) return { kind: 'measure' as const, subjectId };
  return { kind: 'review' as const };
}
