BEGIN;
DROP INDEX IF EXISTS parent_student_recently_unlinked_idx;
ALTER TABLE parent_student_relationships
  DROP COLUMN IF EXISTS undo_until,
  DROP COLUMN IF EXISTS revoked_by_user_id,
  DROP COLUMN IF EXISTS revoked_at;
COMMIT;
