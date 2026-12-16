BEGIN;
ALTER TABLE assessments DROP COLUMN IF EXISTS school_draft_school_id;
COMMIT;
