BEGIN;
-- Serialize the emptiness decision and drop: a concurrent grader must never
-- commit a learner result between the guard and the destructive DDL.
LOCK TABLE lesson_checkpoint_results IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM lesson_checkpoint_results) THEN
    RAISE EXCEPTION 'cannot roll back lesson checkpoint results while learner results exist';
  END IF;
END $$;
DROP TABLE lesson_checkpoint_results;
COMMIT;
