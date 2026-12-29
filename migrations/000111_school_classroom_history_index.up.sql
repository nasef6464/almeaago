BEGIN;
-- Ended sessions are read by school and end-time for archive and period reports.
-- Active classroom writes do not enter this partial index until finalization.
CREATE INDEX classroom_sessions_school_ended_history_idx
  ON classroom_sessions(school_id, ended_at DESC, id DESC)
  WHERE status IN ('ended','archived') AND ended_at IS NOT NULL;
COMMIT;
