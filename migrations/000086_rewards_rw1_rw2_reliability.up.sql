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
-- across grant, reserve, confirm, release, reversal, and adjustment operations.
CREATE TABLE reward_idempotency_keys (
  idempotency_key text PRIMARY KEY CHECK (btrim(idempotency_key) <> ''),
  operation text NOT NULL CHECK (operation IN ('grant','reserve','confirm','release','reversal','adjustment')),
  request_hash text NOT NULL CHECK (btrim(request_hash) <> ''),
  resource_id text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Stage historical bindings, then insert distinct tuples. Conflicting tuples
-- for the same key deliberately fail the primary-key constraint and roll back
-- the migration instead of silently choosing a winner. Old confirm requests did
-- not persist their key; their unknown historical binding cannot be invented.
CREATE TEMP TABLE reward_idempotency_backfill (
  idempotency_key text NOT NULL,
  operation text NOT NULL,
  request_hash text NOT NULL,
  resource_id text NOT NULL
) ON COMMIT DROP;

-- Backfill pre-000086 ledger and redemption idempotency keys so legacy keys
-- cannot be replayed across operations or with mismatched payloads.
INSERT INTO reward_idempotency_backfill (idempotency_key, operation, request_hash, resource_id)
SELECT idempotency_key,
       'reserve',
       COALESCE(NULLIF(request_hash, ''), 'legacy:reserve:' || account_id::text || ':' || target_kind || ':' || target_id),
       account_id::text
FROM reward_redemptions
WHERE btrim(idempotency_key) <> '';

INSERT INTO reward_idempotency_backfill (idempotency_key, operation, request_hash, resource_id)
SELECT regexp_replace(idempotency_key, ':(xp|ap)$', ''),
       'grant',
       COALESCE(NULLIF(request_hash, ''), 'legacy:grant:' || account_id::text || ':' || source_event_type || ':' || source_event_id),
       account_id::text
FROM reward_ledger_entries
WHERE entry_type = 'grant' AND btrim(idempotency_key) <> '';

INSERT INTO reward_idempotency_backfill (idempotency_key, operation, request_hash, resource_id)
SELECT regexp_replace(idempotency_key, ':release$', ''),
       'release',
       COALESCE(NULLIF(request_hash, ''), 'legacy:release:' || source_event_id || ':' || reason || ':' || COALESCE(created_by::text, '')),
       source_event_id
FROM reward_ledger_entries
WHERE entry_type = 'release' AND btrim(idempotency_key) <> '';

INSERT INTO reward_idempotency_backfill (idempotency_key, operation, request_hash, resource_id)
SELECT idempotency_key,
       'reversal',
       COALESCE(NULLIF(request_hash, ''), 'legacy:reversal:' || COALESCE(reference_entry_id::text, '') || ':' || reason || ':' || COALESCE(created_by::text, '')),
       COALESCE(reference_entry_id::text, '')
FROM reward_ledger_entries
WHERE entry_type = 'reversal' AND btrim(idempotency_key) <> '';

INSERT INTO reward_idempotency_backfill (idempotency_key, operation, request_hash, resource_id)
SELECT idempotency_key,
       'adjustment',
       COALESCE(NULLIF(request_hash, ''), 'legacy:adjustment:' || account_id::text || ':' || currency || ':' || signed_delta::text || ':' || reason),
       account_id::text
FROM reward_ledger_entries
WHERE entry_type = 'adjustment' AND btrim(idempotency_key) <> '';

-- Reserve derived ledger aliases for the corresponding logical operations.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM reward_idempotency_backfill a
    JOIN reward_idempotency_backfill b ON (
      (a.operation='grant' AND b.idempotency_key IN (a.idempotency_key||':xp', a.idempotency_key||':ap'))
      OR (a.operation='reserve' AND b.idempotency_key=a.idempotency_key||':reserve')
      OR (a.operation='release' AND b.idempotency_key=a.idempotency_key||':release')
    )
  ) THEN
    RAISE EXCEPTION 'incompatible historical reward idempotency alias; reconcile before migration';
  END IF;
END $$;

INSERT INTO reward_idempotency_keys(idempotency_key, operation, request_hash, resource_id)
SELECT DISTINCT idempotency_key, operation, request_hash, resource_id
FROM reward_idempotency_backfill;

-- Durable transactional outbox for verified educational events (RW2 reliability).
CREATE TABLE reward_event_outbox (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  event_id text NOT NULL UNIQUE CHECK (btrim(event_id) <> ''),
  event_type text NOT NULL CHECK (btrim(event_type) <> ''),
  subject_type text NOT NULL CHECK (subject_type IN ('student','school')),
  subject_id uuid NOT NULL,
  rule_code text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','processed','skipped_disabled','skipped_ineligible','dead_letter')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error text NOT NULL DEFAULT '',
  locked_until timestamptz,
  lease_token text NOT NULL DEFAULT '',
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX reward_event_outbox_pending_idx
  ON reward_event_outbox(status, next_attempt_at, created_at)
  WHERE status IN ('pending', 'processing');

COMMIT;
