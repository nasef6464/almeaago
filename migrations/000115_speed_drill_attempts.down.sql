BEGIN;
-- Attempts are the one-shot record that keeps the daily key from becoming
-- an oracle; discarding them on rollback would silently re-open re-grading.
-- Roll the application back first and retain the schema while rows exist.
LOCK TABLE speed_drill_attempts IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM speed_drill_attempts) THEN
        RAISE EXCEPTION 'speed drill attempts exist; retain the schema and roll back the application';
    END IF;
END;
$$;
DROP TABLE speed_drill_attempts;
COMMIT;
