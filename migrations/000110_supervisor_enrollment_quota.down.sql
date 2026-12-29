BEGIN;
DROP TRIGGER clear_supervisor_enrollment_quota ON school_memberships;
DROP FUNCTION clear_supervisor_enrollment_quota();
DROP TABLE school_supervisor_enrollment_usage;
ALTER TABLE school_memberships DROP COLUMN supervisor_add_student_limit;
COMMIT;
