BEGIN;

DROP INDEX IF EXISTS classroom_sessions_active_pin_idx;
DROP INDEX IF EXISTS classroom_sessions_create_idempotency_idx;
ALTER TABLE classroom_sessions
  DROP COLUMN IF EXISTS create_request_fingerprint,
  DROP COLUMN IF EXISTS create_idempotency_key;

COMMIT;
