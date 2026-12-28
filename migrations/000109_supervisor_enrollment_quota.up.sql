BEGIN;
ALTER TABLE school_memberships ADD COLUMN supervisor_add_student_limit integer
  CHECK (supervisor_add_student_limit IS NULL OR (role='supervisor' AND status='active' AND supervisor_add_student_limit BETWEEN 1 AND 100000));
CREATE TABLE school_supervisor_enrollment_usage (
  membership_id uuid NOT NULL REFERENCES school_memberships(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(membership_id,student_id)
);
CREATE FUNCTION clear_supervisor_enrollment_quota() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role<>'supervisor' OR NEW.status<>'active' THEN NEW.supervisor_add_student_limit=NULL; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER clear_supervisor_enrollment_quota BEFORE UPDATE OF status,role ON school_memberships
  FOR EACH ROW EXECUTE FUNCTION clear_supervisor_enrollment_quota();
COMMIT;
