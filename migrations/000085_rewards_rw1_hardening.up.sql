BEGIN;

CREATE TABLE reward_runtime_settings (
  key text PRIMARY KEY CHECK (btrim(key) <> ''),
  bool_value boolean NOT NULL DEFAULT true,
  reason text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO reward_runtime_settings (key, bool_value, reason)
VALUES ('new_grants_enabled', true, 'initial default')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE reward_ledger_entries
  ADD COLUMN request_hash text NOT NULL DEFAULT '';

ALTER TABLE reward_redemptions
  ADD COLUMN request_hash text NOT NULL DEFAULT '';

COMMIT;
