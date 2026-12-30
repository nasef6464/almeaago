package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
)

// ActiveSchoolIDsForUser is the Organizations-owned membership projection used by
// Commerce. It intentionally returns IDs only; Commerce does not query membership tables.
func (r *Repository) ActiveSchoolIDsForUser(ctx context.Context, userID string) ([]string, error) {
	rows, err := r.db.Query(ctx, `
SELECT DISTINCT sm.school_id::text
FROM school_memberships sm
JOIN schools s ON s.id=sm.school_id
WHERE sm.user_id=$1::uuid AND sm.status='active' AND s.status='active'
ORDER BY sm.school_id::text
`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]string, 0, 4)
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// ActiveSchoolIDsForLicensedContent projects only the school grants that can
// fund this exact path and content kind. Individual entitlements are outside
// this projection. An older school without a contract retains its established
// Commerce behavior; a saved inactive/expired contract must not fund access.
func (r *Repository) ActiveSchoolIDsForLicensedContent(ctx context.Context, userID, pathID, contentType string) ([]string, error) {
	module := "PATHS_AND_COURSES"
	switch contentType {
	case "banks":
		module = "QUESTION_BANK"
	case "tests", "mock_exams":
		module = "SCHOOL_ASSESSMENTS"
	}
	rows, err := r.db.Query(ctx, `
 WITH RECURSIVE `+SchoolPathLicenseCTE("$2::uuid")+`
 SELECT DISTINCT s.id::text
 FROM school_memberships sm JOIN schools s ON s.id=sm.school_id
 LEFT JOIN school_contracts sc ON sc.school_id=s.id
 WHERE sm.user_id=$1::uuid AND sm.status='active' AND s.status='active'
 AND EXISTS(SELECT 1 FROM lineage)
 AND (sc.id IS NULL OR (
    sc.status='active' AND (sc.valid_from IS NULL OR sc.valid_from<=now())
    AND (sc.valid_until IS NULL OR sc.valid_until>=now())
    AND EXISTS(SELECT 1 FROM school_contract_modules m WHERE m.contract_id=sc.id AND m.module_code=$3 AND m.enabled)
    AND `+SchoolPathLicenseMetadataSQL("sc.metadata")+`
 ))
 ORDER BY s.id::text
 `, userID, pathID, module)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// IsActiveSchoolForCommerce verifies the target school lifecycle without
// letting the Commerce layer mutate school membership.
func (r *Repository) IsActiveSchoolForCommerce(ctx context.Context, schoolID string) (bool, error) {
	var allowed bool
	err := r.db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM schools WHERE id=$1::uuid AND status='active')`, schoolID).Scan(&allowed)
	return allowed, err
}

// LockActiveSchoolMemberForCommerceTx validates current membership inside the
// caller's seat transaction. Follow the existing school-to-account lock order;
// retain the membership row lock until allocation commits or rolls back.
func (r *Repository) LockActiveSchoolMemberForCommerceTx(ctx context.Context, tx pgx.Tx, schoolID, userID string) (bool, error) {
	var id string
	for _, check := range []struct {
		query string
		args  []any
	}{
		{`SELECT id::text FROM schools WHERE id=$1::uuid AND status='active' FOR SHARE`, []any{schoolID}},
		{`SELECT id::text FROM users WHERE id=$1::uuid AND status='active' FOR UPDATE`, []any{userID}},
		{`SELECT id::text FROM school_memberships WHERE school_id=$1::uuid AND user_id=$2::uuid AND status='active' ORDER BY id LIMIT 1 FOR SHARE`, []any{schoolID, userID}},
	} {
		err := tx.QueryRow(ctx, check.query, check.args...).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return false, nil
		}
		if err != nil {
			return false, err
		}
	}
	return true, nil
}
