BEGIN;

ALTER TABLE notification_campaigns
  ADD COLUMN IF NOT EXISTS request_fingerprint text;

DROP INDEX IF EXISTS notification_campaigns_idempotency_key_uidx;

CREATE UNIQUE INDEX notification_campaigns_actor_idempotency_key_uidx
  ON notification_campaigns(
    COALESCE(created_by, '00000000-0000-0000-0000-000000000000'::uuid),
    idempotency_key
  )
  WHERE idempotency_key IS NOT NULL;

COMMIT;
