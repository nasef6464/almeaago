# Global platform benchmark — what ALMEAA takes, and what it does not

Date: 2027-01-01. Sources are public pages/papers only; no paid or
proprietary content was copied. Ideas below are adapted to ALMEAA's own
contracts (question identity, mastery evidence, school isolation), not
cloned.

## Khan Academy / Khanmigo

- Mastery cycle: learn → practice → immediate feedback → revise, with
  explicit levels (Attempted, Familiar, Proficient, Mastered) instead of
  a single percentage. ALMEAA takeaway: keep mastery v2 evidence-weighted
  and show level + next prerequisite, not only a score.
- AI tutor guides without giving the answer: elicit reasoning, smallest
  hint, productive struggle, moderation guardrails with teacher/parent
  visibility. ALMEAA takeaway: AI tutor levels must never leak the key
  before an attempt (already a P0 gate), and hint quality is evaluated by
  next-item correctness without help, not by chat satisfaction.
- Prompt/context quality is tested across personas and measured
  (response time, next-problem correctness, cognitive engagement).
  ALMEAA takeaway: adopt the same three metrics for AI tutor changes.

Sources:
- https://blog.khanacademy.org/khan-academys-7-step-approach-to-prompt-engineering-for-khanmigo/
- https://khanAcademy.com/khan-for-educators/k4e-us-demo/xb78db74671c953a7:get-to-know-khan-academy/xb78db74671c953a7:welcome-to-khan-academy-1/a/khan-academy-ai-enhanced-mastery-learning

## Duolingo

- Half-Life Regression: per-learner, per-item forgetting prediction from
  time since practice, accuracy history and exposure count; published
  error reduction vs baselines. ALMEAA takeaway: review scheduling should
  be explainable (features a teacher can read) before it is deep; SM2
  reset behaviour found in screening is the opposite of this.
- Item-response style difficulty/ability estimation and "Goldilocks"
  next-item selection. ALMEAA takeaway: adaptive selection must log why
  an item was chosen (skill gap, difficulty, due review) for audit.
- Engagement optimization is subordinate to a learning-outcome objective.
  ALMEAA takeaway: rewards/streaks never override mastery evidence;
  assisted or repeated answers weigh less than independent ones.

Sources:
- https://aclanthology.org/P16-1174.pdf
- https://proceedings.mlr.press/v339/ilidio26a.html

## Not taken

- No copied content, prompts, artwork or proprietary models.
- No engagement-first ranking, no AI as scoring source of truth, no
  unexplainable scheduling without a teacher-readable reason.
