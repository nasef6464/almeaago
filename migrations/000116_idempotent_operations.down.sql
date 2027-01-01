BEGIN;

-- Rolling back drops operation identities and resume snapshots. Any manual
-- send or Noor import that was in flight loses its no-duplicate guarantee,
-- so roll back only with those flows paused.
DROP TABLE IF EXISTS idempotent_operations;

COMMIT;
