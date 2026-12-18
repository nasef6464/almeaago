package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"

	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func (r *Repository) RecordEventGrant(ctx context.Context, in rewardsapp.GrantEventInput) (rewardsapp.GrantEventResult, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	defer tx.Rollback(ctx)

	acct, reqHash, legacyKey, err := prepareEventGrantTx(ctx, tx, in)
	if err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	existing, err := loadExistingGrantEntriesTx(ctx, tx, in.IdempotencyKey, acct.ID, reqHash)
	if err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	if len(existing) > 0 {
		if legacyKey {
			if err := bindVerifiedLegacyKeyTx(ctx, tx, in.IdempotencyKey, reqHash); err != nil {
				return rewardsapp.GrantEventResult{}, err
			}
		}
		if err := tx.Commit(ctx); err != nil {
			return rewardsapp.GrantEventResult{}, err
		}
		return rewardsapp.GrantEventResult{Account: acct, Entries: existing, Deduplicated: true}, nil
	}
	if legacyKey {
		return rewardsapp.GrantEventResult{}, rewards.ErrIdempotencyMismatch
	}

	if err := ensureGrantsEnabledTx(ctx, tx); err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	rule, err := loadActiveGrantRuleTx(ctx, tx, in)
	if err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	if err := enforceGrantPerUserLimitTx(ctx, tx, rule, acct.ID); err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	budgetID, fundingSource, err := reserveGrantBudgetTx(ctx, tx, in, rule)
	if err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	metaBytes, err := grantMetadataJSON(in.Metadata)
	if err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	entries, err := insertGrantLedgerEntriesTx(ctx, tx, in, &acct, rule, fundingSource, budgetID, metaBytes, reqHash)
	if err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	if err := updateGrantAccountTx(ctx, tx, &acct); err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	if err := unlockGrantAchievementsTx(ctx, tx, in, acct, rule); err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	return rewardsapp.GrantEventResult{Account: acct, Entries: entries, Deduplicated: false}, nil
}

// prepareEventGrantTx takes the idempotency lock, locks the target account, and
// registers the request hash and key before prior entries are inspected.
func prepareEventGrantTx(ctx context.Context, tx pgx.Tx, in rewardsapp.GrantEventInput) (rewards.Account, string, bool, error) {
	if err := acquireIdempotencyLockTx(ctx, tx, "grant:"+in.IdempotencyKey); err != nil {
		return rewards.Account{}, "", false, err
	}

	// Lock target account first so idempotency checks also verify account binding.
	acct, err := ensureAccountTx(ctx, tx, in.SubjectType, in.SubjectID)
	if err != nil {
		return rewards.Account{}, "", false, err
	}
	reqHash := computeRequestHash(
		"grant", in.SubjectType, in.SubjectID, in.RuleCode, in.RuleVersion,
		strings.TrimSpace(in.BudgetID), in.SourceEvent, in.SourceEventID,
	)

	legacyKey, err := ensureIdempotencyKeyTx(ctx, tx, in.IdempotencyKey, "grant", reqHash, acct.ID)
	if err != nil {
		return rewards.Account{}, "", false, err
	}
	return acct, reqHash, legacyKey, nil
}

// loadExistingGrantEntriesTx reads the exact base key and its xp/ap aliases.
// Any replay whose entry type, account, or payload hash differs fails closed.
func loadExistingGrantEntriesTx(ctx context.Context, tx pgx.Tx, idempotencyKey, accountID, reqHash string) ([]rewards.LedgerEntry, error) {
	rows, err := tx.Query(ctx, `
SELECT id::text, account_id::text, currency, entry_type, amount, signed_delta,
       funding_source, COALESCE(campaign_id::text,''), COALESCE(budget_id::text,''),
       COALESCE(rule_id::text,''), rule_version, source_event_type, source_event_id,
       idempotency_key, COALESCE(reference_entry_id::text,''), reason, metadata,
       COALESCE(created_by::text,''), created_at, request_hash
FROM reward_ledger_entries
WHERE idempotency_key IN ($1, $1 || ':xp', $1 || ':ap')
ORDER BY created_at ASC, id ASC
`, idempotencyKey)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	existing := make([]rewards.LedgerEntry, 0, 2)
	var existingHash string
	for rows.Next() {
		var e rewards.LedgerEntry
		var metaRaw []byte
		if scanErr := rows.Scan(
			&e.ID, &e.AccountID, &e.Currency, &e.EntryType, &e.Amount, &e.SignedDelta,
			&e.FundingSource, &e.CampaignID, &e.BudgetID, &e.RuleID, &e.RuleVersion,
			&e.SourceEventType, &e.SourceEventID, &e.IdempotencyKey, &e.ReferenceEntryID,
			&e.Reason, &metaRaw, &e.CreatedBy, &e.CreatedAt, &existingHash,
		); scanErr != nil {
			return nil, mapError(scanErr)
		}
		if len(metaRaw) > 0 {
			_ = json.Unmarshal(metaRaw, &e.Metadata)
		}
		// A legacy grant without its original request hash cannot safely prove
		// whether version/budget were explicitly requested. Fail closed.
		if e.EntryType != rewards.EntryGrant || e.AccountID != accountID || existingHash != reqHash {
			return nil, rewards.ErrIdempotencyMismatch
		}
		existing = append(existing, e)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return existing, nil
}

// ensureGrantsEnabledTx enforces the authoritative PostgreSQL kill switch at
// the transactional grant boundary.
func ensureGrantsEnabledTx(ctx context.Context, tx pgx.Tx) error {
	var grantsEnabled bool
	if err := tx.QueryRow(ctx, `
SELECT bool_value FROM reward_runtime_settings WHERE key = 'new_grants_enabled' FOR SHARE
`).Scan(&grantsEnabled); err != nil {
		return mapError(err)
	}
	if !grantsEnabled {
		return rewards.ErrKillSwitchActive
	}
	return nil
}

// loadActiveGrantRuleTx loads the active rule version and verifies its campaign
// status, event type, and school scope before any balance is changed.
func loadActiveGrantRuleTx(ctx context.Context, tx pgx.Tx, in rewardsapp.GrantEventInput) (rewards.Rule, error) {
	var rule rewards.Rule
	var condRaw []byte
	var campaignStatus string
	var campaignSchoolID string
	err := tx.QueryRow(ctx, `
SELECT r.id::text, r.code, r.version, COALESCE(r.campaign_id::text,''), r.event_type,
       r.xp_amount, r.ap_amount, r.per_user_limit, r.status, r.conditions,
       COALESCE(c.status, 'active'), COALESCE(c.school_id::text,'')
FROM reward_rules r
LEFT JOIN reward_campaigns c ON c.id = r.campaign_id
WHERE r.code = $1
  AND ($2 = 0 OR r.version = $2)
  AND r.status = 'active'
ORDER BY r.version DESC
LIMIT 1
`, in.RuleCode, in.RuleVersion).Scan(
		&rule.ID, &rule.Code, &rule.Version, &rule.CampaignID, &rule.EventType,
		&rule.XPAmount, &rule.APAmount, &rule.PerUserLimit, &rule.Status, &condRaw,
		&campaignStatus, &campaignSchoolID,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return rewards.Rule{}, rewards.ErrRuleInactive
		}
		return rewards.Rule{}, err
	}
	if campaignStatus != string(rewards.CampaignActive) {
		return rewards.Rule{}, rewards.ErrRuleInactive
	}
	if rule.EventType != "" && rule.EventType != in.SourceEvent {
		return rewards.Rule{}, rewards.ErrRuleInactive
	}
	if campaignSchoolID != "" {
		if err := verifySchoolScopeTx(ctx, tx, campaignSchoolID, in.SubjectType, in.SubjectID); err != nil {
			return rewards.Rule{}, err
		}
	}
	return rule, nil
}

// enforceGrantPerUserLimitTx counts distinct source events already granted for
// this account and rule, matching the per-user limit when one is configured.
func enforceGrantPerUserLimitTx(ctx context.Context, tx pgx.Tx, rule rewards.Rule, accountID string) error {
	if rule.PerUserLimit == nil {
		return nil
	}
	var priorCount int
	if err := tx.QueryRow(ctx, `
SELECT COUNT(DISTINCT source_event_id)
FROM reward_ledger_entries
WHERE rule_id = $1::uuid AND account_id = $2::uuid AND entry_type = 'grant'
`, rule.ID, accountID).Scan(&priorCount); err != nil {
		return err
	}
	if priorCount >= *rule.PerUserLimit {
		return rewards.ErrPerUserLimitReached
	}
	return nil
}

// reserveGrantBudgetTx locks and charges the AP budget when the rule grants AP,
// returning the budget ID and funding source to stamp on the ledger entries.
func reserveGrantBudgetTx(ctx context.Context, tx pgx.Tx, in rewardsapp.GrantEventInput, rule rewards.Rule) (string, rewards.FundingSource, error) {
	budgetID := strings.TrimSpace(in.BudgetID)
	fundingSource := rewards.FundingEducation
	if rule.APAmount <= 0 {
		return budgetID, fundingSource, nil
	}
	var budget rewards.Budget
	var budgetQuery string
	var arg any
	if budgetID != "" {
		budgetQuery = `
SELECT id::text, campaign_id::text, funding_source, COALESCE(school_id::text,''), ap_cap, ap_reserved, ap_spent, revision
FROM reward_budgets
WHERE id = $1::uuid
FOR UPDATE
`
		arg = budgetID
	} else if rule.CampaignID != "" {
		budgetQuery = `
SELECT id::text, campaign_id::text, funding_source, COALESCE(school_id::text,''), ap_cap, ap_reserved, ap_spent, revision
FROM reward_budgets
WHERE campaign_id = $1::uuid
ORDER BY created_at ASC
LIMIT 1
FOR UPDATE
`
		arg = rule.CampaignID
	} else {
		return "", "", rewards.ErrBudgetExhausted
	}
	err := tx.QueryRow(ctx, budgetQuery, arg).Scan(
		&budget.ID, &budget.CampaignID, &budget.FundingSource, &budget.SchoolID,
		&budget.APCap, &budget.APReserved, &budget.APSpent, &budget.Revision,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", "", rewards.ErrBudgetExhausted
		}
		return "", "", err
	}
	// Enforce school budget isolation for both school and user accounts
	if budget.SchoolID != "" {
		if err := verifySchoolScopeTx(ctx, tx, budget.SchoolID, in.SubjectType, in.SubjectID); err != nil {
			return "", "", err
		}
	}
	if budget.APReserved+budget.APSpent+int64(rule.APAmount) > budget.APCap {
		return "", "", rewards.ErrBudgetExhausted
	}
	if _, err := tx.Exec(ctx, `
UPDATE reward_budgets
SET ap_spent = ap_spent + $2, revision = revision + 1, updated_at = now()
WHERE id = $1::uuid
`, budget.ID, int64(rule.APAmount)); err != nil {
		return "", "", mapError(err)
	}
	return budget.ID, budget.FundingSource, nil
}

func grantMetadataJSON(metadata map[string]any) ([]byte, error) {
	metaBytes, err := json.Marshal(metadata)
	if err != nil {
		return nil, err
	}
	if len(metaBytes) == 0 || string(metaBytes) == "null" {
		metaBytes = []byte("{}")
	}
	return metaBytes, nil
}

// insertGrantLedgerEntriesTx writes the XP and AP ledger rows in rule order and
// reflects their deltas on the in-memory account returned to the caller.
func insertGrantLedgerEntriesTx(ctx context.Context, tx pgx.Tx, in rewardsapp.GrantEventInput, acct *rewards.Account, rule rewards.Rule, fundingSource rewards.FundingSource, budgetID string, metaBytes []byte, reqHash string) ([]rewards.LedgerEntry, error) {
	entries := make([]rewards.LedgerEntry, 0, 2)
	if rule.XPAmount > 0 {
		e, err := scanLedgerEntry(tx.QueryRow(ctx, `
INSERT INTO reward_ledger_entries(
  account_id, currency, entry_type, amount, signed_delta, funding_source,
  campaign_id, budget_id, rule_id, rule_version, source_event_type, source_event_id,
  idempotency_key, reason, metadata, created_by, request_hash
)
VALUES($1::uuid,'xp','grant',$2,$2,$3,$4::uuid,$5::uuid,$6::uuid,$7,$8,$9,$10,$11,$12::jsonb,$13::uuid,$14)
RETURNING id::text, account_id::text, currency, entry_type, amount, signed_delta,
          funding_source, COALESCE(campaign_id::text,''), COALESCE(budget_id::text,''),
          COALESCE(rule_id::text,''), rule_version, source_event_type, source_event_id,
          idempotency_key, COALESCE(reference_entry_id::text,''), reason, metadata,
          COALESCE(created_by::text,''), created_at
`, acct.ID, int64(rule.XPAmount), fundingSource, nullUUID(rule.CampaignID), nullUUID(budgetID),
			rule.ID, rule.Version, in.SourceEvent, in.SourceEventID, in.IdempotencyKey+":xp",
			in.Reason, metaBytes, nullUUID(in.ActorUserID), reqHash))
		if err != nil {
			return nil, err
		}
		entries = append(entries, e)
		acct.XPBalance += int64(rule.XPAmount)
		acct.LevelCode = rewards.LevelForXP(acct.XPBalance)
	}

	if rule.APAmount > 0 {
		e, err := scanLedgerEntry(tx.QueryRow(ctx, `
INSERT INTO reward_ledger_entries(
  account_id, currency, entry_type, amount, signed_delta, funding_source,
  campaign_id, budget_id, rule_id, rule_version, source_event_type, source_event_id,
  idempotency_key, reason, metadata, created_by, request_hash
)
VALUES($1::uuid,'ap','grant',$2,$2,$3,$4::uuid,$5::uuid,$6::uuid,$7,$8,$9,$10,$11,$12::jsonb,$13::uuid,$14)
RETURNING id::text, account_id::text, currency, entry_type, amount, signed_delta,
          funding_source, COALESCE(campaign_id::text,''), COALESCE(budget_id::text,''),
          COALESCE(rule_id::text,''), rule_version, source_event_type, source_event_id,
          idempotency_key, COALESCE(reference_entry_id::text,''), reason, metadata,
          COALESCE(created_by::text,''), created_at
`, acct.ID, int64(rule.APAmount), fundingSource, nullUUID(rule.CampaignID), nullUUID(budgetID),
			rule.ID, rule.Version, in.SourceEvent, in.SourceEventID, in.IdempotencyKey+":ap",
			in.Reason, metaBytes, nullUUID(in.ActorUserID), reqHash))
		if err != nil {
			return nil, err
		}
		entries = append(entries, e)
		acct.APAvailable += int64(rule.APAmount)
	}

	return entries, nil
}

func updateGrantAccountTx(ctx context.Context, tx pgx.Tx, acct *rewards.Account) error {
	if err := tx.QueryRow(ctx, `
UPDATE reward_accounts
SET xp_balance = $2, ap_available = $3, level_code = $4, updated_at = now()
WHERE id = $1::uuid
RETURNING updated_at
`, acct.ID, acct.XPBalance, acct.APAvailable, acct.LevelCode).Scan(&acct.UpdatedAt); err != nil {
		return mapError(err)
	}
	return nil
}

// unlockGrantAchievementsTx atomically unlocks eligible achievement badges
// inside the grant transaction for user accounts only.
func unlockGrantAchievementsTx(ctx context.Context, tx pgx.Tx, in rewardsapp.GrantEventInput, acct rewards.Account, rule rewards.Rule) error {
	if in.SubjectType != rewards.SubjectUser {
		return nil
	}
	if _, err := tx.Exec(ctx, `
INSERT INTO reward_student_achievements (account_id, achievement_id, source_event_id)
SELECT $1::uuid, d.id, $4
FROM reward_achievement_definitions d
WHERE d.status = 'active'
  AND (
    (d.rule_code IS NOT NULL AND d.rule_code = $2 AND $3 >= d.min_xp)
    OR (d.rule_code IS NULL AND $3 >= d.min_xp)
  )
ON CONFLICT (account_id, achievement_id) DO NOTHING
`, acct.ID, rule.Code, acct.XPBalance, in.SourceEventID); err != nil {
		return mapError(err)
	}
	return nil
}
