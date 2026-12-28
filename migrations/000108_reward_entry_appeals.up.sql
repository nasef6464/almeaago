CREATE TABLE reward_entry_appeals (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  entry_id uuid NOT NULL UNIQUE REFERENCES reward_ledger_entries(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  reply text CHECK (char_length(btrim(reply)) BETWEEN 1 AND 500),
  reviewed_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  CHECK ((reply IS NULL AND reviewed_by IS NULL AND reviewed_at IS NULL)
      OR (reply IS NOT NULL AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);

CREATE INDEX reward_open_appeals_idx ON reward_entry_appeals(id) WHERE reply IS NULL;
