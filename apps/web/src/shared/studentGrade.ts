// Unified student grading contract: the pre-attempt question payload carries
// no answer key, explanation, hint or solution video. Secrets arrive only in
// this post-attempt result, and correctOptionIndex/explanation are present
// only once the attempt is completed (no reveal while a retry is allowed).
export interface StudentGradeResult {
  correct: boolean;
  completed: boolean;
  correctOptionIndex?: number;
  explanation?: string;
}
