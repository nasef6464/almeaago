package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

// ReleaseDiscountTx settles a rejected request under the caller's payment row lock.
func (r *Repository) ReleaseDiscountTx(ctx context.Context, tx pgx.Tx, requestID string) error {
	return settleDiscountTx(ctx, tx, requestID, "released")
}

func settleDiscountTx(ctx context.Context, tx pgx.Tx, requestID, status string) error {
	var discountID string
	var current string
	err := tx.QueryRow(ctx, `
SELECT discount_id::text,status
FROM commerce_discount_redemptions
WHERE payment_request_id=$1::uuid
FOR UPDATE
`, requestID).Scan(&discountID, &current)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if current != "reserved" {
		return nil
	}
	switch status {
	case "redeemed":
		tag, err := tx.Exec(ctx, `
UPDATE commerce_discount_codes
SET reserved_count=reserved_count-1,redeemed_count=redeemed_count+1,updated_at=now()
WHERE id=$1::uuid AND reserved_count>0
`, discountID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return commerce.ErrConflict
		}
	case "released":
		tag, err := tx.Exec(ctx, `
UPDATE commerce_discount_codes
SET reserved_count=reserved_count-1,updated_at=now()
WHERE id=$1::uuid AND reserved_count>0
`, discountID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return commerce.ErrConflict
		}
	default:
		return commerce.ErrConflict
	}
	_, err = tx.Exec(ctx, `
UPDATE commerce_discount_redemptions SET status=$2,updated_at=now()
WHERE payment_request_id=$1::uuid AND status='reserved'
`, requestID, status)
	return err
}

func grantPaymentEntitlementTx(ctx context.Context, tx pgx.Tx, p commerce.PaymentRequest, sourceType, grantedBy string) error {
	var validityDays *int
	if err := tx.QueryRow(ctx, `
SELECT pk.validity_days
FROM commerce_products cp
LEFT JOIN commerce_packages pk ON pk.product_id=cp.id
WHERE cp.id=$1::uuid
`, p.ProductID).Scan(&validityDays); err != nil {
		return mapError(err)
	}
	_, err := tx.Exec(ctx, `
INSERT INTO commerce_entitlements(
 subject_type,user_id,product_id,source_type,source_id,status,granted_by_user_id,starts_at,expires_at,idempotency_key
) VALUES(
 'user',$1::uuid,$2::uuid,$3,$4,'active',NULLIF($5,'')::uuid,now(),
 CASE WHEN $6::int IS NULL THEN NULL ELSE now()+make_interval(days=>$6) END,
 'payment:'||$4
)
ON CONFLICT(idempotency_key) DO NOTHING
`, p.UserID, p.ProductID, sourceType, p.ID, grantedBy, validityDays)
	return mapError(err)
}

func (r *Repository) ReviewPaymentRequest(ctx context.Context, actor, id string, in commerce.PaymentReview) (commerce.PaymentRequest, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return commerce.PaymentRequest{}, err
	}
	defer tx.Rollback(ctx)
	p, err := scanPayment(tx.QueryRow(ctx, paymentSelect+` WHERE id=$1::uuid FOR UPDATE`, id))
	if err != nil {
		return commerce.PaymentRequest{}, err
	}
	if p.Status != commerce.PaymentPending || p.Revision != in.ExpectedRevision {
		return commerce.PaymentRequest{}, commerce.ErrVersionConflict
	}
	if in.Status == commerce.PaymentPaid {
		if err = grantPaymentEntitlementTx(ctx, tx, p, "payment_request", actor); err != nil {
			return commerce.PaymentRequest{}, err
		}
		if err = settleDiscountTx(ctx, tx, p.ID, "redeemed"); err != nil {
			return commerce.PaymentRequest{}, err
		}
	} else {
		if err = settleDiscountTx(ctx, tx, p.ID, "released"); err != nil {
			return commerce.PaymentRequest{}, err
		}
	}
	_, err = tx.Exec(ctx, `
UPDATE commerce_payment_requests
SET status=$2,paid_at=CASE WHEN $2='paid' THEN now() ELSE NULL END,
    reviewed_by=$3::uuid,reviewed_at=now(),reviewer_notes=$4,approval_evidence=$5,
    revision=revision+1,updated_at=now()
WHERE id=$1::uuid
`, id, string(in.Status), actor, in.ReviewerNotes, in.ApprovalEvidence)
	if err != nil {
		return commerce.PaymentRequest{}, mapError(err)
	}
	if in.Status == commerce.PaymentPaid {
		if err = ensureRevenueEntryTx(ctx, tx, p); err != nil {
			return commerce.PaymentRequest{}, err
		}
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID: actor, Action: "commerce.payment_request.review", ResourceType: "commerce_payment_request", ResourceID: id,
		Metadata: map[string]any{"status": in.Status, "productId": p.ProductID, "amountMinor": p.FinalAmountMinor, "currency": p.Currency},
	}); err != nil {
		return commerce.PaymentRequest{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return commerce.PaymentRequest{}, err
	}
	return r.getPayment(ctx, id)
}

func rejectProviderEventTx(ctx context.Context, tx pgx.Tx, eventID, result string) error {
	if _, err := tx.Exec(ctx, `
UPDATE commerce_provider_events
SET processed_at=now(),processing_result=$2
WHERE id=$1::uuid
`, eventID, result); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *Repository) ApplyProviderEvent(ctx context.Context, provider string, in commerce.ProviderEvent) (commerce.ProviderEventResult, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return commerce.ProviderEventResult{}, err
	}
	defer tx.Rollback(ctx)

	var eventRowID string
	err = tx.QueryRow(ctx, `
INSERT INTO commerce_provider_events(
 provider_code,event_id,payment_request_id,transaction_id,event_status,amount_minor,currency,occurred_at,payload_sha256
) VALUES($1,$2,$3::uuid,$4,$5,$6,NULLIF($7,''),$8,$9)
ON CONFLICT(provider_code,event_id) DO NOTHING
RETURNING id::text
`, provider, in.EventID, in.PaymentRequestID, in.TransactionID, string(in.Status), in.AmountMinor, in.Currency, in.OccurredAt, in.PayloadSHA256).Scan(&eventRowID)
	if errors.Is(err, pgx.ErrNoRows) {
		var existingRequestID string
		if err = tx.QueryRow(ctx, `
SELECT payment_request_id::text FROM commerce_provider_events WHERE provider_code=$1 AND event_id=$2
`, provider, in.EventID).Scan(&existingRequestID); err != nil {
			return commerce.ProviderEventResult{}, mapError(err)
		}
		p, getErr := scanPayment(tx.QueryRow(ctx, paymentSelect+` WHERE id=$1::uuid`, existingRequestID))
		if getErr != nil {
			return commerce.ProviderEventResult{}, getErr
		}
		return commerce.ProviderEventResult{PaymentRequest: p, Duplicate: true}, nil
	}
	if err != nil {
		return commerce.ProviderEventResult{}, mapError(err)
	}

	p, err := scanPayment(tx.QueryRow(ctx, paymentSelect+` WHERE id=$1::uuid FOR UPDATE`, in.PaymentRequestID))
	if err != nil {
		return commerce.ProviderEventResult{}, err
	}
	if p.ProviderCode != provider || (p.GatewayMode != commerce.GatewayWebhook && p.GatewayMode != commerce.GatewayPaymentLink) {
		if commitErr := rejectProviderEventTx(ctx, tx, eventRowID, "rejected_provider_or_mode"); commitErr != nil {
			return commerce.ProviderEventResult{}, commitErr
		}
		return commerce.ProviderEventResult{}, commerce.ErrConflict
	}

	result := "already_" + string(p.Status)
	if p.Status == commerce.PaymentPaid && (in.Status == commerce.ProviderRefunded || in.Status == commerce.ProviderChargeback) {
		result, err = r.applyProviderReversalTx(ctx, tx, p, provider, in)
		if err != nil {
			if errors.Is(err, commerce.ErrConflict) {
				if commitErr := rejectProviderEventTx(ctx, tx, eventRowID, "rejected_reversal_amount_or_state"); commitErr != nil {
					return commerce.ProviderEventResult{}, commitErr
				}
			}
			return commerce.ProviderEventResult{}, err
		}
	}
	if p.Status == commerce.PaymentPending {
		switch in.Status {
		case commerce.ProviderPaid:
			if in.AmountMinor == nil || *in.AmountMinor != p.FinalAmountMinor || in.Currency != p.Currency {
				if commitErr := rejectProviderEventTx(ctx, tx, eventRowID, "rejected_amount_or_currency"); commitErr != nil {
					return commerce.ProviderEventResult{}, commitErr
				}
				return commerce.ProviderEventResult{}, commerce.ErrConflict
			}
			if err = grantPaymentEntitlementTx(ctx, tx, p, "payment_webhook", ""); err != nil {
				return commerce.ProviderEventResult{}, err
			}
			if err = settleDiscountTx(ctx, tx, p.ID, "redeemed"); err != nil {
				return commerce.ProviderEventResult{}, err
			}
			_, err = tx.Exec(ctx, `
UPDATE commerce_payment_requests
SET status='paid',paid_at=now(),provider_transaction_id=$2,revision=revision+1,updated_at=now()
WHERE id=$1::uuid
`, p.ID, in.TransactionID)
			if err == nil {
				err = ensureRevenueEntryTx(ctx, tx, p)
			}
			result = "paid_granted"
		case commerce.ProviderFailed:
			if err = settleDiscountTx(ctx, tx, p.ID, "released"); err != nil {
				return commerce.ProviderEventResult{}, err
			}
			_, err = tx.Exec(ctx, `
UPDATE commerce_payment_requests
SET status='failed',provider_transaction_id=$2,revision=revision+1,updated_at=now()
WHERE id=$1::uuid
`, p.ID, in.TransactionID)
			result = "failed_released"
		case commerce.ProviderCancelled:
			if err = settleDiscountTx(ctx, tx, p.ID, "released"); err != nil {
				return commerce.ProviderEventResult{}, err
			}
			_, err = tx.Exec(ctx, `
UPDATE commerce_payment_requests
SET status='cancelled',provider_transaction_id=$2,revision=revision+1,updated_at=now()
WHERE id=$1::uuid
`, p.ID, in.TransactionID)
			result = "cancelled_released"
		default:
			return commerce.ProviderEventResult{}, commerce.ErrConflict
		}
		if err != nil {
			return commerce.ProviderEventResult{}, mapError(err)
		}
	}

	_, err = tx.Exec(ctx, `
UPDATE commerce_provider_events
SET processed_at=now(),processing_result=$2
WHERE id=$1::uuid
`, eventRowID, result)
	if err != nil {
		return commerce.ProviderEventResult{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return commerce.ProviderEventResult{}, err
	}
	out, err := r.getPayment(ctx, p.ID)
	if err != nil {
		return commerce.ProviderEventResult{}, err
	}
	return commerce.ProviderEventResult{PaymentRequest: out}, nil
}
