package postgres

import (
	"context"

	"github.com/jackc/pgx/v5/pgtype"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

const entitlementSelect = `
SELECT id::text,subject_type,COALESCE(user_id::text,''),COALESCE(school_id::text,''),product_id::text,source_type,source_id,status,COALESCE(granted_by_user_id::text,''),starts_at,expires_at,revoked_at,revoke_reason,idempotency_key,revision,created_at,updated_at
FROM commerce_entitlements
`

func (r *Repository) ListEntitlements(ctx context.Context, page, limit int, subjectType commerce.SubjectType, subjectID string) (commerce.EntitlementPage, error) {
	out := commerce.EntitlementPage{Items: []commerce.Entitlement{}, Page: page, Limit: limit}
	predicate := " WHERE ($1='' OR subject_type=$1) AND ($2='' OR user_id::text=$2 OR school_id::text=$2)"
	if subjectID != "" && commerce.ValidSubjectType(subjectType) {
		// The former text comparison matched only the canonical lowercase UUID.
		// Do not reinterpret noncanonical IDs or introduce a cast error.
		var id pgtype.UUID
		if err := id.Scan(subjectID); err != nil || id.String() != subjectID {
			return out, nil
		}
		switch subjectType {
		case commerce.SubjectSchool:
			predicate = " WHERE subject_type=$1 AND school_id=$2::uuid"
		case commerce.SubjectUser:
			predicate = " WHERE subject_type=$1 AND user_id=$2::uuid"
		}
	}
	rows, err := r.db.Query(ctx, entitlementSelect+predicate+" ORDER BY created_at DESC,id DESC LIMIT $3 OFFSET $4", string(subjectType), subjectID, limit+1, (page-1)*limit)
	if err != nil {
		return commerce.EntitlementPage{}, err
	}
	defer rows.Close()
	for rows.Next() {
		e, x := scanEntitlement(rows)
		if x != nil {
			return out, x
		}
		out.Items = append(out.Items, e)
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	if len(out.Items) > limit {
		out.HasMore = true
		out.Items = out.Items[:limit]
	}
	return out, nil
}
