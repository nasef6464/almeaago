BEGIN;

-- Safe forward governance guard: keep production rollout disabled by default
-- until explicitly authorized by an administrator.
UPDATE reward_runtime_settings
SET bool_value = false,
    reason = 'pending owner activation authorization',
    updated_at = now()
WHERE key = 'new_grants_enabled'
  AND updated_by IS NULL;

-- Global idempotency registry preventing cross-operation and payload-mismatch replays
-- across grant, reserve, confirm, release, and reversal operations.
CREATE TABLE reward_idempotency_keys (
  idempotency_key text PRIMARY KEY CHECK (btrim(idempotency_key) <> ''),
  operation text NOT NULL CHECK (operation IN ('grant','reserve','confirm','release','reversal')),
  request_hash text NOT NULL CHECK (btrim(request_hash) <> ''),
  resource_id text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Durable transactional outbox for verified educational events (RW2 reliability).
CREATE TABLE reward_event_outbox (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  event_id text NOT NULL UNIQUE CHECK (btrim(event_id) <> ''),
  event_type text NOT NULL CHECK (btrim(event_type) <> ''),
  subject_type text NOT NULL CHECK (subject_type IN ('student','school')),
  subject_id uuid NOT NULL,
  rule_code text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processed','skipped_ineligible','skipped_disabled','dead_letter')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error text NOT NULL DEFAULT '',
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX reward_event_outbox_pending_idx
  ON reward_event_outbox(status, next_attempt_at, created_at)
  WHERE status = 'pending';

COMMIT;
