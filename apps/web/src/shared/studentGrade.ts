// Unified student grading contract: the pre-attempt question payload carries
// no answer key, explanation, hint or solution video. Secrets arrive only in
// this post-attempt result, and correctOptionIndex/explanation are present
// only once the attempt is completed (no reveal while a retry is allowed).
export interface StudentGradeResult {
  correct: boolean;
  completed: boolean;
  correctOptionIndex?: number;
  explanation?: string;
  // Author preview only: no key was available to grade this pick, so it is
  // neither correct nor failed. The server never sends this; players must
  // show the explanation as a notice and resume without rewinding a
  // rewatch checkpoint or marking the pick wrong.
  ungraded?: boolean;
}

export type CheckpointOutcome = 'dismiss' | 'ungraded' | 'correct' | 'rewatch' | 'retry';

/** One outcome decision for every checkpoint player (student and author
 * preview), so a rewatch policy can never diverge between them. */
export function checkpointOutcome(
  result: StudentGradeResult,
  actionOnFail: 'continue' | 'rewatch' | undefined,
  dismissed: boolean,
): CheckpointOutcome {
  if (dismissed) return 'dismiss';
  if (result.ungraded) return 'ungraded';
  if (result.correct) return 'correct';
  return actionOnFail === 'rewatch' ? 'rewatch' : 'retry';
}
