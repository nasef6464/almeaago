package postgres

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

type discountScanner interface{ Scan(...any) error }

const discountSelect = `
SELECT id::text,code,label,discount_type,percentage_bps,fixed_minor,status,min_amount_minor,
       max_redemptions,reserved_count,redeemed_count,starts_at,expires_at,revision,created_at,updated_at
FROM commerce_discount_codes
`

func scanDiscount(row discountScanner) (commerce.DiscountCode, error) {
	var d commerce.DiscountCode
	err := row.Scan(
		&d.ID, &d.Code, &d.Label, &d.DiscountType, &d.PercentageBPS, &d.FixedMinor, &d.Status,
		&d.MinAmountMinor, &d.MaxRedemptions, &d.ReservedCount, &d.RedeemedCount,
		&d.StartsAt, &d.ExpiresAt, &d.Revision, &d.CreatedAt, &d.UpdatedAt,
	)
	if err != nil {
		return d, mapError(err)
	}
	return d, nil
}

func (r *Repository) loadDiscountScopes(ctx context.Context, ids []string, byID map[string]*commerce.DiscountCode) error {
	if len(ids) == 0 {
		return nil
	}
	rows, err := r.db.Query(ctx, `
SELECT discount_id::text,scope_type,COALESCE(product_id::text,''),COALESCE(product_type,'')
FROM commerce_discount_scopes
WHERE discount_id::text=ANY($1::text[])
ORDER BY discount_id,scope_type,product_id,product_type
`, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var scope commerce.DiscountScope
		if err = rows.Scan(&id, &scope.ScopeType, &scope.ProductID, &scope.ProductType); err != nil {
			return err
		}
		if target := byID[id]; target != nil {
			target.Scopes = append(target.Scopes, scope)
		}
	}
	return rows.Err()
}

func (r *Repository) getDiscount(ctx context.Context, id string) (commerce.DiscountCode, error) {
	d, err := scanDiscount(r.db.QueryRow(ctx, discountSelect+` WHERE id=$1::uuid`, id))
	if err != nil {
		return d, err
	}
	byID := map[string]*commerce.DiscountCode{d.ID: &d}
	if err = r.loadDiscountScopes(ctx, []string{d.ID}, byID); err != nil {
		return commerce.DiscountCode{}, err
	}
	return d, nil
}

func (r *Repository) ListDiscounts(ctx context.Context, page, limit int, status commerce.DiscountStatus, search string) (commerce.DiscountPage, error) {
	rows, err := r.db.Query(ctx, discountSelect+`
WHERE ($1='' OR status=$1)
  AND ($2='' OR code ILIKE '%'||$2||'%' OR label ILIKE '%'||$2||'%')
ORDER BY updated_at DESC,id DESC
LIMIT $3 OFFSET $4
`, string(status), search, limit+1, (page-1)*limit)
	if err != nil {
		return commerce.DiscountPage{}, err
	}
	defer rows.Close()
	out := commerce.DiscountPage{Items: []commerce.DiscountCode{}, Page: page, Limit: limit}
	for rows.Next() {
		d, scanErr := scanDiscount(rows)
		if scanErr != nil {
			return out, scanErr
		}
		out.Items = append(out.Items, d)
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	if len(out.Items) > limit {
		out.HasMore = true
		out.Items = out.Items[:limit]
	}
	ids := make([]string, 0, len(out.Items))
	byID := make(map[string]*commerce.DiscountCode, len(out.Items))
	for i := range out.Items {
		ids = append(ids, out.Items[i].ID)
		byID[out.Items[i].ID] = &out.Items[i]
	}
	if err = r.loadDiscountScopes(ctx, ids, byID); err != nil {
		return out, err
	}
	return out, nil
}

func insertDiscountScopes(ctx context.Context, tx pgx.Tx, id string, scopes []commerce.DiscountScope) error {
	for _, scope := range scopes {
		_, err := tx.Exec(ctx, `
INSERT INTO commerce_discount_scopes(discount_id,scope_type,product_id,product_type)
VALUES($1::uuid,$2,NULLIF($3,'')::uuid,NULLIF($4,''))
`, id, string(scope.ScopeType), scope.ProductID, string(scope.ProductType))
		if err != nil {
			return mapError(err)
		}
	}
	return nil
}

func (r *Repository) CreateDiscount(ctx context.Context, actor string, w commerce.DiscountWrite) (commerce.DiscountCode, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return commerce.DiscountCode{}, err
	}
	defer tx.Rollback(ctx)
	var id string
	err = tx.QueryRow(ctx, `
INSERT INTO commerce_discount_codes(
  code,label,discount_type,percentage_bps,fixed_minor,status,min_amount_minor,max_redemptions,
  starts_at,expires_at,created_by
) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::uuid)
RETURNING id::text
`, w.Code, w.Label, string(w.DiscountType), w.PercentageBPS, w.FixedMinor, string(w.Status),
		w.MinAmountMinor, w.MaxRedemptions, w.StartsAt, w.ExpiresAt, actor).Scan(&id)
	if err != nil {
		return commerce.DiscountCode{}, mapError(err)
	}
	if err = insertDiscountScopes(ctx, tx, id, w.Scopes); err != nil {
		return commerce.DiscountCode{}, err
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID: actor, Action: "commerce.discount.create", ResourceType: "commerce_discount", ResourceID: id,
		Metadata: map[string]any{"code": w.Code, "type": w.DiscountType, "scopeCount": len(w.Scopes)},
	}); err != nil {
		return commerce.DiscountCode{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return commerce.DiscountCode{}, err
	}
	return r.getDiscount(ctx, id)
}

func (r *Repository) UpdateDiscount(ctx context.Context, actor, id string, expected int, w commerce.DiscountWrite) (commerce.DiscountCode, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return commerce.DiscountCode{}, err
	}
	defer tx.Rollback(ctx)
	tag, err := tx.Exec(ctx, `
UPDATE commerce_discount_codes
SET code=$3,label=$4,discount_type=$5,percentage_bps=$6,fixed_minor=$7,status=$8,
    min_amount_minor=$9,max_redemptions=$10,starts_at=$11,expires_at=$12,
    revision=revision+1,updated_at=now()
WHERE id=$1::uuid AND revision=$2
  AND ($10=0 OR $10>=reserved_count+redeemed_count)
`, id, expected, w.Code, w.Label, string(w.DiscountType), w.PercentageBPS, w.FixedMinor,
		string(w.Status), w.MinAmountMinor, w.MaxRedemptions, w.StartsAt, w.ExpiresAt)
	if err != nil {
		return commerce.DiscountCode{}, mapError(err)
	}
	if tag.RowsAffected() == 0 {
		return commerce.DiscountCode{}, commerce.ErrVersionConflict
	}
	if _, err = tx.Exec(ctx, `DELETE FROM commerce_discount_scopes WHERE discount_id=$1::uuid`, id); err != nil {
		return commerce.DiscountCode{}, err
	}
	if err = insertDiscountScopes(ctx, tx, id, w.Scopes); err != nil {
		return commerce.DiscountCode{}, err
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID: actor, Action: "commerce.discount.update", ResourceType: "commerce_discount", ResourceID: id,
		Metadata: map[string]any{"revision": expected + 1, "status": w.Status},
	}); err != nil {
		return commerce.DiscountCode{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return commerce.DiscountCode{}, err
	}
	return r.getDiscount(ctx, id)
}

func percentDiscount(price int64, bps int) int64 {
	whole := (price / 10000) * int64(bps)
	fraction := ((price % 10000) * int64(bps)) / 10000
	return whole + fraction
}

type resolvedDiscount struct {
	ID     string
	Code   string
	Label  string
	Amount int64
}

func resolveDiscountTx(ctx context.Context, tx pgx.Tx, p checkoutProduct, code string, lock bool) (resolvedDiscount, bool, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if code == "" {
		return resolvedDiscount{}, false, nil
	}
	var d resolvedDiscount
	var kind commerce.DiscountType
	var percentage *int
	var fixed *int64
	var minAmount int64
	var max, reserved, redeemed int
	sql := `
SELECT d.id::text,d.code,d.label,d.discount_type,d.percentage_bps,d.fixed_minor,d.min_amount_minor,
       d.max_redemptions,d.reserved_count,d.redeemed_count
FROM commerce_discount_codes d
WHERE d.code=$1
  AND d.status='active'
  AND (d.starts_at IS NULL OR d.starts_at<=now())
  AND (d.expires_at IS NULL OR d.expires_at>now())
  AND EXISTS(
    SELECT 1 FROM commerce_discount_scopes s
    WHERE s.discount_id=d.id
      AND (
        s.scope_type='all'
        OR (s.scope_type='product' AND s.product_id=$2::uuid)
        OR (s.scope_type='product_type' AND s.product_type=$3)
      )
  )
`
	if lock {
		sql += " FOR UPDATE"
	}
	err := tx.QueryRow(ctx, sql, code, p.ID, string(p.ProductType)).Scan(
		&d.ID, &d.Code, &d.Label, &kind, &percentage, &fixed, &minAmount, &max, &reserved, &redeemed,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return resolvedDiscount{}, false, nil
	}
	if err != nil {
		return resolvedDiscount{}, false, err
	}
	if p.PriceMinor < minAmount || (max > 0 && reserved+redeemed >= max) {
		return resolvedDiscount{}, false, nil
	}
	switch kind {
	case commerce.DiscountPercentage:
		if percentage == nil {
			return resolvedDiscount{}, false, commerce.ErrConflict
		}
		d.Amount = percentDiscount(p.PriceMinor, *percentage)
	case commerce.DiscountFixed:
		if fixed == nil {
			return resolvedDiscount{}, false, commerce.ErrConflict
		}
		d.Amount = *fixed
	default:
		return resolvedDiscount{}, false, commerce.ErrConflict
	}
	if d.Amount > p.PriceMinor {
		d.Amount = p.PriceMinor
	}
	if d.Amount < 1 || p.PriceMinor-d.Amount < 1 {
		return resolvedDiscount{}, false, nil
	}
	return d, true, nil
}
