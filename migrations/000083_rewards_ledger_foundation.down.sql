BEGIN;

DROP TABLE IF EXISTS reward_redemptions;
DROP TRIGGER IF EXISTS reward_ledger_entries_append_only ON reward_ledger_entries;
DROP FUNCTION IF EXISTS prevent_reward_ledger_mutation();
DROP TABLE IF EXISTS reward_ledger_entries;
DROP TABLE IF EXISTS reward_rules;
DROP TABLE IF EXISTS reward_budgets;
DROP TABLE IF EXISTS reward_campaigns;
DROP TABLE IF EXISTS reward_accounts;

COMMIT;
