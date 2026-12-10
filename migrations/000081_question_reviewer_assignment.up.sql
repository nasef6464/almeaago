BEGIN;

ALTER TABLE questions
  ADD COLUMN IF NOT EXISTS assigned_reviewer_id uuid REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS questions_assigned_reviewer_idx
  ON questions(assigned_reviewer_id, workflow_status, updated_at DESC, id DESC)
  WHERE assigned_reviewer_id IS NOT NULL;

COMMIT;
