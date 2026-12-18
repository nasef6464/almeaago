package postgres

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

type checkoutProduct struct {
	ID          string
	ProductType commerce.ProductType
	Name        string
	Status      commerce.ProductStatus
	AccessMode  commerce.AccessMode
	PriceMinor  int64
	Currency    string
	Revision    int
	Visible     bool
}

func loadCheckoutProduct(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, id string, lock bool) (checkoutProduct, error) {
	var p checkoutProduct
	sql := `
SELECT id::text,product_type,name,status,access_mode,price_minor,currency,revision,is_visible
FROM commerce_products
WHERE id=$1::uuid
`
	if lock {
		sql += " FOR SHARE"
	}
	err := q.QueryRow(ctx, sql, id).Scan(
		&p.ID, &p.ProductType, &p.Name, &p.Status, &p.AccessMode, &p.PriceMinor, &p.Currency, &p.Revision, &p.Visible,
	)
	if err != nil {
		return p, mapError(err)
	}
	if p.Status != commerce.ProductActive || !p.Visible || p.AccessMode != commerce.AccessPaid || p.PriceMinor <= 0 {
		return p, commerce.ErrConflict
	}
	return p, nil
}

func (r *Repository) PreviewDiscount(ctx context.Context, productID, code string) (commerce.DiscountPreview, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return commerce.DiscountPreview{}, err
	}
	defer tx.Rollback(ctx)
	p, err := loadCheckoutProduct(ctx, tx, productID, false)
	if err != nil {
		return commerce.DiscountPreview{}, err
	}
	d, ok, err := resolveDiscountTx(ctx, tx, p, code, false)
	if err != nil {
		return commerce.DiscountPreview{}, err
	}
	out := commerce.DiscountPreview{
		Valid: ok, Code: strings.ToUpper(strings.TrimSpace(code)), OriginalAmountMinor: p.PriceMinor,
		FinalAmountMinor: p.PriceMinor, Currency: p.Currency,
	}
	if ok {
		out.Code = d.Code
		out.Label = d.Label
		out.DiscountAmountMinor = d.Amount
		out.FinalAmountMinor = p.PriceMinor - d.Amount
	} else {
		out.Message = "كود الخصم غير متاح لهذا المنتج."
	}
	return out, nil
}

const paymentSelect = `
SELECT id::text,user_id::text,product_id::text,product_revision,product_name,original_amount_minor,
       discount_amount_minor,final_amount_minor,currency,COALESCE(discount_id::text,''),discount_code,
       payment_method,gateway_mode,provider_code,status,idempotency_key,transfer_sender_name,transfer_sender_bank,transfer_reference,transfer_receipt_url,provider_transaction_id,
       provider_session_id,provider_redirect_url,provider_session_status,
       COALESCE(revenue_course_id::text,''),COALESCE(revenue_trainer_user_id::text,''),revenue_share_percentage,
       paid_at,COALESCE(reviewed_by::text,''),reviewed_at,reviewer_notes,approval_evidence,revision,created_at,updated_at
FROM commerce_payment_requests
`

func scanPayment(row scanner) (commerce.PaymentRequest, error) {
	var p commerce.PaymentRequest
	err := row.Scan(
		&p.ID, &p.UserID, &p.ProductID, &p.ProductRevision, &p.ProductName, &p.OriginalAmountMinor,
		&p.DiscountAmountMinor, &p.FinalAmountMinor, &p.Currency, &p.DiscountID, &p.DiscountCode,
		&p.PaymentMethod, &p.GatewayMode, &p.ProviderCode, &p.Status, &p.IdempotencyKey,
		&p.TransferSenderName, &p.TransferSenderBank, &p.TransferReference, &p.TransferReceiptURL,
		&p.ProviderTransactionID, &p.ProviderSessionID, &p.ProviderRedirectURL, &p.ProviderSessionStatus,
		&p.RevenueCourseID, &p.RevenueTrainerUserID, &p.RevenueSharePercentage,
		&p.PaidAt, &p.ReviewedBy, &p.ReviewedAt, &p.ReviewerNotes,
		&p.ApprovalEvidence, &p.Revision, &p.CreatedAt, &p.UpdatedAt,
	)
	if err != nil {
		return p, mapError(err)
	}
	return p, nil
}

func (r *Repository) getPayment(ctx context.Context, id string) (commerce.PaymentRequest, error) {
	return scanPayment(r.db.QueryRow(ctx, paymentSelect+` WHERE id=$1::uuid`, id))
}

func (r *Repository) FindUserPaymentRequest(ctx context.Context, userID, key string) (commerce.PaymentRequest, error) {
	return scanPayment(r.db.QueryRow(ctx, paymentSelect+` WHERE user_id=$1::uuid AND idempotency_key=$2`, userID, key))
}

func (r *Repository) CreatePaymentRequest(ctx context.Context, userID string, in commerce.CheckoutCreate, policy commerce.CheckoutPolicy, revenue commerce.RevenuePolicySnapshot) (commerce.PaymentRequest, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return commerce.PaymentRequest{}, err
	}
	defer tx.Rollback(ctx)

	existing, err := scanPayment(tx.QueryRow(ctx, paymentSelect+` WHERE user_id=$1::uuid AND idempotency_key=$2`, userID, in.IdempotencyKey))
	if err == nil {
		if existing.ProductID != in.ProductID || existing.PaymentMethod != in.PaymentMethod || existing.DiscountCode != in.DiscountCode || existing.TransferSenderName != in.TransferSenderName || existing.TransferSenderBank != in.TransferSenderBank || existing.TransferReference != in.TransferReference || existing.TransferReceiptURL != in.TransferReceiptURL {
			return commerce.PaymentRequest{}, commerce.ErrConflict
		}
		return existing, nil
	}
	if !errors.Is(err, commerce.ErrNotFound) {
		return commerce.PaymentRequest{}, err
	}

	p, err := loadCheckoutProduct(ctx, tx, in.ProductID, true)
	if err != nil {
		return commerce.PaymentRequest{}, err
	}
	discount, hasDiscount, err := resolveDiscountTx(ctx, tx, p, in.DiscountCode, true)
	if err != nil {
		return commerce.PaymentRequest{}, err
	}
	if in.DiscountCode != "" && !hasDiscount {
		return commerce.PaymentRequest{}, commerce.ErrConflict
	}
	discountAmount := int64(0)
	discountID := ""
	discountCode := ""
	if hasDiscount {
		discountAmount = discount.Amount
		discountID = discount.ID
		discountCode = discount.Code
	}
	finalAmount := p.PriceMinor - discountAmount
	if finalAmount < 1 {
		return commerce.PaymentRequest{}, commerce.ErrConflict
	}

	var id string
	err = tx.QueryRow(ctx, `
INSERT INTO commerce_payment_requests(
  user_id,product_id,product_revision,product_name,original_amount_minor,discount_amount_minor,
  final_amount_minor,currency,discount_id,discount_code,payment_method,gateway_mode,provider_code,idempotency_key,
  revenue_course_id,revenue_trainer_user_id,revenue_share_percentage,
  transfer_sender_name,transfer_sender_bank,transfer_reference,transfer_receipt_url
) VALUES(
  $1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,NULLIF($9,'')::uuid,$10,$11,$12,$13,$14,
  NULLIF($15,'')::uuid,NULLIF($16,'')::uuid,$17,$18,$19,$20,$21
)
ON CONFLICT(user_id,idempotency_key) DO NOTHING
RETURNING id::text
`, userID, p.ID, p.Revision, p.Name, p.PriceMinor, discountAmount, finalAmount, p.Currency,
		discountID, discountCode, string(in.PaymentMethod), string(policy.GatewayMode), policy.ProviderCode, in.IdempotencyKey,
		revenue.CourseID, revenue.TrainerUserID, revenue.RevenueSharePercentage,
		in.TransferSenderName, in.TransferSenderBank, in.TransferReference, in.TransferReceiptURL).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		existing, getErr := scanPayment(tx.QueryRow(ctx, paymentSelect+` WHERE user_id=$1::uuid AND idempotency_key=$2`, userID, in.IdempotencyKey))
		if getErr != nil {
			return commerce.PaymentRequest{}, getErr
		}
		if existing.ProductID != in.ProductID || existing.PaymentMethod != in.PaymentMethod || existing.DiscountCode != discountCode || existing.TransferSenderName != in.TransferSenderName || existing.TransferSenderBank != in.TransferSenderBank || existing.TransferReference != in.TransferReference || existing.TransferReceiptURL != in.TransferReceiptURL {
			return commerce.PaymentRequest{}, commerce.ErrConflict
		}
		return existing, nil
	}
	if err != nil {
		return commerce.PaymentRequest{}, mapError(err)
	}
	if hasDiscount {
		tag, reserveErr := tx.Exec(ctx, `
UPDATE commerce_discount_codes
SET reserved_count=reserved_count+1,updated_at=now()
WHERE id=$1::uuid
  AND (max_redemptions=0 OR reserved_count+redeemed_count<max_redemptions)
`, discount.ID)
		if reserveErr != nil {
			return commerce.PaymentRequest{}, mapError(reserveErr)
		}
		if tag.RowsAffected() == 0 {
			return commerce.PaymentRequest{}, commerce.ErrConflict
		}
		if _, reserveErr = tx.Exec(ctx, `
INSERT INTO commerce_discount_redemptions(discount_id,payment_request_id,user_id,status)
VALUES($1::uuid,$2::uuid,$3::uuid,'reserved')
`, discount.ID, id, userID); reserveErr != nil {
			return commerce.PaymentRequest{}, mapError(reserveErr)
		}
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID: userID, Action: "commerce.payment_request.create", ResourceType: "commerce_payment_request", ResourceID: id,
		Metadata: map[string]any{
			"productId": p.ID, "productRevision": p.Revision, "amountMinor": finalAmount,
			"currency": p.Currency, "discountCode": discountCode, "gatewayMode": policy.GatewayMode,
		},
	}); err != nil {
		return commerce.PaymentRequest{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return commerce.PaymentRequest{}, err
	}
	return r.getPayment(ctx, id)
}

func scanPaymentPage(rows pgx.Rows, page, limit int) (commerce.PaymentRequestPage, error) {
	out := commerce.PaymentRequestPage{Items: []commerce.PaymentRequest{}, Page: page, Limit: limit}
	for rows.Next() {
		p, scanErr := scanPayment(rows)
		if scanErr != nil {
			return out, scanErr
		}
		out.Items = append(out.Items, p)
	}
	if err := rows.Err(); err != nil {
		return out, err
	}
	if len(out.Items) > limit {
		out.HasMore = true
		out.Items = out.Items[:limit]
	}
	return out, nil
}

func (r *Repository) ListUserPaymentRequests(ctx context.Context, userID string, page, limit int) (commerce.PaymentRequestPage, error) {
	rows, err := r.db.Query(ctx, paymentSelect+`
WHERE user_id=$1::uuid
ORDER BY created_at DESC,id DESC
LIMIT $2 OFFSET $3
`, userID, limit+1, (page-1)*limit)
	if err != nil {
		return commerce.PaymentRequestPage{}, err
	}
	defer rows.Close()
	return scanPaymentPage(rows, page, limit)
}

func (r *Repository) ListAdminPaymentRequests(ctx context.Context, page, limit int, status commerce.PaymentStatus) (commerce.PaymentRequestPage, error) {
	rows, err := r.db.Query(ctx, paymentSelect+`
WHERE ($1='' OR status=$1)
ORDER BY created_at DESC,id DESC
LIMIT $2 OFFSET $3
`, string(status), limit+1, (page-1)*limit)
	if err != nil {
		return commerce.PaymentRequestPage{}, err
	}
	defer rows.Close()
	return scanPaymentPage(rows, page, limit)
}
