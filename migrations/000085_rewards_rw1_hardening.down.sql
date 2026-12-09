BEGIN;

ALTER TABLE reward_redemptions
  DROP COLUMN IF EXISTS request_hash;

ALTER TABLE reward_ledger_entries
  DROP COLUMN IF EXISTS request_hash;

DROP TABLE IF EXISTS reward_runtime_settings;

COMMIT;
