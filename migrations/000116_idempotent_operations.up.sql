BEGIN;

-- Durable server-side idempotency for manual operations whose response can
-- be lost after a partial effect (parent weekly-report parts, Noor student
-- creation). The client supplies a stable operation UUID per user intent;
-- the server stores the request fingerprint, an immutable snapshot needed
-- to resume, and the final result. Secrets are never stored here: a
-- generated student password exists only in the single creating response,
-- and this table records only its credential state.
CREATE TABLE idempotent_operations (
    scope text NOT NULL CHECK (scope ~ '^[a-z][a-z0-9_]{2,63}$'),
    actor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    operation_key text NOT NULL CHECK (
        operation_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ),
    request_fingerprint text NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
    status text NOT NULL DEFAULT 'in_progress'
        CHECK (status IN ('in_progress', 'completed')),
    snapshot jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (
        jsonb_typeof(snapshot) = 'object'
        AND octet_length(snapshot::text) <= 1048576
    ),
    result jsonb CHECK (
        result IS NULL
        OR (jsonb_typeof(result) = 'object' AND octet_length(result::text) <= 65536)
    ),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
    PRIMARY KEY (scope, actor_id, operation_key),
    CHECK ((status = 'completed') = (result IS NOT NULL))
);

CREATE INDEX idempotent_operations_expires_idx
    ON idempotent_operations (expires_at);

-- Noor credential-state lookup by student (reissue eligibility / undelivered
-- detection on re-import) without scanning every operation.
CREATE INDEX idempotent_operations_student_idx
    ON idempotent_operations ((result ->> 'studentId'), created_at DESC)
    WHERE result ? 'studentId';

COMMIT;
