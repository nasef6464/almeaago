BEGIN;

DROP INDEX IF EXISTS questions_assigned_reviewer_idx;

ALTER TABLE questions
  DROP COLUMN IF EXISTS assigned_reviewer_id;

COMMIT;
