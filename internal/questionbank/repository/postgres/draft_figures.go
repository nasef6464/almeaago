package postgres

import (
	"context"
	"github.com/jackc/pgx/v5"
	media "github.com/nasef6464/almeaago/internal/media/domain"
)

// The URL is both a stable application URL and the release flag. It points
// back to a gated handler; the storage object always stays private. Holding
// the question lock and setting the flag in the same transaction prevents
// exposing a figure if approval rolls back. A released URL survives later
// appends so pinned attempts can still load the image they originally used.
func releaseDraftFigures(ctx context.Context, tx pgx.Tx, questionID string, version int) error {
	_, err := tx.Exec(ctx, `
    UPDATE assets SET public_url=$3 || id::text
    WHERE object_key LIKE $4 || '%' AND status='active'
      AND id IN (SELECT image_asset_id FROM question_versions WHERE question_id=$1::uuid AND version=$2
                 UNION SELECT asset_id FROM question_options WHERE question_id=$1::uuid AND version=$2)
 `, questionID, version, media.DraftFigurePath(""), media.DraftFigurePrefix)
	return err
}
