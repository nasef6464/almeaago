BEGIN;

DROP INDEX IF EXISTS notification_campaigns_actor_idempotency_key_uidx;

CREATE UNIQUE INDEX notification_campaigns_idempotency_key_uidx
  ON notification_campaigns(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE notification_campaigns
  DROP COLUMN IF EXISTS request_fingerprint;

COMMIT;
