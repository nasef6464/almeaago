package postgres

import (
	"context"
	"errors"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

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
