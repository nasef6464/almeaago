package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	media "github.com/nasef6464/almeaago/internal/media/domain"
)

// validateLessonVideoRefsTx validates the actual asset before creating a
// signable lesson association. Zero assets are allowed for an incomplete draft.
func validateLessonVideoRefsTx(ctx context.Context, tx pgx.Tx, actorUserID string, write content.LessonWrite) error {
	if write.VideoSource != "upload" {
		return nil
	}
	if write.LessonType != content.LessonVideo || write.VideoURL != "" || len(write.AssetIDs) > 1 {
		return content.ErrInvalidAsset
	}
	if len(write.AssetIDs) == 0 {
		return nil
	}
	var asset media.Asset
	var isAdmin bool
	err := tx.QueryRow(ctx, `
		SELECT a.object_key, COALESCE(a.public_url,''), a.mime_type, a.status, COALESCE(a.created_by::text,''),
		       EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=$2::uuid AND ur.role='admin')
		FROM assets a WHERE a.id=$1::uuid FOR SHARE OF a
	`, write.AssetIDs[0], actorUserID).Scan(&asset.ObjectKey, &asset.PublicURL, &asset.MimeType, &asset.Status, &asset.CreatedBy, &isAdmin)
	if errors.Is(err, pgx.ErrNoRows) {
		return content.ErrInvalidAsset
	}
	if err != nil {
		return mapError(err)
	}
	if !media.CanAttachLessonVideo(asset, actorUserID, isAdmin) {
		return content.ErrInvalidAsset
	}
	return nil
}

// Read-side defense: never pass an unrelated asset ID or an ambiguous
// multi-asset association to the generic private-object signer.
func (r *Repository) loadLearnerLessonVideoAssetIDs(ctx context.Context, lessonID string) ([]string, error) {
	return loadLearnerLessonVideoAssetIDs(ctx, r.db, lessonID)
}

type lessonVideoRowQuerier interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func loadLearnerLessonVideoAssetIDs(ctx context.Context, db lessonVideoRowQuerier, lessonID string) ([]string, error) {
	var asset media.Asset
	var id string
	err := db.QueryRow(ctx, `
		SELECT a.id::text, a.object_key, COALESCE(a.public_url,''), a.mime_type, a.status
		FROM lesson_assets la JOIN assets a ON a.id=la.asset_id
		WHERE la.lesson_id=$1::uuid AND la.purpose='video'
		  AND (SELECT count(*) FROM lesson_assets x WHERE x.lesson_id=$1::uuid)=1
	`, lessonID).Scan(&id, &asset.ObjectKey, &asset.PublicURL, &asset.MimeType, &asset.Status)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, content.ErrConflict
	}
	if err != nil {
		return nil, mapError(err)
	}
	if !media.IsLessonVideoAsset(asset) {
		return nil, content.ErrConflict
	}
	return []string{id}, nil
}
