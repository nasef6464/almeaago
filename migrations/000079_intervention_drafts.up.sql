BEGIN;

ALTER TABLE school_interventions
  DROP CONSTRAINT school_interventions_status_check,
  ALTER COLUMN study_plan_id DROP NOT NULL,
  ADD COLUMN activated_at timestamptz,
  ADD CONSTRAINT school_interventions_status_check
    CHECK (status IN ('draft','active','completed','cancelled')),
  ADD CONSTRAINT school_interventions_draft_plan_check
    CHECK ((status = 'draft') = (study_plan_id IS NULL));

COMMIT;