-- Synthetic historical reservations for read-only pagination. Never production.
BEGIN;
DO $$
DECLARE
 fixture_account constant uuid:='018f0000-0000-7000-8000-000000000444';
 fixture_user constant uuid:='018f0000-0000-7000-8000-000000000445';
 existing integer;
 reserve_id uuid;
 n integer;
BEGIN
 IF current_database() NOT IN ('qf_factory_isolated','almeaa_parent_pagination_test') THEN
  RAISE EXCEPTION 'RW4 pagination fixture requires a disposable database';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM reward_runtime_settings WHERE key='new_grants_enabled' AND bool_value=false) THEN
  RAISE EXCEPTION 'RW4 pagination fixture requires grants disabled';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM reward_accounts a JOIN users u ON u.id=a.user_id WHERE a.id=fixture_account AND u.id=fixture_user AND u.email='rw4-fixture@example.invalid' AND u.status='disabled') THEN
  RAISE EXCEPTION 'RW4 pagination fixture account not verified';
 END IF;
 PERFORM 1 FROM reward_accounts WHERE id=fixture_account FOR UPDATE;
 SELECT count(*) INTO existing FROM reward_redemptions WHERE account_id=fixture_account AND idempotency_key LIKE 'rw4-pagination-redemption-%';
 IF existing=20 AND EXISTS (SELECT 1 FROM reward_accounts WHERE id=fixture_account AND ap_available=9 AND ap_reserved=35)
 AND (SELECT COALESCE(sum(ap_amount),0) FROM reward_redemptions WHERE account_id=fixture_account AND status='reserved')=35
 AND (SELECT COALESCE(sum(signed_delta),0) FROM reward_ledger_entries WHERE account_id=fixture_account AND currency='ap')=9 THEN
  RETURN;
 END IF;
 IF existing<>0 OR NOT EXISTS (SELECT 1 FROM reward_accounts WHERE id=fixture_account AND ap_available=9 AND ap_reserved=15 AND ap_spent=0) THEN
  RAISE EXCEPTION 'RW4 pagination fixture unexpected balance or partial records';
 END IF;
 INSERT INTO reward_ledger_entries(account_id,currency,entry_type,amount,signed_delta,source_event_type,source_event_id,idempotency_key,created_at)
 VALUES (fixture_account,'ap','adjustment',20,20,'fixture','rw4-pagination','rw4-pagination-adjustment','2020-01-01T00:00:00Z');
 FOR n IN 1..20 LOOP
  INSERT INTO reward_ledger_entries(account_id,currency,entry_type,amount,signed_delta,source_event_type,source_event_id,idempotency_key,created_at)
  VALUES (fixture_account,'ap','reserve',1,-1,'fixture','rw4-pagination-'||n,'rw4-pagination-reserve-'||n,'2020-01-02T00:00:00.123456Z')
  RETURNING id INTO reserve_id;
  INSERT INTO reward_redemptions(account_id,ap_amount,status,idempotency_key,target_kind,target_id,reserve_entry_id,created_at,updated_at)
  VALUES(fixture_account,1,'reserved','rw4-pagination-redemption-'||n,'fixture','rw4-private-target-'||n,reserve_id,'2020-01-02T00:00:00.123456Z','2020-01-02T00:00:00.123456Z');
 END LOOP;
 UPDATE reward_accounts SET ap_reserved=ap_reserved+20 WHERE id=fixture_account;
 IF (SELECT COALESCE(sum(ap_amount),0) FROM reward_redemptions WHERE account_id=fixture_account AND status='reserved')<>35
 OR (SELECT COALESCE(sum(signed_delta),0) FROM reward_ledger_entries WHERE account_id=fixture_account AND currency='ap')<>9 THEN
  RAISE EXCEPTION 'RW4 pagination fixture invariant mismatch';
 END IF;
END $$;
COMMIT;
