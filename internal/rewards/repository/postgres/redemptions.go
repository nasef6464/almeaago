package postgres

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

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
