BEGIN;
CREATE TABLE ai_generation_requests (
    actor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_key text NOT NULL CHECK (length(request_key) BETWEEN 1 AND 100),
    fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
    -- Retention may remove an expired audit row; the dispatch tombstone remains.
    interaction_id uuid REFERENCES ai_interactions(id) ON DELETE SET NULL,
    day_key date NOT NULL,
    status text NOT NULL CHECK (status IN ('dispatched','completed','invalid_output','uncertain','not_dispatched')),
    result jsonb CHECK (result IS NULL OR (jsonb_typeof(result)='object' AND octet_length(result::text) <= 131072)),
    result_expires_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(actor_id, request_key),
    CHECK ((status = 'completed') = (result_expires_at IS NOT NULL)),
    CHECK (result IS NULL OR status = 'completed')
);
CREATE INDEX ai_generation_requests_fingerprint_idx
    ON ai_generation_requests(actor_id, fingerprint, created_at DESC);
CREATE INDEX ai_generation_requests_expiry_idx
    ON ai_generation_requests(result_expires_at) WHERE result IS NOT NULL;
COMMIT;
