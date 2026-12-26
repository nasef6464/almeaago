BEGIN;
LOCK TABLE assessment_versions IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM assessment_versions WHERE practice_feedback_mode <> 'after_submission') THEN
   RAISE EXCEPTION 'Cannot discard persisted practice feedback policy; roll forward instead';
 END IF;
END $$;
ALTER TABLE assessment_versions DROP COLUMN practice_feedback_mode;

COMMIT;
