BEGIN;
ALTER TABLE classroom_questions ADD COLUMN challenge_duration_seconds integer
  CHECK (challenge_duration_seconds BETWEEN 10 AND 600);
COMMIT;
