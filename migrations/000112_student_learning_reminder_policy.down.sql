BEGIN;
-- Preserve explicit opt-outs and opt-ins on application rollback.
LOCK TABLE student_learning_reminder_policies IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM student_learning_reminder_policies) THEN
  RAISE EXCEPTION 'learning reminder preferences exist; retain the schema and roll back the application';
 END IF;
END $$;
DROP TABLE student_learning_reminder_policies;
COMMIT;
