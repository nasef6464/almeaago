BEGIN;
ALTER TABLE classroom_questions DROP COLUMN challenge_duration_seconds;
COMMIT;
