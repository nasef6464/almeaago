BEGIN;
LOCK TABLE ai_generation_requests IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM ai_generation_requests) THEN
        RAISE EXCEPTION 'cannot discard AI generation dispatch records; preserve the schema and roll forward';
    END IF;
END;
$$;
DROP TABLE ai_generation_requests;
COMMIT;
