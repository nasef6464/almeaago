BEGIN;

-- Idempotent classroom creation: a client operation UUID per create intent,
-- bound to a request fingerprint. A retry returns the same session instead
-- of inserting a duplicate draft.
ALTER TABLE classroom_sessions
  ADD COLUMN create_idempotency_key text
    CHECK (create_idempotency_key IS NULL OR create_idempotency_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  ADD COLUMN create_request_fingerprint text
    CHECK (create_request_fingerprint IS NULL OR create_request_fingerprint ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX classroom_sessions_create_idempotency_idx
  ON classroom_sessions(created_by, create_idempotency_key)
  WHERE create_idempotency_key IS NOT NULL;

-- One PIN hash may belong to at most one not-yet-ended session, so two
-- active classes can never share a join PIN. Ended/archived sessions are
-- excluded: their PINs may be reused. Creation regenerates on collision.
-- NOTE: if pre-existing duplicate active PIN hashes exist, index creation
-- fails loudly instead of silently picking a winner; resolve those rows
-- (end/rotate the stale sessions) and rerun.
CREATE UNIQUE INDEX classroom_sessions_active_pin_idx
  ON classroom_sessions(pin_hash)
  WHERE status IN ('draft','scheduled','live');

COMMIT;
