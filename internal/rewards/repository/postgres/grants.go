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

	if err := acquireIdempotencyLockTx(ctx, tx, "grant:"+in.IdempotencyKey); err != nil {
		return rewardsapp.GrantEventResult{}, err
	}

	// Lock target account first so idempotency checks also verify account binding.
	acct, err := ensureAccountTx(ctx, tx, in.SubjectType, in.SubjectID)
	if err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	reqHash := computeRequestHash(
		"grant", in.SubjectType, in.SubjectID, in.RuleCode, in.RuleVersion,
		strings.TrimSpace(in.BudgetID), in.SourceEvent, in.SourceEventID,
	)

	legacyKey, err := ensureIdempotencyKeyTx(ctx, tx, in.IdempotencyKey, "grant", reqHash, acct.ID)
	if err != nil {
		return rewardsapp.GrantEventResult{}, err
	}

	// 1. Idempotency check (exact base key or xp/ap derived keys) with account & payload binding
	rows, err := tx.Query(ctx, `
SELECT id::text, account_id::text, currency, entry_type, amount, signed_delta,
       funding_source, COALESCE(campaign_id::text,''), COALESCE(budget_id::text,''),
       COALESCE(rule_id::text,''), rule_version, source_event_type, source_event_id,
       idempotency_key, COALESCE(reference_entry_id::text,''), reason, metadata,
       COALESCE(created_by::text,''), created_at, request_hash
FROM reward_ledger_entries
WHERE idempotency_key IN ($1, $1 || ':xp', $1 || ':ap')
ORDER BY created_at ASC, id ASC
`, in.IdempotencyKey)
	if err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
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
			rows.Close()
			return rewardsapp.GrantEventResult{}, mapError(scanErr)
		}
		if len(metaRaw) > 0 {
			_ = json.Unmarshal(metaRaw, &e.Metadata)
		}
		// A legacy grant without its original request hash cannot safely prove
		// whether version/budget were explicitly requested. Fail closed.
		if e.EntryType != rewards.EntryGrant || e.AccountID != acct.ID || existingHash != reqHash {
			rows.Close()
			return rewardsapp.GrantEventResult{}, rewards.ErrIdempotencyMismatch
		}
		existing = append(existing, e)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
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

	// 2. Enforce authoritative PostgreSQL kill switch at the transactional grant boundary
	var grantsEnabled bool
	if err := tx.QueryRow(ctx, `
SELECT bool_value FROM reward_runtime_settings WHERE key = 'new_grants_enabled' FOR SHARE
`).Scan(&grantsEnabled); err != nil {
		return rewardsapp.GrantEventResult{}, mapError(err)
	}
	if !grantsEnabled {
		return rewardsapp.GrantEventResult{}, rewards.ErrKillSwitchActive
	}

	// 3. Load matching rule
	var rule rewards.Rule
	var condRaw []byte
	var campaignStatus string
	var campaignSchoolID string
	err = tx.QueryRow(ctx, `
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
			return rewardsapp.GrantEventResult{}, rewards.ErrRuleInactive
		}
		return rewardsapp.GrantEventResult{}, err
	}
	if campaignStatus != string(rewards.CampaignActive) {
		return rewardsapp.GrantEventResult{}, rewards.ErrRuleInactive
	}
	if rule.EventType != "" && rule.EventType != in.SourceEvent {
		return rewardsapp.GrantEventResult{}, rewards.ErrRuleInactive
	}
	if campaignSchoolID != "" {
		if err := verifySchoolScopeTx(ctx, tx, campaignSchoolID, in.SubjectType, in.SubjectID); err != nil {
			return rewardsapp.GrantEventResult{}, err
		}
	}

	// 4. Enforce per-user limit if set
	if rule.PerUserLimit != nil {
		var priorCount int
		if err := tx.QueryRow(ctx, `
SELECT COUNT(DISTINCT source_event_id)
FROM reward_ledger_entries
WHERE rule_id = $1::uuid AND account_id = $2::uuid AND entry_type = 'grant'
`, rule.ID, acct.ID).Scan(&priorCount); err != nil {
			return rewardsapp.GrantEventResult{}, err
		}
		if priorCount >= *rule.PerUserLimit {
			return rewardsapp.GrantEventResult{}, rewards.ErrPerUserLimitReached
		}
	}

	// 5. Lock & reserve budget if AP > 0
	var fundingSource = rewards.FundingEducation
	var budgetID = strings.TrimSpace(in.BudgetID)
	if rule.APAmount > 0 {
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
			return rewardsapp.GrantEventResult{}, rewards.ErrBudgetExhausted
		}
		err = tx.QueryRow(ctx, budgetQuery, arg).Scan(
			&budget.ID, &budget.CampaignID, &budget.FundingSource, &budget.SchoolID,
			&budget.APCap, &budget.APReserved, &budget.APSpent, &budget.Revision,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return rewardsapp.GrantEventResult{}, rewards.ErrBudgetExhausted
			}
			return rewardsapp.GrantEventResult{}, err
		}
		// Enforce school budget isolation for both school and user accounts
		if budget.SchoolID != "" {
			if err := verifySchoolScopeTx(ctx, tx, budget.SchoolID, in.SubjectType, in.SubjectID); err != nil {
				return rewardsapp.GrantEventResult{}, err
			}
		}
		if budget.APReserved+budget.APSpent+int64(rule.APAmount) > budget.APCap {
			return rewardsapp.GrantEventResult{}, rewards.ErrBudgetExhausted
		}
		if _, err := tx.Exec(ctx, `
UPDATE reward_budgets
SET ap_spent = ap_spent + $2, revision = revision + 1, updated_at = now()
WHERE id = $1::uuid
`, budget.ID, int64(rule.APAmount)); err != nil {
			return rewardsapp.GrantEventResult{}, mapError(err)
		}
		budgetID = budget.ID
		fundingSource = budget.FundingSource
	}

	metaBytes, err := json.Marshal(in.Metadata)
	if err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	if len(metaBytes) == 0 || string(metaBytes) == "null" {
		metaBytes = []byte("{}")
	}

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
			return rewardsapp.GrantEventResult{}, err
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
			return rewardsapp.GrantEventResult{}, err
		}
		entries = append(entries, e)
		acct.APAvailable += int64(rule.APAmount)
	}

	if err := tx.QueryRow(ctx, `
UPDATE reward_accounts
SET xp_balance = $2, ap_available = $3, level_code = $4, updated_at = now()
WHERE id = $1::uuid
RETURNING updated_at
`, acct.ID, acct.XPBalance, acct.APAvailable, acct.LevelCode).Scan(&acct.UpdatedAt); err != nil {
		return rewardsapp.GrantEventResult{}, mapError(err)
	}

	// Atomically unlock eligible achievement badges inside the grant transaction.
	if in.SubjectType == rewards.SubjectUser {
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
			return rewardsapp.GrantEventResult{}, mapError(err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return rewardsapp.GrantEventResult{}, err
	}
	return rewardsapp.GrantEventResult{Account: acct, Entries: entries, Deduplicated: false}, nil
}
