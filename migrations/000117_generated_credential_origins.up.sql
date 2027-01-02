BEGIN;

-- Minimal durable origin record for server-generated student passwords.
-- Idempotent operations expire after 30 days and carry row PII in their
-- result; this record carries none of that (no name, email, phone, or
-- password material) and survives operation expiry so that ack, the
-- delivered-state rotation ban, and reissue of an undelivered password keep
-- working after the operation rows are purged.
--
-- password_changed_at is the users.password_changed_at value observed when
-- the generated password was issued. Any later student/admin password change
-- moves users.password_changed_at away from it, which permanently ends
-- generated-credential rotation for the account.
CREATE TABLE generated_student_credential_origins (
    school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    state text NOT NULL CHECK (state IN ('generated_issued', 'generated_delivered')),
    latest_operation_key text CHECK (
        latest_operation_key IS NULL
        OR latest_operation_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ),
    password_changed_at timestamptz,
    issued_at timestamptz NOT NULL DEFAULT now(),
    delivered_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (school_id, student_id),
    CHECK ((state = 'generated_delivered') = (delivered_at IS NOT NULL))
);

CREATE INDEX generated_student_credential_origins_student_idx
    ON generated_student_credential_origins (student_id);

-- Backfill from operations recorded before this table existed. State comes
-- from the latest generated operation; the password-change baseline comes
-- from the latest operation that actually issued a password (a creating add
-- or a reissue), never from a later linking add.
WITH generated_ops AS (
    SELECT
        scope,
        operation_key,
        created_at,
        updated_at,
        (result ->> 'schoolId')::uuid AS school_id,
        (result ->> 'studentId')::uuid AS student_id,
        result ->> 'credentialState' AS state,
        (scope = 'school_student_password_reissue'
            OR COALESCE((result ->> 'created')::boolean, false)) AS issuing
    FROM idempotent_operations
    WHERE scope IN ('school_student_add', 'school_student_password_reissue')
      AND result ->> 'passwordMode' = 'generated'
      AND result ->> 'credentialState' IN ('generated_issued', 'generated_delivered')
      AND result ->> 'schoolId' ~ '^[0-9a-f-]{36}$'
      AND result ->> 'studentId' ~ '^[0-9a-f-]{36}$'
),
latest_state AS (
    SELECT DISTINCT ON (school_id, student_id)
        school_id, student_id, state, created_at, updated_at
    FROM generated_ops
    ORDER BY school_id, student_id, created_at DESC, operation_key DESC
),
latest_issue AS (
    SELECT DISTINCT ON (school_id, student_id)
        school_id, student_id, operation_key, scope, created_at
    FROM generated_ops
    WHERE issuing
    ORDER BY school_id, student_id, created_at DESC, operation_key DESC
)
INSERT INTO generated_student_credential_origins (
    school_id, student_id, state, latest_operation_key,
    password_changed_at, issued_at, delivered_at
)
SELECT
    ls.school_id,
    ls.student_id,
    ls.state,
    li.operation_key,
    CASE
        WHEN li.scope = 'school_student_password_reissue' THEN li.created_at
        ELSE NULL
    END,
    COALESCE(li.created_at, ls.created_at),
    CASE WHEN ls.state = 'generated_delivered' THEN ls.updated_at END
FROM latest_state ls
LEFT JOIN latest_issue li
  ON li.school_id = ls.school_id AND li.student_id = ls.student_id
WHERE EXISTS (SELECT 1 FROM schools s WHERE s.id = ls.school_id)
  AND EXISTS (SELECT 1 FROM users u WHERE u.id = ls.student_id)
ON CONFLICT (school_id, student_id) DO NOTHING;

-- Completed guardian weekly-report operations must not retain the report
-- bodies in their snapshot; the stored result is all a replay needs.
UPDATE idempotent_operations
SET snapshot = '{}'::jsonb
WHERE scope = 'parent_weekly_report_manual'
  AND status = 'completed'
  AND snapshot <> '{}'::jsonb;

COMMIT;
