BEGIN;

LOCK TABLE school_interventions IN ACCESS EXCLUSIVE MODE;

-- Earlier versions cannot represent saved drafts or separate approval dates.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM school_interventions WHERE status='draft' OR activated_at IS NOT NULL) THEN
    RAISE EXCEPTION 'rollback would lose intervention draft or approval state';
  END IF;
END
$$;
ALTER TABLE school_interventions
  DROP CONSTRAINT school_interventions_draft_plan_check,
  DROP CONSTRAINT school_interventions_status_check,
  ALTER COLUMN study_plan_id SET NOT NULL,
  DROP COLUMN activated_at,
  ADD CONSTRAINT school_interventions_status_check
    CHECK (status IN ('active','completed','cancelled'));

COMMIT;