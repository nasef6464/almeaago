ALTER TABLE assessments ADD COLUMN school_draft_school_id uuid REFERENCES schools(id) ON DELETE RESTRICT;
