package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"

	media "github.com/nasef6464/almeaago/internal/media/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

const referencedDraftFigures = `
    SELECT a.id::text,a.object_key,COALESCE(a.sha256,''),a.mime_type,a.size_bytes,a.status,a.verified_at,COALESCE(a.public_url,'')
    FROM assets a WHERE a.object_key LIKE $3 || '%' AND a.id IN
       (SELECT image_asset_id FROM question_versions WHERE question_id=$1::uuid AND version=$2
        UNION SELECT asset_id FROM question_options WHERE question_id=$1::uuid AND version=$2)
`

// Each scoped asset can be released only by approval of its bound revision.
// Keeping the release in the approval transaction protects rollback. Previously
// published revisions keep their release URL for already-pinned attempts.
func releaseDraftFigures(ctx context.Context, tx pgx.Tx, questionID string, version int) error {
	scope := media.DraftFigureScope(questionID, version)
	rows, err := tx.Query(ctx, referencedDraftFigures+` ORDER BY a.id FOR UPDATE OF a`, questionID, version, media.DraftFigurePrefix)
	if err != nil {
		return err
	}
	defer rows.Close()
	var releaseIDs []string
	for rows.Next() {
		var asset media.Asset
		if err := rows.Scan(&asset.ID, &asset.ObjectKey, &asset.SHA256, &asset.MimeType, &asset.SizeBytes, &asset.Status, &asset.VerifiedAt, &asset.PublicURL); err != nil {
			return err
		}
		if asset.SHA256 == "" || asset.ObjectKey != scope+asset.SHA256+".webp" || asset.MimeType != "image/webp" ||
			asset.SizeBytes <= 0 || asset.Status != media.StatusActive || asset.VerifiedAt == nil ||
			(asset.PublicURL != "" && !media.IsReleasedDraftFigure(asset)) {
			return question.ErrConflict
		}
		if asset.PublicURL == "" {
			releaseIDs = append(releaseIDs, asset.ID)
		}
	}
	if err := rows.Err(); err != nil || len(releaseIDs) == 0 {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE assets SET public_url=$2 || id::text WHERE id=ANY($1::text[]::uuid[])`, releaseIDs, media.DraftFigurePath(""))
	return err
}
