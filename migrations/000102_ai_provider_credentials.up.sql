BEGIN;

CREATE TABLE IF NOT EXISTS ai_provider_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('gemini','openrouter','qwen','deepseek','openai')),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
  encrypted_key text NOT NULL,
  key_hint text NOT NULL CHECK (char_length(key_hint) BETWEEN 2 AND 8),
  priority integer NOT NULL DEFAULT 100 CHECK (priority BETWEEN 1 AND 1000),
  enabled boolean NOT NULL DEFAULT true,
  failure_count integer NOT NULL DEFAULT 0 CHECK (failure_count >= 0),
  last_error text NOT NULL DEFAULT '',
  cooldown_until timestamptz,
  -- Claim identity is distinct from admin metadata OCC; only one live lease.
  lease_started_at timestamptz,
  lease_until timestamptz,
  health_generation bigint NOT NULL DEFAULT 0,
  lease_health_generation bigint,
  CHECK ((lease_started_at IS NULL AND lease_until IS NULL AND lease_health_generation IS NULL)
      OR (lease_started_at IS NOT NULL AND lease_until IS NOT NULL AND lease_health_generation IS NOT NULL)),
  last_used_at timestamptz,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_provider_credentials_pick_idx
  ON ai_provider_credentials(provider, priority, created_at)
  WHERE enabled;

CREATE INDEX IF NOT EXISTS ai_provider_credentials_created_by_idx
  ON ai_provider_credentials(created_by)
  WHERE created_by IS NOT NULL;

CREATE TABLE ai_provider_credential_requests (
  id uuid PRIMARY KEY,
  provider text NOT NULL,
  actor_id uuid NOT NULL,
  payload_fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
