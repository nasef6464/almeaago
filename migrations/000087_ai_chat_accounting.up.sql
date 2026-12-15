BEGIN;
ALTER TABLE ai_interactions
  DROP CONSTRAINT IF EXISTS ai_interactions_capability_check,
  ADD CONSTRAINT ai_interactions_capability_check
    CHECK (capability IN ('question_tutor','provider_health','admin_status','admin_copilot','tutor_chat','assessment_generator')),
  DROP CONSTRAINT IF EXISTS ai_interactions_status_check,
  ADD CONSTRAINT ai_interactions_status_check
    CHECK (status IN ('success','fallback','error','pending')),
  ADD COLUMN IF NOT EXISTS school_id uuid REFERENCES schools(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS idempotency_key text NOT NULL DEFAULT '' CHECK (char_length(idempotency_key) <= 128),
  ADD COLUMN IF NOT EXISTS response_text text NOT NULL DEFAULT '' CHECK (char_length(response_text) <= 4000);
CREATE UNIQUE INDEX IF NOT EXISTS ai_interactions_idempotency_idx
  ON ai_interactions (COALESCE(user_id,'00000000-0000-0000-0000-000000000000'::uuid), idempotency_key)
  WHERE idempotency_key <> '';
CREATE INDEX IF NOT EXISTS ai_interactions_school_recent_idx
  ON ai_interactions (school_id, created_at DESC, id DESC)
  WHERE school_id IS NOT NULL;
ALTER TABLE ai_usage_daily
  DROP CONSTRAINT IF EXISTS ai_usage_daily_scope_type_check,
  ADD CONSTRAINT ai_usage_daily_scope_type_check
    CHECK (scope_type IN ('global','user','capability','school'));
COMMIT;
