-- Historical synthetic records in an isolated disposable database only.
BEGIN;
DO $$
BEGIN
 IF current_database() NOT IN ('qf_factory_isolated','almeaa_parent_pagination_test') THEN
  RAISE EXCEPTION 'RW4 fixture requires a disposable database';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM reward_runtime_settings WHERE key='new_grants_enabled' AND bool_value=false) THEN
  RAISE EXCEPTION 'RW4 fixture requires grants disabled';
 END IF;
END $$;
INSERT INTO users(id,email,name,password_hash,status) VALUES
 ('018f0000-0000-7000-8000-000000000445','rw4-fixture@example.invalid','RW4 fixture','disabled-fixture','disabled');
INSERT INTO reward_accounts(id,subject_type,user_id,ap_available,ap_reserved)
 VALUES ('018f0000-0000-7000-8000-000000000444','user','018f0000-0000-7000-8000-000000000445',9,15);
INSERT INTO reward_ledger_entries(account_id,currency,entry_type,amount,signed_delta,source_event_type,source_event_id,idempotency_key)
 VALUES ('018f0000-0000-7000-8000-000000000444','ap','adjustment',24,24,'fixture','rw4-fixture','rw4-fixture-adjustment');
WITH reserve AS (
 INSERT INTO reward_ledger_entries(account_id,currency,entry_type,amount,signed_delta,source_event_type,source_event_id,idempotency_key)
 VALUES ('018f0000-0000-7000-8000-000000000444','ap','reserve',15,-15,'fixture','rw4-fixture','rw4-fixture-reserve')
 RETURNING id
)
INSERT INTO reward_redemptions(account_id,ap_amount,status,idempotency_key,target_kind,target_id,reserve_entry_id)
 SELECT '018f0000-0000-7000-8000-000000000444',15,'reserved','rw4-fixture-redemption','fixture','rw4-private-target',id FROM reserve;
COMMIT;
