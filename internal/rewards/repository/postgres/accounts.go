package postgres

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/jackc/pgx/v5"

	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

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

// accountForRead returns the account without writing on the common path:
// a plain SELECT (no INSERT attempt, no FOR UPDATE row lock, no transaction).
// Only a genuinely missing account falls back to EnsureAccount, preserving
// first-read creation semantics exactly once.
func (r *Repository) accountForRead(ctx context.Context, subjectType rewards.SubjectType, subjectID string) (rewards.Account, error) {
	column := "user_id"
	if subjectType != rewards.SubjectUser {
		// Mirror ensureAccountTx: any non-user subject is a school account.
		subjectType = rewards.SubjectSchool
		column = "school_id"
	}
	var acct rewards.Account
	err := r.db.QueryRow(ctx, `
SELECT id::text, subject_type, COALESCE(user_id::text,''), COALESCE(school_id::text,''),
       xp_balance, ap_available, ap_pending, ap_reserved, ap_spent, ap_expired, ap_reversed,
       level_code, created_at, updated_at
FROM reward_accounts
WHERE subject_type = $1 AND `+column+` = $2::uuid
`, string(subjectType), subjectID).Scan(
		&acct.ID, &acct.SubjectType, &acct.UserID, &acct.SchoolID,
		&acct.XPBalance, &acct.APAvailable, &acct.APPending, &acct.APReserved,
		&acct.APSpent, &acct.APExpired, &acct.APReversed, &acct.LevelCode,
		&acct.CreatedAt, &acct.UpdatedAt,
	)
	if err == nil {
		return acct, nil
	}
	if err != pgx.ErrNoRows {
		return acct, mapError(err)
	}
	return r.EnsureAccount(ctx, subjectType, subjectID)
}

func (r *Repository) GetAccountSummary(ctx context.Context, subjectType rewards.SubjectType, subjectID string, limit int) (rewards.AccountSummary, error) {
	acct, err := r.accountForRead(ctx, subjectType, subjectID)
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
	summary := rewards.AccountSummary{Account: acct, Entries: entries}
	if subjectType == rewards.SubjectUser {
		err = r.db.QueryRow(ctx, reviewerExists, subjectID).Scan(&summary.CanReviewBudgets)
	}
	return summary, err
}
