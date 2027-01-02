BEGIN;

-- Rolling back drops the durable credential-origin records. Generated
-- passwords whose operations already expired lose their ack/reissue state,
-- so roll back only with Noor imports paused. Wiped guardian snapshots are
-- not restored.
DROP TABLE IF EXISTS generated_student_credential_origins;

COMMIT;
