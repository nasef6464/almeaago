BEGIN;
ALTER TABLE parent_student_relationships
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS undo_until timestamptz;
CREATE INDEX IF NOT EXISTS parent_student_recently_unlinked_idx
  ON parent_student_relationships(parent_user_id, undo_until DESC)
  WHERE status = 'revoked' AND undo_until IS NOT NULL;
COMMIT;
