BEGIN;

DROP INDEX IF EXISTS reward_event_outbox_pending_idx;
DROP TABLE IF EXISTS reward_event_outbox;
DROP TABLE IF EXISTS reward_idempotency_keys;

COMMIT;
