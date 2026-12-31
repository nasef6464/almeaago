package postgres

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/jackc/pgx/v5"

	content "github.com/nasef6464/almeaago/internal/content/domain"
)

// Read current scope and grants in one snapshot. A missing row is distinct
// from explicit denials: older scoped authors never had a permissions row.
func (r *Repository) TrainerAuthorAccess(ctx context.Context, userID, pathID, subjectID string) (bool, *content.TrainerPermissions, error) {
	var raw []byte
	err := r.db.QueryRow(ctx, `
		SELECT CASE WHEN tp.user_id IS NOT NULL THEN COALESCE(tp.permissions,'{}'::jsonb) END
		FROM users u
		JOIN user_roles ur ON ur.user_id=u.id AND ur.role='teacher'
		JOIN paths p ON p.id=$2::uuid AND p.status='active'
		JOIN subjects s ON s.id=$3::uuid AND s.path_id=p.id AND s.status='active'
		LEFT JOIN content_trainer_permissions tp ON tp.user_id=u.id
		WHERE u.id=$1::uuid AND u.status='active'
		  AND (EXISTS(SELECT 1 FROM content_trainer_path_scopes ps WHERE ps.user_id=u.id AND ps.path_id=p.id)
		    OR EXISTS(SELECT 1 FROM content_trainer_subject_scopes ss WHERE ss.user_id=u.id AND ss.subject_id=s.id))
		`, userID, pathID, subjectID).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil, nil
	}
	if err != nil {
		return false, nil, mapError(err)
	}
	if raw == nil {
		return true, nil, nil
	}
	var grants content.TrainerPermissions
	if err := json.Unmarshal(raw, &grants); err != nil {
		return true, &content.TrainerPermissions{}, nil
	}
	return true, &grants, nil
}

// CanAuthor is the scope-only contract used by unrelated callers.
func (r *Repository) CanAuthor(ctx context.Context, userID, pathID, subjectID string) (bool, error) {
	scoped, _, err := r.TrainerAuthorAccess(ctx, userID, pathID, subjectID)
	return scoped, err
}

func (r *Repository) CanReviewQuestions(ctx context.Context, userID, pathID, subjectID string) (bool, error) {
	scoped, grants, err := r.TrainerAuthorAccess(ctx, userID, pathID, subjectID)
	return scoped && grants != nil && grants.ManageQuestions && grants.CanPublish, err
}
