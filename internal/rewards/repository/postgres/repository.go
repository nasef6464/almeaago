package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

type AuditWriter interface {
	WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error
}

type Repository struct {
	db    *pgxpool.Pool
	audit AuditWriter
}

func New(db *pgxpool.Pool, audit AuditWriter) *Repository {
	return &Repository{db: db, audit: audit}
}

func mapError(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return rewards.ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		if pgErr.Code == "23505" || pgErr.Code == "23503" || pgErr.Code == "23514" {
			return rewards.ErrConflict
		}
	}
	return err
}

func (r *Repository) auditTx(ctx context.Context, tx pgx.Tx, e operations.AuditEvent) error {
	if r.audit == nil {
		return nil
	}
	return r.audit.WriteTx(ctx, tx, e)
}

func computeRequestHash(parts ...any) string {
	h := sha256.New()
	for i, p := range parts {
		if i > 0 {
			_, _ = h.Write([]byte{'|'})
		}
		_, _ = fmt.Fprint(h, p)
	}
	return hex.EncodeToString(h.Sum(nil))
}

func acquireIdempotencyLockTx(ctx context.Context, tx pgx.Tx, key string) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, key)
	return err
}

// ensureIdempotencyKeyTx reserves the logical key and its derived ledger aliases.
// The returned bool means the persisted legacy hash still needs verification against
// the original resource. Never accept an unverified legacy replay as a new mutation.
func ensureIdempotencyKeyTx(ctx context.Context, tx pgx.Tx, key, operation, reqHash, resourceID string) (bool, error) {
	aliases := []string{}
	switch operation {
	case "grant":
		aliases = append(aliases, key+":xp", key+":ap")
	case "reserve":
		aliases = append(aliases, key+":reserve")
	case "release":
		aliases = append(aliases, key+":release")
	}
	locks := append([]string{key}, aliases...)
	sort.Strings(locks)
	for _, lock := range locks {
		if err := acquireIdempotencyLockTx(ctx, tx, "idem:"+lock); err != nil {
			return false, err
		}
	}
	// A derived key must never be used as another operation's logical key,
	// including terminal confirmations that do not write a ledger row.
	for _, suffix := range []struct{ value, owner string }{
		{":xp", "grant"}, {":ap", "grant"}, {":reserve", "reserve"}, {":release", "release"},
	} {
		if !strings.HasSuffix(key, suffix.value) {
			continue
		}
		var occupied bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM reward_idempotency_keys WHERE idempotency_key=$1 AND operation=$2)`, strings.TrimSuffix(key, suffix.value), suffix.owner).Scan(&occupied); err != nil {
			return false, mapError(err)
		}
		if occupied {
			return false, rewards.ErrIdempotencyMismatch
		}
	}
	for _, alias := range aliases {
		var occupied bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM reward_idempotency_keys WHERE idempotency_key=$1)`, alias).Scan(&occupied); err != nil {
			return false, mapError(err)
		}
		if occupied {
			return false, rewards.ErrIdempotencyMismatch
		}
	}
	var existingOp, existingHash, existingResource string
	err := tx.QueryRow(ctx, `
SELECT operation, request_hash, resource_id
FROM reward_idempotency_keys
WHERE idempotency_key = $1
`, key).Scan(&existingOp, &existingHash, &existingResource)
	if err == nil {
		if existingOp != operation || existingResource != resourceID {
			return false, rewards.ErrIdempotencyMismatch
		}
		legacy := strings.HasPrefix(existingHash, "legacy:")
		if !legacy && existingHash != reqHash {
			return false, rewards.ErrIdempotencyMismatch
		}
		return legacy, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return false, mapError(err)
	}
	if _, err := tx.Exec(ctx, `
INSERT INTO reward_idempotency_keys(idempotency_key, operation, request_hash, resource_id)
VALUES($1, $2, $3, $4)
`, key, operation, reqHash, resourceID); err != nil {
		return false, mapError(err)
	}
	return false, nil
}

func bindVerifiedLegacyKeyTx(ctx context.Context, tx pgx.Tx, key, reqHash string) error {
	tag, err := tx.Exec(ctx, `UPDATE reward_idempotency_keys SET request_hash=$2 WHERE idempotency_key=$1 AND request_hash LIKE 'legacy:%'`, key, reqHash)
	if err != nil {
		return mapError(err)
	}
	if tag.RowsAffected() != 1 {
		return rewards.ErrIdempotencyMismatch
	}
	return nil
}

func verifySchoolScopeTx(ctx context.Context, tx pgx.Tx, schoolID string, subjectType rewards.SubjectType, subjectID string) error {
	if schoolID == "" {
		return nil
	}
	if subjectType == rewards.SubjectSchool {
		if subjectID != schoolID {
			return rewards.ErrConflict
		}
		return nil
	}
	var isMember bool
	if err := tx.QueryRow(ctx, `
SELECT EXISTS (
  SELECT 1 FROM school_memberships
  WHERE school_id = $1::uuid AND user_id = $2::uuid AND status = 'active'
)
`, schoolID, subjectID).Scan(&isMember); err != nil {
		return mapError(err)
	}
	if !isMember {
		return rewards.ErrConflict
	}
	return nil
}

func nullUUID(v string) any {
	v = strings.TrimSpace(v)
	if v == "" {
		return nil
	}
	return v
}

func ensureAccountTx(ctx context.Context, tx pgx.Tx, subjectType rewards.SubjectType, subjectID string) (rewards.Account, error) {
	var acct rewards.Account
	var query string
	if subjectType == rewards.SubjectUser {
		_, err := tx.Exec(ctx, `
INSERT INTO reward_accounts(subject_type, user_id)
VALUES('user', $1::uuid)
ON CONFLICT (user_id) WHERE user_id IS NOT NULL DO NOTHING
`, subjectID)
		if err != nil {
			return acct, mapError(err)
		}
		query = `
SELECT id::text, subject_type, COALESCE(user_id::text,''), COALESCE(school_id::text,''),
       xp_balance, ap_available, ap_pending, ap_reserved, ap_spent, ap_expired, ap_reversed,
       level_code, created_at, updated_at
FROM reward_accounts
WHERE subject_type = 'user' AND user_id = $1::uuid
FOR UPDATE
`
	} else {
		_, err := tx.Exec(ctx, `
INSERT INTO reward_accounts(subject_type, school_id)
VALUES('school', $1::uuid)
ON CONFLICT (school_id) WHERE school_id IS NOT NULL DO NOTHING
`, subjectID)
		if err != nil {
			return acct, mapError(err)
		}
		query = `
SELECT id::text, subject_type, COALESCE(user_id::text,''), COALESCE(school_id::text,''),
       xp_balance, ap_available, ap_pending, ap_reserved, ap_spent, ap_expired, ap_reversed,
       level_code, created_at, updated_at
FROM reward_accounts
WHERE subject_type = 'school' AND school_id = $1::uuid
FOR UPDATE
`
	}
	err := tx.QueryRow(ctx, query, subjectID).Scan(
		&acct.ID, &acct.SubjectType, &acct.UserID, &acct.SchoolID,
		&acct.XPBalance, &acct.APAvailable, &acct.APPending, &acct.APReserved,
		&acct.APSpent, &acct.APExpired, &acct.APReversed, &acct.LevelCode,
		&acct.CreatedAt, &acct.UpdatedAt,
	)
	return acct, mapError(err)
}

func lockAccountByIDTx(ctx context.Context, tx pgx.Tx, accountID string) (rewards.Account, error) {
	var acct rewards.Account
	err := tx.QueryRow(ctx, `
SELECT id::text, subject_type, COALESCE(user_id::text,''), COALESCE(school_id::text,''),
       xp_balance, ap_available, ap_pending, ap_reserved, ap_spent, ap_expired, ap_reversed,
       level_code, created_at, updated_at
FROM reward_accounts
WHERE id = $1::uuid
FOR UPDATE
`, accountID).Scan(
		&acct.ID, &acct.SubjectType, &acct.UserID, &acct.SchoolID,
		&acct.XPBalance, &acct.APAvailable, &acct.APPending, &acct.APReserved,
		&acct.APSpent, &acct.APExpired, &acct.APReversed, &acct.LevelCode,
		&acct.CreatedAt, &acct.UpdatedAt,
	)
	return acct, mapError(err)
}

type scanner interface{ Scan(...any) error }

func scanLedgerEntry(row scanner) (rewards.LedgerEntry, error) {
	var e rewards.LedgerEntry
	var metaRaw []byte
	err := row.Scan(
		&e.ID, &e.AccountID, &e.Currency, &e.EntryType, &e.Amount, &e.SignedDelta,
		&e.FundingSource, &e.CampaignID, &e.BudgetID, &e.RuleID, &e.RuleVersion,
		&e.SourceEventType, &e.SourceEventID, &e.IdempotencyKey, &e.ReferenceEntryID,
		&e.Reason, &metaRaw, &e.CreatedBy, &e.CreatedAt,
	)
	if err != nil {
		return e, mapError(err)
	}
	if len(metaRaw) > 0 {
		_ = json.Unmarshal(metaRaw, &e.Metadata)
	}
	return e, nil
}

const ledgerEntrySelect = `
SELECT id::text, account_id::text, currency, entry_type, amount, signed_delta,
       funding_source, COALESCE(campaign_id::text,''), COALESCE(budget_id::text,''),
       COALESCE(rule_id::text,''), rule_version, source_event_type, source_event_id,
       idempotency_key, COALESCE(reference_entry_id::text,''), reason, metadata,
       COALESCE(created_by::text,''), created_at
FROM reward_ledger_entries
`

func (r *Repository) GetKillSwitch(ctx context.Context) (rewards.KillSwitchState, error) {
	var st rewards.KillSwitchState
	err := r.db.QueryRow(ctx, `
SELECT bool_value, reason, COALESCE(updated_by::text,''), updated_at
FROM reward_runtime_settings
WHERE key = 'new_grants_enabled'
`).Scan(&st.Enabled, &st.Reason, &st.UpdatedBy, &st.UpdatedAt)
	if err != nil {
		return st, mapError(err)
	}
	return st, nil
}

func (r *Repository) SetKillSwitch(ctx context.Context, enabled bool, actorUserID, reason string) (rewards.KillSwitchState, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return rewards.KillSwitchState{}, err
	}
	defer tx.Rollback(ctx)
	var st rewards.KillSwitchState
	err = tx.QueryRow(ctx, `
INSERT INTO reward_runtime_settings (key, bool_value, reason, updated_by, updated_at)
VALUES ('new_grants_enabled', $1, $2, $3::uuid, now())
ON CONFLICT (key) DO UPDATE
SET bool_value = EXCLUDED.bool_value,
    reason = EXCLUDED.reason,
    updated_by = EXCLUDED.updated_by,
    updated_at = now()
RETURNING bool_value, reason, COALESCE(updated_by::text,''), updated_at
`, enabled, reason, nullUUID(actorUserID)).Scan(&st.Enabled, &st.Reason, &st.UpdatedBy, &st.UpdatedAt)
	if err != nil {
		return rewards.KillSwitchState{}, mapError(err)
	}
	if err := r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       "rewards.kill_switch.update",
		ResourceType: "reward_runtime_setting",
		ResourceID:   "new_grants_enabled",
		Status:       "succeeded",
		Metadata:     map[string]any{"enabled": enabled, "reason": reason},
	}); err != nil {
		return rewards.KillSwitchState{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return rewards.KillSwitchState{}, err
	}
	return st, nil
}

func (r *Repository) EnsureAccount(ctx context.Context, subjectType rewards.SubjectType, subjectID string) (rewards.Account, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return rewards.Account{}, err
	}
	defer tx.Rollback(ctx)
	acct, err := ensureAccountTx(ctx, tx, subjectType, subjectID)
	if err != nil {
		return acct, err
	}
	if err := tx.Commit(ctx); err != nil {
		return acct, err
	}
	return acct, nil
}

func (r *Repository) GetAccountSummary(ctx context.Context, subjectType rewards.SubjectType, subjectID string, limit int) (rewards.AccountSummary, error) {
	acct, err := r.EnsureAccount(ctx, subjectType, subjectID)
	if err != nil {
		return rewards.AccountSummary{}, err
	}
	rows, err := r.db.Query(ctx, ledgerEntrySelect+`
WHERE account_id = $1::uuid
ORDER BY created_at DESC, id DESC
LIMIT $2
`, acct.ID, limit)
	if err != nil {
		return rewards.AccountSummary{}, err
	}
	defer rows.Close()
	entries := make([]rewards.LedgerEntry, 0)
	for rows.Next() {
		entry, err := scanLedgerEntry(rows)
		if err != nil {
			return rewards.AccountSummary{}, err
		}
		entries = append(entries, entry)
	}
	if err := rows.Err(); err != nil {
		return rewards.AccountSummary{}, err
	}
	return rewards.AccountSummary{Account: acct, Entries: entries}, nil
}

func (r *Repository) ListCampaigns(ctx context.Context) ([]rewards.Campaign, error) {
	rows, err := r.db.Query(ctx, `
SELECT id::text, code, title, scope_type, COALESCE(school_id::text,''), status,
       starts_at, ends_at, COALESCE(created_by::text,''), created_at, updated_at
FROM reward_campaigns
ORDER BY created_at DESC, id DESC
`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]rewards.Campaign, 0)
	for rows.Next() {
		var c rewards.Campaign
		if err := rows.Scan(&c.ID, &c.Code, &c.Title, &c.ScopeType, &c.SchoolID, &c.Status, &c.StartsAt, &c.EndsAt, &c.CreatedBy, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *Repository) CreateCampaignWithBudget(ctx context.Context, in rewardsapp.CreateCampaignInput) (rewards.Campaign, rewards.Budget, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return rewards.Campaign{}, rewards.Budget{}, err
	}
	defer tx.Rollback(ctx)
	var c rewards.Campaign
	err = tx.QueryRow(ctx, `
INSERT INTO reward_campaigns(code, title, scope_type, school_id, status, created_by)
VALUES($1, $2, $3, $4::uuid, $5, $6::uuid)
RETURNING id::text, code, title, scope_type, COALESCE(school_id::text,''), status, starts_at, ends_at, COALESCE(created_by::text,''), created_at, updated_at
`, in.Code, in.Title, in.ScopeType, nullUUID(in.SchoolID), in.Status, nullUUID(in.ActorUserID)).Scan(
		&c.ID, &c.Code, &c.Title, &c.ScopeType, &c.SchoolID, &c.Status,
		&c.StartsAt, &c.EndsAt, &c.CreatedBy, &c.CreatedAt, &c.UpdatedAt,
	)
	if err != nil {
		return rewards.Campaign{}, rewards.Budget{}, mapError(err)
	}
	var b rewards.Budget
	err = tx.QueryRow(ctx, `
INSERT INTO reward_budgets(campaign_id, funding_source, school_id, ap_cap)
VALUES($1::uuid, $2, $3::uuid, $4)
RETURNING id::text, campaign_id::text, funding_source, COALESCE(school_id::text,''), ap_cap, ap_reserved, ap_spent, revision, created_at, updated_at
`, c.ID, in.FundingSource, nullUUID(in.SchoolID), in.APCap).Scan(
		&b.ID, &b.CampaignID, &b.FundingSource, &b.SchoolID, &b.APCap,
		&b.APReserved, &b.APSpent, &b.Revision, &b.CreatedAt, &b.UpdatedAt,
	)
	if err != nil {
		return rewards.Campaign{}, rewards.Budget{}, mapError(err)
	}
	if err := r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  in.ActorUserID,
		Action:       "rewards.campaign.create",
		ResourceType: "reward_campaign",
		ResourceID:   c.ID,
		Status:       "succeeded",
		Metadata:     map[string]any{"code": c.Code, "apCap": b.APCap},
	}); err != nil {
		return rewards.Campaign{}, rewards.Budget{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return rewards.Campaign{}, rewards.Budget{}, err
	}
	return c, b, nil
}

func (r *Repository) CreateRule(ctx context.Context, in rewardsapp.CreateRuleInput) (rewards.Rule, error) {
	condBytes, err := json.Marshal(in.Conditions)
	if err != nil {
		return rewards.Rule{}, err
	}
	if len(condBytes) == 0 || string(condBytes) == "null" {
		condBytes = []byte("{}")
	}
	var rule rewards.Rule
	var condRaw []byte
	err = r.db.QueryRow(ctx, `
INSERT INTO reward_rules(code, version, campaign_id, event_type, xp_amount, ap_amount, per_user_limit, status, conditions, created_by)
VALUES($1, $2, $3::uuid, $4, $5, $6, $7, $8, $9::jsonb, $10::uuid)
RETURNING id::text, code, version, COALESCE(campaign_id::text,''), event_type, xp_amount, ap_amount, per_user_limit, status, conditions, COALESCE(created_by::text,''), created_at
`, in.Code, in.Version, nullUUID(in.CampaignID), in.EventType, in.XPAmount, in.APAmount, in.PerUserLimit, in.Status, condBytes, nullUUID(in.ActorUserID)).Scan(
		&rule.ID, &rule.Code, &rule.Version, &rule.CampaignID, &rule.EventType,
		&rule.XPAmount, &rule.APAmount, &rule.PerUserLimit, &rule.Status, &condRaw, &rule.CreatedBy, &rule.CreatedAt,
	)
	if err != nil {
		return rewards.Rule{}, mapError(err)
	}
	if len(condRaw) > 0 {
		_ = json.Unmarshal(condRaw, &rule.Conditions)
	}
	return rule, nil
}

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

func (r *Repository) ReserveSpend(ctx context.Context, in rewardsapp.ReserveSpendInput) (rewardsapp.ReserveSpendResult, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return rewardsapp.ReserveSpendResult{}, err
	}
	defer tx.Rollback(ctx)

	if err := acquireIdempotencyLockTx(ctx, tx, "reserve:"+in.IdempotencyKey); err != nil {
		return rewardsapp.ReserveSpendResult{}, err
	}
	acct, err := ensureAccountTx(ctx, tx, in.SubjectType, in.SubjectID)
	if err != nil {
		return rewardsapp.ReserveSpendResult{}, err
	}
	reqHash := computeRequestHash("reserve", in.SubjectType, in.SubjectID, in.APAmount, in.TargetKind, in.TargetID)

	legacyKey, err := ensureIdempotencyKeyTx(ctx, tx, in.IdempotencyKey, "reserve", reqHash, acct.ID)
	if err != nil {
		return rewardsapp.ReserveSpendResult{}, err
	}

	var existing rewards.Redemption
	var existingHash string
	err = tx.QueryRow(ctx, `
SELECT id::text, account_id::text, ap_amount, status, idempotency_key, target_kind, target_id,
       COALESCE(reserve_entry_id::text,''), COALESCE(finalize_entry_id::text,''), failure_reason, created_at, updated_at, request_hash
FROM reward_redemptions
WHERE idempotency_key = $1
FOR UPDATE
`, in.IdempotencyKey).Scan(
		&existing.ID, &existing.AccountID, &existing.APAmount, &existing.Status,
		&existing.IdempotencyKey, &existing.TargetKind, &existing.TargetID,
		&existing.ReserveEntryID, &existing.FinalizeEntryID, &existing.FailureReason,
		&existing.CreatedAt, &existing.UpdatedAt, &existingHash,
	)
	if err == nil {
		if existing.AccountID != acct.ID || existing.APAmount != in.APAmount || existing.TargetKind != in.TargetKind || existing.TargetID != in.TargetID || (existingHash != "" && existingHash != reqHash) {
			return rewardsapp.ReserveSpendResult{}, rewards.ErrIdempotencyMismatch
		}
		if legacyKey {
			if err := bindVerifiedLegacyKeyTx(ctx, tx, in.IdempotencyKey, reqHash); err != nil {
				return rewardsapp.ReserveSpendResult{}, err
			}
		}
		if err := tx.Commit(ctx); err != nil {
			return rewardsapp.ReserveSpendResult{}, err
		}
		return rewardsapp.ReserveSpendResult{Account: acct, Redemption: existing, Deduplicated: true}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return rewardsapp.ReserveSpendResult{}, err
	}
	if legacyKey {
		return rewardsapp.ReserveSpendResult{}, rewards.ErrIdempotencyMismatch
	}

	if acct.APAvailable < in.APAmount {
		return rewardsapp.ReserveSpendResult{}, rewards.ErrInsufficientBalance
	}

	reserveEntry, err := scanLedgerEntry(tx.QueryRow(ctx, `
INSERT INTO reward_ledger_entries(
  account_id, currency, entry_type, amount, signed_delta, funding_source,
  source_event_type, source_event_id, idempotency_key, reason, created_by, request_hash
)
VALUES($1::uuid,'ap','reserve',$2,$3,'platform',$4,$5,$6,$7,$8::uuid,$9)
RETURNING id::text, account_id::text, currency, entry_type, amount, signed_delta,
          funding_source, COALESCE(campaign_id::text,''), COALESCE(budget_id::text,''),
          COALESCE(rule_id::text,''), rule_version, source_event_type, source_event_id,
          idempotency_key, COALESCE(reference_entry_id::text,''), reason, metadata,
          COALESCE(created_by::text,''), created_at
`, acct.ID, in.APAmount, -in.APAmount, "redemption.reserve", in.TargetID,
		in.IdempotencyKey+":reserve", in.Reason, nullUUID(in.ActorUserID), reqHash))
	if err != nil {
		return rewardsapp.ReserveSpendResult{}, err
	}

	var red rewards.Redemption
	err = tx.QueryRow(ctx, `
INSERT INTO reward_redemptions(account_id, ap_amount, status, idempotency_key, target_kind, target_id, reserve_entry_id, request_hash)
VALUES($1::uuid, $2, 'reserved', $3, $4, $5, $6::uuid, $7)
RETURNING id::text, account_id::text, ap_amount, status, idempotency_key, target_kind, target_id,
          COALESCE(reserve_entry_id::text,''), COALESCE(finalize_entry_id::text,''), failure_reason, created_at, updated_at
`, acct.ID, in.APAmount, in.IdempotencyKey, in.TargetKind, in.TargetID, reserveEntry.ID, reqHash).Scan(
		&red.ID, &red.AccountID, &red.APAmount, &red.Status,
		&red.IdempotencyKey, &red.TargetKind, &red.TargetID,
		&red.ReserveEntryID, &red.FinalizeEntryID, &red.FailureReason,
		&red.CreatedAt, &red.UpdatedAt,
	)
	if err != nil {
		return rewardsapp.ReserveSpendResult{}, mapError(err)
	}

	acct.APAvailable -= in.APAmount
	acct.APReserved += in.APAmount
	if err := tx.QueryRow(ctx, `
UPDATE reward_accounts
SET ap_available = $2, ap_reserved = $3, updated_at = now()
WHERE id = $1::uuid
RETURNING updated_at
`, acct.ID, acct.APAvailable, acct.APReserved).Scan(&acct.UpdatedAt); err != nil {
		return rewardsapp.ReserveSpendResult{}, mapError(err)
	}

	if err := tx.Commit(ctx); err != nil {
		return rewardsapp.ReserveSpendResult{}, err
	}
	return rewardsapp.ReserveSpendResult{Account: acct, Redemption: red, Deduplicated: false}, nil
}

func (r *Repository) ConfirmRedemption(ctx context.Context, redemptionID, idempotencyKey, actorUserID string) (rewards.Redemption, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return rewards.Redemption{}, err
	}
	defer tx.Rollback(ctx)

	if strings.TrimSpace(idempotencyKey) != "" {
		reqHash := computeRequestHash("confirm", redemptionID, actorUserID)
		if _, err := ensureIdempotencyKeyTx(ctx, tx, idempotencyKey, "confirm", reqHash, redemptionID); err != nil {
			return rewards.Redemption{}, err
		}
	}

	var red rewards.Redemption
	err = tx.QueryRow(ctx, `
SELECT id::text, account_id::text, ap_amount, status, idempotency_key, target_kind, target_id,
       COALESCE(reserve_entry_id::text,''), COALESCE(finalize_entry_id::text,''), failure_reason, created_at, updated_at
FROM reward_redemptions
WHERE id = $1::uuid
FOR UPDATE
`, redemptionID).Scan(
		&red.ID, &red.AccountID, &red.APAmount, &red.Status,
		&red.IdempotencyKey, &red.TargetKind, &red.TargetID,
		&red.ReserveEntryID, &red.FinalizeEntryID, &red.FailureReason,
		&red.CreatedAt, &red.UpdatedAt,
	)
	if err != nil {
		return rewards.Redemption{}, mapError(err)
	}
	if red.Status == rewards.RedemptionFulfilled {
		if err := tx.Commit(ctx); err != nil {
			return rewards.Redemption{}, err
		}
		return red, nil
	}
	if red.Status != rewards.RedemptionReserved {
		return rewards.Redemption{}, rewards.ErrConflict
	}

	acct, err := lockAccountByIDTx(ctx, tx, red.AccountID)
	if err != nil {
		return rewards.Redemption{}, err
	}
	if acct.APReserved < red.APAmount {
		return rewards.Redemption{}, rewards.ErrConflict
	}

	// Note: reserve already subtracted signed_delta (-ap_amount) from net AP, so spend records the transition from reserved -> spent.
	// To keep SUM(signed_delta) equal to ap_available + ap_pending + ap_reserved? No:
	// In our ledger invariant:
	//   grant: +X (ap_available += X)
	//   reserve: -X (ap_available -= X, ap_reserved += X)
	//   release: +X (ap_reserved -= X, ap_available += X)
	//   spend: recorded as ledger transition without changing available again, OR reserve does not subtract until spend.
	// Keeping reserve = -X and release = +X means SUM(signed_delta) == ap_available!
	// Wait: if spend inserts signed_delta = -X AND reserve already inserted -X, SUM(signed_delta) would double-count!
	// Therefore, on ConfirmRedemption (spend), we keep ap_available untouched and move ap_reserved -> ap_spent;
	// and to record the audit entry in reward_ledger_entries while preserving SUM(signed_delta) == ap_available + ap_reserved?
	// Let's check:
	//   If reserve = -X (available -= X, reserved += X), then SUM(signed_delta) == ap_available.
	//   If spend = -X (reserved -= X, spent += X), then SUM(signed_delta) would be -2X unless reserve & release are state-only OR spend is paired.
	//   Better: reserve = -X, release = +X, and spend does NOT double-subtract; OR reserve = +0 (not allowed by signed_delta <> 0).
	//   Cleanest accounting identity:
	//     grant = +X  (available += X)
	//     reserve = -X (available -= X, reserved += X) -> available == SUM(signed_delta)
	//     release = +X (reserved -= X, available += X) -> available == SUM(signed_delta)
	//     spend = no second signed_delta subtraction, OR redemption.status='fulfilled' updates ap_reserved -= X, ap_spent += X and writes audit event!
	// Wait: Doc 22 §6 says: ledger entries `grant/reserve/release/spend/expire/reversal/adjustment`.
	// If `reserve` is -X and `release` is +X, then `spend` can be recorded with `signed_delta = -X` ONLY if `reserve` didn't subtract, OR if `AccountAPNet` in ReconcileAccount is `ap_available` while `spend` is tracked via `redemptions` + `audit`.
	// Even cleaner: `reserve` moves `available -> reserved` (-X on available); `release` moves `reserved -> available` (+X on available); `spend` records `ap_reserved -= X, ap_spent += X` and links `finalize_entry_id = reserve_entry_id`! Wait — what if someone queries `entry_type = 'spend'` in ledger?
	// Let's make `AccountAPNet = ap_available + ap_reserved`!
	// Check the math when `AccountAPNet = ap_available + ap_reserved`:
	//   Initial: available=0, reserved=0, net=0, ledger_sum=0
	//   grant(+100): available=100, reserved=0, net=100, ledger_sum=+100 (MATCH!)
	//   reserve(30): available=70, reserved=30, net=100, ledger_sum=+100? Wait: if reserve writes entry_type='reserve' with signed_delta=-30, ledger_sum=70 == available!
	//   release(30): available=100, reserved=0, net=100, ledger_sum=+100 == available!
	//   spend(30): if spend only updates `redemptions` (`fulfilled`) and `ap_reserved -= 30, ap_spent += 30`, then `available` stays 70 and `ledger_sum` stays 70 == `ap_available`!
	//   reversal(-100): available=0, ledger_sum=-30 (or blocked if spent).
	// That means `SUM(signed_delta WHERE currency='ap') == ap_available` ALWAYS holds as an exact mathematical invariant!
	if _, err := tx.Exec(ctx, `
UPDATE reward_accounts
SET ap_reserved = ap_reserved - $2, ap_spent = ap_spent + $2, updated_at = now()
WHERE id = $1::uuid
`, acct.ID, red.APAmount); err != nil {
		return rewards.Redemption{}, mapError(err)
	}

	err = tx.QueryRow(ctx, `
UPDATE reward_redemptions
SET status = 'fulfilled', finalize_entry_id = reserve_entry_id, updated_at = now()
WHERE id = $1::uuid
RETURNING updated_at
`, red.ID).Scan(&red.UpdatedAt)
	if err != nil {
		return rewards.Redemption{}, mapError(err)
	}
	red.Status = rewards.RedemptionFulfilled
	red.FinalizeEntryID = red.ReserveEntryID

	if err := r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       "rewards.redemption.confirm",
		ResourceType: "reward_redemption",
		ResourceID:   red.ID,
		Status:       "succeeded",
		Metadata:     map[string]any{"apAmount": red.APAmount},
	}); err != nil {
		return rewards.Redemption{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return rewards.Redemption{}, err
	}
	return red, nil
}

func (r *Repository) ReleaseRedemption(ctx context.Context, redemptionID, idempotencyKey, reason, actorUserID string) (rewards.Redemption, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return rewards.Redemption{}, err
	}
	defer tx.Rollback(ctx)

	reqHash := computeRequestHash("release", redemptionID, reason, actorUserID)
	legacyKey, err := ensureIdempotencyKeyTx(ctx, tx, idempotencyKey, "release", reqHash, redemptionID)
	if err != nil {
		return rewards.Redemption{}, err
	}

	var red rewards.Redemption
	err = tx.QueryRow(ctx, `
SELECT id::text, account_id::text, ap_amount, status, idempotency_key, target_kind, target_id,
       COALESCE(reserve_entry_id::text,''), COALESCE(finalize_entry_id::text,''), failure_reason, created_at, updated_at
FROM reward_redemptions
WHERE id = $1::uuid
FOR UPDATE
`, redemptionID).Scan(
		&red.ID, &red.AccountID, &red.APAmount, &red.Status,
		&red.IdempotencyKey, &red.TargetKind, &red.TargetID,
		&red.ReserveEntryID, &red.FinalizeEntryID, &red.FailureReason,
		&red.CreatedAt, &red.UpdatedAt,
	)
	if err != nil {
		return rewards.Redemption{}, mapError(err)
	}
	if red.Status == rewards.RedemptionReleased {
		if legacyKey {
			entry, err := scanLedgerEntry(tx.QueryRow(ctx, ledgerEntrySelect+` WHERE idempotency_key=$1`, idempotencyKey+":release"))
			if err != nil {
				if errors.Is(err, rewards.ErrNotFound) {
					return rewards.Redemption{}, rewards.ErrIdempotencyMismatch
				}
				return rewards.Redemption{}, err
			}
			if entry.EntryType != rewards.EntryRelease || entry.AccountID != red.AccountID ||
				entry.SourceEventID != red.ID || entry.ReferenceEntryID != red.ReserveEntryID ||
				entry.Reason != reason || entry.CreatedBy != actorUserID || entry.Amount != red.APAmount {
				return rewards.Redemption{}, rewards.ErrIdempotencyMismatch
			}
			if err := bindVerifiedLegacyKeyTx(ctx, tx, idempotencyKey, reqHash); err != nil {
				return rewards.Redemption{}, err
			}
		}
		if err := tx.Commit(ctx); err != nil {
			return rewards.Redemption{}, err
		}
		return red, nil
	}
	if legacyKey {
		return rewards.Redemption{}, rewards.ErrIdempotencyMismatch
	}
	if red.Status != rewards.RedemptionReserved {
		return rewards.Redemption{}, rewards.ErrConflict
	}

	acct, err := lockAccountByIDTx(ctx, tx, red.AccountID)
	if err != nil {
		return rewards.Redemption{}, err
	}
	if acct.APReserved < red.APAmount {
		return rewards.Redemption{}, rewards.ErrConflict
	}

	releaseEntry, err := scanLedgerEntry(tx.QueryRow(ctx, `
INSERT INTO reward_ledger_entries(
  account_id, currency, entry_type, amount, signed_delta, funding_source,
  source_event_type, source_event_id, idempotency_key, reference_entry_id, reason, created_by, request_hash
)
VALUES($1::uuid,'ap','release',$2,$2,'platform',$3,$4,$5,$6::uuid,$7,$8::uuid,$9)
RETURNING id::text, account_id::text, currency, entry_type, amount, signed_delta,
          funding_source, COALESCE(campaign_id::text,''), COALESCE(budget_id::text,''),
          COALESCE(rule_id::text,''), rule_version, source_event_type, source_event_id,
          idempotency_key, COALESCE(reference_entry_id::text,''), reason, metadata,
          COALESCE(created_by::text,''), created_at
`, acct.ID, red.APAmount, "redemption.release", red.ID, idempotencyKey+":release",
		nullUUID(red.ReserveEntryID), reason, nullUUID(actorUserID), reqHash))
	if err != nil {
		return rewards.Redemption{}, err
	}

	if _, err := tx.Exec(ctx, `
UPDATE reward_accounts
SET ap_reserved = ap_reserved - $2, ap_available = ap_available + $2, updated_at = now()
WHERE id = $1::uuid
`, acct.ID, red.APAmount); err != nil {
		return rewards.Redemption{}, mapError(err)
	}

	err = tx.QueryRow(ctx, `
UPDATE reward_redemptions
SET status = 'released', finalize_entry_id = $2::uuid, failure_reason = $3, updated_at = now()
WHERE id = $1::uuid
RETURNING updated_at
`, red.ID, releaseEntry.ID, reason).Scan(&red.UpdatedAt)
	if err != nil {
		return rewards.Redemption{}, mapError(err)
	}
	red.Status = rewards.RedemptionReleased
	red.FinalizeEntryID = releaseEntry.ID
	red.FailureReason = reason

	if err := tx.Commit(ctx); err != nil {
		return rewards.Redemption{}, err
	}
	return red, nil
}

func (r *Repository) ReverseEntry(ctx context.Context, entryID, idempotencyKey, reason, actorUserID string) (rewards.LedgerEntry, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return rewards.LedgerEntry{}, err
	}
	defer tx.Rollback(ctx)

	reqHash := computeRequestHash("reversal", entryID, reason, actorUserID)
	legacyKey, err := ensureIdempotencyKeyTx(ctx, tx, idempotencyKey, "reversal", reqHash, entryID)
	if err != nil {
		return rewards.LedgerEntry{}, err
	}

	existing, err := scanLedgerEntry(tx.QueryRow(ctx, ledgerEntrySelect+`
WHERE idempotency_key = $1
`, idempotencyKey))
	if err == nil {
		if existing.EntryType != rewards.EntryReversal ||
			existing.ReferenceEntryID != entryID ||
			existing.Reason != reason ||
			existing.CreatedBy != actorUserID {
			return rewards.LedgerEntry{}, rewards.ErrIdempotencyMismatch
		}
		if legacyKey {
			if err := bindVerifiedLegacyKeyTx(ctx, tx, idempotencyKey, reqHash); err != nil {
				return rewards.LedgerEntry{}, err
			}
		}
		if err := tx.Commit(ctx); err != nil {
			return rewards.LedgerEntry{}, err
		}
		return existing, nil
	}
	if !errors.Is(err, rewards.ErrNotFound) {
		return rewards.LedgerEntry{}, err
	}
	if legacyKey {
		return rewards.LedgerEntry{}, rewards.ErrIdempotencyMismatch
	}

	orig, err := scanLedgerEntry(tx.QueryRow(ctx, ledgerEntrySelect+`
WHERE id = $1::uuid
`, entryID))
	if err != nil {
		return rewards.LedgerEntry{}, err
	}
	if orig.EntryType == rewards.EntryReversal || orig.SignedDelta <= 0 {
		return rewards.LedgerEntry{}, rewards.ErrConflict
	}

	var alreadyCount int
	if err := tx.QueryRow(ctx, `
SELECT COUNT(*) FROM reward_ledger_entries
WHERE entry_type = 'reversal' AND reference_entry_id = $1::uuid
`, orig.ID).Scan(&alreadyCount); err != nil {
		return rewards.LedgerEntry{}, err
	}
	if alreadyCount > 0 {
		return rewards.LedgerEntry{}, rewards.ErrAlreadyReversed
	}

	acct, err := lockAccountByIDTx(ctx, tx, orig.AccountID)
	if err != nil {
		return rewards.LedgerEntry{}, err
	}

	revDelta := -orig.SignedDelta
	if orig.Currency == rewards.CurrencyXP {
		if acct.XPBalance+revDelta < 0 {
			return rewards.LedgerEntry{}, rewards.ErrInsufficientBalance
		}
		acct.XPBalance += revDelta
		acct.LevelCode = rewards.LevelForXP(acct.XPBalance)
		if _, err := tx.Exec(ctx, `
UPDATE reward_accounts SET xp_balance = $2, level_code = $3, updated_at = now() WHERE id = $1::uuid
`, acct.ID, acct.XPBalance, acct.LevelCode); err != nil {
			return rewards.LedgerEntry{}, mapError(err)
		}
	} else {
		if acct.APAvailable+revDelta < 0 {
			return rewards.LedgerEntry{}, rewards.ErrInsufficientBalance
		}
		acct.APAvailable += revDelta
		acct.APReversed += orig.Amount
		if _, err := tx.Exec(ctx, `
UPDATE reward_accounts SET ap_available = $2, ap_reversed = $3, updated_at = now() WHERE id = $1::uuid
`, acct.ID, acct.APAvailable, acct.APReversed); err != nil {
			return rewards.LedgerEntry{}, mapError(err)
		}
	}

	rev, err := scanLedgerEntry(tx.QueryRow(ctx, `
INSERT INTO reward_ledger_entries(
  account_id, currency, entry_type, amount, signed_delta, funding_source,
  campaign_id, budget_id, rule_id, rule_version, source_event_type, source_event_id,
  idempotency_key, reference_entry_id, reason, created_by, request_hash
)
VALUES($1::uuid,$2,'reversal',$3,$4,$5,$6::uuid,$7::uuid,$8::uuid,$9,$10,$11,$12,$13::uuid,$14,$15::uuid,$16)
RETURNING id::text, account_id::text, currency, entry_type, amount, signed_delta,
          funding_source, COALESCE(campaign_id::text,''), COALESCE(budget_id::text,''),
          COALESCE(rule_id::text,''), rule_version, source_event_type, source_event_id,
          idempotency_key, COALESCE(reference_entry_id::text,''), reason, metadata,
          COALESCE(created_by::text,''), created_at
`, acct.ID, orig.Currency, orig.Amount, revDelta, orig.FundingSource,
		nullUUID(orig.CampaignID), nullUUID(orig.BudgetID), nullUUID(orig.RuleID), orig.RuleVersion,
		"ledger.reversal", orig.ID, idempotencyKey, orig.ID, reason, nullUUID(actorUserID), reqHash))
	if err != nil {
		return rewards.LedgerEntry{}, err
	}

	if err := r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       "rewards.ledger.reversal",
		ResourceType: "reward_ledger_entry",
		ResourceID:   rev.ID,
		Status:       "succeeded",
		Metadata:     map[string]any{"originalEntryId": orig.ID, "currency": orig.Currency, "amount": orig.Amount, "reason": reason},
	}); err != nil {
		return rewards.LedgerEntry{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return rewards.LedgerEntry{}, err
	}
	return rev, nil
}

func (r *Repository) RecordAdjustment(ctx context.Context, in rewardsapp.AdjustmentInput) (rewards.LedgerEntry, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return rewards.LedgerEntry{}, err
	}
	defer tx.Rollback(ctx)

	acct, err := ensureAccountTx(ctx, tx, in.SubjectType, in.SubjectID)
	if err != nil {
		return rewards.LedgerEntry{}, err
	}
	reqHash := computeRequestHash("adjustment", in.SubjectType, in.SubjectID, in.Currency, in.SignedDelta, in.FundingSource, in.Reason, in.ActorUserID)
	legacyKey, err := ensureIdempotencyKeyTx(ctx, tx, in.IdempotencyKey, "adjustment", reqHash, acct.ID)
	if err != nil {
		return rewards.LedgerEntry{}, err
	}

	existing, err := scanLedgerEntry(tx.QueryRow(ctx, ledgerEntrySelect+`
WHERE idempotency_key = $1
`, in.IdempotencyKey))
	if err == nil {
		if existing.EntryType != rewards.EntryAdjustment ||
			existing.AccountID != acct.ID ||
			existing.Currency != in.Currency ||
			existing.SignedDelta != in.SignedDelta ||
			existing.Reason != in.Reason ||
			existing.FundingSource != in.FundingSource ||
			existing.CreatedBy != in.ActorUserID {
			return rewards.LedgerEntry{}, rewards.ErrIdempotencyMismatch
		}
		if legacyKey {
			if err := bindVerifiedLegacyKeyTx(ctx, tx, in.IdempotencyKey, reqHash); err != nil {
				return rewards.LedgerEntry{}, err
			}
		}
		if err := tx.Commit(ctx); err != nil {
			return rewards.LedgerEntry{}, err
		}
		return existing, nil
	}
	if !errors.Is(err, rewards.ErrNotFound) {
		return rewards.LedgerEntry{}, err
	}
	if legacyKey {
		return rewards.LedgerEntry{}, rewards.ErrIdempotencyMismatch
	}
	amount := in.SignedDelta
	if amount < 0 {
		amount = -amount
	}
	if in.Currency == rewards.CurrencyXP {
		if acct.XPBalance+in.SignedDelta < 0 {
			return rewards.LedgerEntry{}, rewards.ErrInsufficientBalance
		}
		acct.XPBalance += in.SignedDelta
		acct.LevelCode = rewards.LevelForXP(acct.XPBalance)
		if _, err := tx.Exec(ctx, `
UPDATE reward_accounts SET xp_balance = $2, level_code = $3, updated_at = now() WHERE id = $1::uuid
`, acct.ID, acct.XPBalance, acct.LevelCode); err != nil {
			return rewards.LedgerEntry{}, mapError(err)
		}
	} else {
		if acct.APAvailable+in.SignedDelta < 0 {
			return rewards.LedgerEntry{}, rewards.ErrInsufficientBalance
		}
		acct.APAvailable += in.SignedDelta
		if _, err := tx.Exec(ctx, `
UPDATE reward_accounts SET ap_available = $2, updated_at = now() WHERE id = $1::uuid
`, acct.ID, acct.APAvailable); err != nil {
			return rewards.LedgerEntry{}, mapError(err)
		}
	}

	entry, err := scanLedgerEntry(tx.QueryRow(ctx, `
INSERT INTO reward_ledger_entries(
  account_id, currency, entry_type, amount, signed_delta, funding_source,
  source_event_type, source_event_id, idempotency_key, reason, created_by, request_hash
)
VALUES($1::uuid,$2,'adjustment',$3,$4,$5,'manual.adjustment',$6,$6,$7,$8::uuid,$9)
RETURNING id::text, account_id::text, currency, entry_type, amount, signed_delta,
          funding_source, COALESCE(campaign_id::text,''), COALESCE(budget_id::text,''),
          COALESCE(rule_id::text,''), rule_version, source_event_type, source_event_id,
          idempotency_key, COALESCE(reference_entry_id::text,''), reason, metadata,
          COALESCE(created_by::text,''), created_at
`, acct.ID, in.Currency, amount, in.SignedDelta, in.FundingSource, in.IdempotencyKey, in.Reason, nullUUID(in.ActorUserID), reqHash))
	if err != nil {
		return rewards.LedgerEntry{}, err
	}

	if err := r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  in.ActorUserID,
		Action:       "rewards.ledger.adjustment",
		ResourceType: "reward_ledger_entry",
		ResourceID:   entry.ID,
		Status:       "succeeded",
		Metadata:     map[string]any{"currency": in.Currency, "signedDelta": in.SignedDelta, "reason": in.Reason},
	}); err != nil {
		return rewards.LedgerEntry{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return rewards.LedgerEntry{}, err
	}
	return entry, nil
}

func (r *Repository) ReconcileAccount(ctx context.Context, accountID string) (rewards.ReconciliationReport, error) {
	var rep rewards.ReconciliationReport
	err := r.db.QueryRow(ctx, `
SELECT a.id::text,
       a.xp_balance,
       COALESCE((SELECT SUM(signed_delta) FROM reward_ledger_entries WHERE account_id = a.id AND currency = 'xp'), 0),
       a.ap_available,
       COALESCE((SELECT SUM(signed_delta) FROM reward_ledger_entries WHERE account_id = a.id AND currency = 'ap'), 0),
       a.ap_reserved,
       COALESCE((SELECT SUM(ap_amount) FROM reward_redemptions WHERE account_id = a.id AND status = 'reserved'), 0),
       a.ap_spent,
       COALESCE((SELECT SUM(ap_amount) FROM reward_redemptions WHERE account_id = a.id AND status = 'fulfilled'), 0),
       a.ap_reversed,
       COALESCE((SELECT SUM(amount) FROM reward_ledger_entries WHERE account_id = a.id AND currency = 'ap' AND entry_type = 'reversal'), 0)
FROM reward_accounts a
WHERE a.id = $1::uuid
`, accountID).Scan(
		&rep.AccountID,
		&rep.AccountXPCached, &rep.LedgerXPSum,
		&rep.AccountAPNet, &rep.LedgerAPSum,
		&rep.AccountAPReserved, &rep.RedemptionReservedSum,
		&rep.AccountAPSpent, &rep.RedemptionFulfilledSum,
		&rep.AccountAPReversed, &rep.LedgerReversedSum,
	)
	if err != nil {
		return rep, mapError(err)
	}
	rep.Consistent = rep.AccountXPCached == rep.LedgerXPSum &&
		rep.AccountAPNet == rep.LedgerAPSum &&
		rep.AccountAPReserved == rep.RedemptionReservedSum &&
		rep.AccountAPSpent == rep.RedemptionFulfilledSum &&
		rep.AccountAPReversed == rep.LedgerReversedSum
	return rep, nil
}

func (r *Repository) ReconcileBudget(ctx context.Context, budgetID string) (rewards.BudgetReconciliationReport, error) {
	var rep rewards.BudgetReconciliationReport
	var reserved int64
	err := r.db.QueryRow(ctx, `
SELECT b.id::text,
       b.ap_cap,
       b.ap_reserved,
       b.ap_spent,
       COALESCE((SELECT SUM(amount) FROM reward_ledger_entries WHERE budget_id = b.id AND currency = 'ap' AND entry_type = 'grant'), 0)
FROM reward_budgets b
WHERE b.id = $1::uuid
`, budgetID).Scan(&rep.BudgetID, &rep.BudgetAPCap, &reserved, &rep.BudgetAPSpent, &rep.LedgerGrantedAP)
	if err != nil {
		return rep, mapError(err)
	}
	rep.WithinCap = reserved+rep.BudgetAPSpent <= rep.BudgetAPCap
	rep.Consistent = rep.WithinCap && rep.BudgetAPSpent == rep.LedgerGrantedAP
	return rep, nil
}

func (r *Repository) ListAchievements(ctx context.Context, userID string) ([]rewards.AchievementItem, error) {
	acct, err := r.EnsureAccount(ctx, rewards.SubjectUser, userID)
	if err != nil {
		return nil, err
	}
	rows, err := r.db.Query(ctx, `
SELECT d.id::text, d.code, d.title, d.description, d.badge_icon,
       COALESCE(d.rule_code, ''), d.min_xp,
       (sa.id IS NOT NULL) AS unlocked,
       sa.unlocked_at
FROM reward_achievement_definitions d
LEFT JOIN reward_student_achievements sa
  ON sa.achievement_id = d.id AND sa.account_id = $1::uuid
WHERE d.status = 'active'
ORDER BY d.sort_order ASC, d.created_at ASC
`, acct.ID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]rewards.AchievementItem, 0)
	for rows.Next() {
		var item rewards.AchievementItem
		if err := rows.Scan(&item.ID, &item.Code, &item.Title, &item.Description, &item.BadgeIcon, &item.RuleCode, &item.MinXP, &item.Unlocked, &item.UnlockedAt); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *Repository) UnlockMatchingAchievements(ctx context.Context, accountID, ruleCode, sourceEventID string, xpBalance int64) error {
	_, err := r.db.Exec(ctx, `
INSERT INTO reward_student_achievements (account_id, achievement_id, source_event_id)
SELECT $1::uuid, d.id, $4
FROM reward_achievement_definitions d
WHERE d.status = 'active'
  AND (
    (d.rule_code IS NOT NULL AND d.rule_code = $2 AND $3 >= d.min_xp)
    OR (d.rule_code IS NULL AND $3 >= d.min_xp)
  )
ON CONFLICT (account_id, achievement_id) DO NOTHING
`, accountID, ruleCode, xpBalance, sourceEventID)
	return err
}
