BEGIN;
DELETE FROM ai_usage_daily WHERE scope_type='school';
ALTER TABLE ai_usage_daily
  DROP CONSTRAINT IF EXISTS ai_usage_daily_scope_type_check,
  ADD CONSTRAINT ai_usage_daily_scope_type_check
    CHECK (scope_type IN ('global','user','capability'));
DROP INDEX IF EXISTS ai_interactions_school_recent_idx;
DROP INDEX IF EXISTS ai_interactions_idempotency_idx;
DELETE FROM ai_interactions WHERE capability IN ('tutor_chat','assessment_generator') OR status='pending';
ALTER TABLE ai_interactions
  DROP COLUMN IF EXISTS response_text,
  DROP COLUMN IF EXISTS idempotency_key,
  DROP COLUMN IF EXISTS school_id,
  DROP CONSTRAINT IF EXISTS ai_interactions_status_check,
  ADD CONSTRAINT ai_interactions_status_check CHECK (status IN ('success','fallback','error')),
  DROP CONSTRAINT IF EXISTS ai_interactions_capability_check,
  ADD CONSTRAINT ai_interactions_capability_check
    CHECK (capability IN ('question_tutor','provider_health','admin_status','admin_copilot'));
COMMIT;
