import type { SkillProgress } from '../../api/learning-client';
import { evidenceBand } from './smartPathEvidence.ts';

export interface ExamReadinessChecklist {
  total: number;
  measured: number;
  support: number;
  staleOrInsufficient: number;
  /** Checklist gates over displayed evidence only; never a score prediction. */
  gates: { id: 'measured' | 'support'; done: boolean }[];
}

export function examReadinessChecklist(rows: SkillProgress[], now: number): ExamReadinessChecklist {
  const bands = rows.map((row) => evidenceBand(row, now));
  const measured = bands.filter((b) => b === 'support' || b === 'developing' || b === 'strong').length;
  const support = bands.filter((b) => b === 'support').length;
  const staleOrInsufficient = bands.filter((b) => b === 'stale' || b === 'insufficient' || b === 'unmeasured').length;
  return {
    total: rows.length,
    measured,
    support,
    staleOrInsufficient,
    gates: [
      { id: 'measured', done: rows.length > 0 && measured === rows.length },
      { id: 'support', done: rows.length > 0 && measured === rows.length && support === 0 },
    ],
  };
}
