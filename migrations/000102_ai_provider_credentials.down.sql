BEGIN;
LOCK TABLE ai_provider_credentials, ai_provider_credential_requests IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM ai_provider_credentials) OR EXISTS (SELECT 1 FROM ai_provider_credential_requests) THEN
    RAISE EXCEPTION 'cannot remove provider credential storage with saved credentials or request history';
  END IF;
END $$;
DROP TABLE ai_provider_credential_requests;
DROP TABLE ai_provider_credentials;
COMMIT;
