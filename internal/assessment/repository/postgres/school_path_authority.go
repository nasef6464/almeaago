package postgres

import (
	"context"
	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
)

func schoolAssessmentPathLicensed(ctx context.Context, tx pgx.Tx, school, path string) error {
	allowed, err := orgpg.LockSchoolPathLicense(ctx, tx, school, path, "SCHOOL_ASSESSMENTS")
	if err != nil {
		return err
	}
	if !allowed {
		return assessment.ErrConflict
	}
	return nil
}

// Platform administration is not contracted school staff authoring. Resolve
// that existing authority from persisted roles, never a client-supplied flag.
// Non-admin school ownership requires current management scope and license.
func authorizeSchoolOwnedPathTx(ctx context.Context, tx pgx.Tx, actor, school, path string) error {
	if school == "" {
		return nil
	}
	var admin bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=$1::uuid AND role='admin')`, actor).Scan(&admin); err != nil {
		return err
	}
	if admin {
		return nil
	}
	allowed, err := canManageSchoolScope(ctx, tx, actor, school)
	if err != nil {
		return err
	}
	if !allowed {
		return assessment.ErrConflict
	}
	return schoolAssessmentPathLicensed(ctx, tx, school, path)
}

// A published school-owned definition can become newly visible only under
// the same current school staff authority. Historic attempts remain intact.
func authorizeSchoolOwnedPublicationTx(ctx context.Context, tx pgx.Tx, actor, id, school string) error {
	if school == "" {
		return nil
	}
	var path string
	err := tx.QueryRow(ctx, `SELECT v.path_id::text
	  FROM assessments a JOIN assessment_versions v ON v.assessment_id=a.id AND v.version=a.current_version
	  WHERE a.id=$1::uuid`, id).Scan(&path)
	if err != nil {
		return mapError(err)
	}
	return authorizeSchoolOwnedPathTx(ctx, tx, actor, school, path)
}
