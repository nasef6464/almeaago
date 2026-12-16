BEGIN;
ALTER TABLE assessments ADD COLUMN IF NOT EXISTS school_draft_school_id uuid REFERENCES schools(id) ON DELETE RESTRICT;
COMMIT;
