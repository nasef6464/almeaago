BEGIN;

CREATE TABLE reward_accounts (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  subject_type text NOT NULL CHECK (subject_type IN ('user','school')),
  user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  school_id uuid REFERENCES schools(id) ON DELETE RESTRICT,
  xp_balance bigint NOT NULL DEFAULT 0 CHECK (xp_balance >= 0),
  ap_available bigint NOT NULL DEFAULT 0 CHECK (ap_available >= 0),
  ap_pending bigint NOT NULL DEFAULT 0 CHECK (ap_pending >= 0),
  ap_reserved bigint NOT NULL DEFAULT 0 CHECK (ap_reserved >= 0),
  ap_spent bigint NOT NULL DEFAULT 0 CHECK (ap_spent >= 0),
  ap_expired bigint NOT NULL DEFAULT 0 CHECK (ap_expired >= 0),
  ap_reversed bigint NOT NULL DEFAULT 0 CHECK (ap_reversed >= 0),
  level_code text NOT NULL DEFAULT 'bronze' CHECK (level_code IN ('bronze','silver','gold','platinum','diamond','elite')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reward_accounts_subject_shape CHECK (
    (subject_type = 'user' AND user_id IS NOT NULL AND school_id IS NULL)
    OR (subject_type = 'school' AND school_id IS NOT NULL AND user_id IS NULL)
  )
);

CREATE UNIQUE INDEX reward_accounts_user_unique_idx
  ON reward_accounts(user_id)
  WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX reward_accounts_school_unique_idx
  ON reward_accounts(school_id)
  WHERE school_id IS NOT NULL;

CREATE TABLE reward_campaigns (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
  title text NOT NULL CHECK (btrim(title) <> ''),
  scope_type text NOT NULL DEFAULT 'platform' CHECK (scope_type IN ('platform','school','path','subject')),
  school_id uuid REFERENCES schools(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','paused','ended')),
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reward_campaigns_school_shape CHECK (
    (scope_type = 'school' AND school_id IS NOT NULL)
    OR (scope_type <> 'school')
  )
);

CREATE TABLE reward_budgets (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  campaign_id uuid NOT NULL REFERENCES reward_campaigns(id) ON DELETE CASCADE,
  funding_source text NOT NULL DEFAULT 'platform' CHECK (funding_source IN ('platform','school','promo')),
  school_id uuid REFERENCES schools(id) ON DELETE RESTRICT,
  ap_cap bigint NOT NULL CHECK (ap_cap >= 0),
  ap_reserved bigint NOT NULL DEFAULT 0 CHECK (ap_reserved >= 0),
  ap_spent bigint NOT NULL DEFAULT 0 CHECK (ap_spent >= 0),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reward_budgets_cap_check CHECK (ap_reserved + ap_spent <= ap_cap)
);

CREATE INDEX reward_budgets_campaign_idx ON reward_budgets(campaign_id, funding_source);

CREATE TABLE reward_rules (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  code text NOT NULL CHECK (btrim(code) <> ''),
  version integer NOT NULL CHECK (version > 0),
  campaign_id uuid REFERENCES reward_campaigns(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (btrim(event_type) <> ''),
  xp_amount integer NOT NULL DEFAULT 0 CHECK (xp_amount >= 0),
  ap_amount integer NOT NULL DEFAULT 0 CHECK (ap_amount >= 0),
  per_user_limit integer CHECK (per_user_limit IS NULL OR per_user_limit > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  conditions jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(code, version)
);

CREATE INDEX reward_rules_active_event_idx
  ON reward_rules(event_type, status, version DESC)
  WHERE status = 'active';

CREATE TABLE reward_ledger_entries (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id uuid NOT NULL REFERENCES reward_accounts(id) ON DELETE RESTRICT,
  currency text NOT NULL CHECK (currency IN ('xp','ap')),
  entry_type text NOT NULL CHECK (entry_type IN ('grant','reserve','release','spend','expire','reversal','adjustment')),
  amount bigint NOT NULL CHECK (amount > 0),
  signed_delta bigint NOT NULL CHECK (signed_delta <> 0),
  funding_source text NOT NULL DEFAULT 'platform' CHECK (funding_source IN ('platform','school','promo','education')),
  campaign_id uuid REFERENCES reward_campaigns(id) ON DELETE RESTRICT,
  budget_id uuid REFERENCES reward_budgets(id) ON DELETE RESTRICT,
  rule_id uuid REFERENCES reward_rules(id) ON DELETE RESTRICT,
  rule_version integer,
  source_event_type text NOT NULL CHECK (btrim(source_event_type) <> ''),
  source_event_id text NOT NULL CHECK (btrim(source_event_id) <> ''),
  idempotency_key text NOT NULL UNIQUE CHECK (btrim(idempotency_key) <> ''),
  reference_entry_id uuid REFERENCES reward_ledger_entries(id) ON DELETE RESTRICT,
  reason text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX reward_ledger_account_created_idx
  ON reward_ledger_entries(account_id, created_at DESC, id DESC);

CREATE INDEX reward_ledger_rule_account_idx
  ON reward_ledger_entries(rule_id, account_id)
  WHERE rule_id IS NOT NULL;

CREATE UNIQUE INDEX reward_ledger_reversal_ref_unique_idx
  ON reward_ledger_entries(reference_entry_id)
  WHERE entry_type = 'reversal' AND reference_entry_id IS NOT NULL;

CREATE OR REPLACE FUNCTION prevent_reward_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'reward_ledger_entries is append-only; % is not permitted', TG_OP;
END;
$$;

CREATE TRIGGER reward_ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON reward_ledger_entries
  FOR EACH ROW
  EXECUTE FUNCTION prevent_reward_ledger_mutation();

CREATE TABLE reward_redemptions (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id uuid NOT NULL REFERENCES reward_accounts(id) ON DELETE RESTRICT,
  ap_amount bigint NOT NULL CHECK (ap_amount > 0),
  status text NOT NULL CHECK (status IN ('reserved','fulfilled','released','failed')),
  idempotency_key text NOT NULL UNIQUE CHECK (btrim(idempotency_key) <> ''),
  target_kind text NOT NULL CHECK (btrim(target_kind) <> ''),
  target_id text NOT NULL CHECK (btrim(target_id) <> ''),
  reserve_entry_id uuid REFERENCES reward_ledger_entries(id) ON DELETE RESTRICT,
  finalize_entry_id uuid REFERENCES reward_ledger_entries(id) ON DELETE RESTRICT,
  failure_reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX reward_redemptions_account_status_idx
  ON reward_redemptions(account_id, status, created_at DESC);

COMMIT;
