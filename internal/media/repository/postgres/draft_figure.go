package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	media "github.com/nasef6464/almeaago/internal/media/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

const draftFigureTargetQuery = `
    SELECT current_version FROM questions
    WHERE id=$1::uuid AND owner_type='platform' AND workflow_status IN ('approved','pending_review','rejected','draft')
`

func (r *Repository) CheckDraftFigureTarget(ctx context.Context, questionID string, version int) error {
	return checkDraftFigureTarget(r.db.QueryRow(ctx, draftFigureTargetQuery, questionID), version)
}

func checkDraftFigureTarget(row pgx.Row, version int) error {
	var current int
	if err := row.Scan(&current); errors.Is(err, pgx.ErrNoRows) {
		return media.ErrNotFound
	} else if err != nil {
		return mapError(err)
	}
	if version < 2 || current != version-1 {
		return media.ErrConflict
	}
	return nil
}

func (r *Repository) RegisterDraftFigure(ctx context.Context, actorID, questionID string, version int, figure media.ReserveRequest) (media.Asset, error) {
	if figure.ObjectKey != media.DraftFigureScope(questionID, version)+figure.SHA256+".webp" || figure.PublicURL != "" || figure.MimeType != "image/webp" {
		return media.Asset{}, media.ErrConflict
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return media.Asset{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if version == 1 {
		if err := checkCreationTarget(tx.QueryRow(ctx, creationTargetQuery+" FOR UPDATE", questionID, actorID)); err != nil {
			return media.Asset{}, err
		}
	} else if err := checkDraftFigureTarget(tx.QueryRow(ctx, draftFigureTargetQuery+" FOR UPDATE", questionID), version); err != nil {
		return media.Asset{}, err
	}
	const columns = `id::text, object_key, COALESCE(public_url,''), mime_type, size_bytes,
                     COALESCE(sha256,''), version, status, COALESCE(created_by::text,''), upload_expires_at, verified_at, created_at`
	asset, err := scanAsset(tx.QueryRow(ctx, `
        INSERT INTO assets(object_key,mime_type,size_bytes,sha256,status,created_by,verified_at)
        VALUES ($1,$2,$3,$4,'active',$5::uuid,now())
        ON CONFLICT (object_key) DO NOTHING RETURNING `+columns,
		figure.ObjectKey, figure.MimeType, figure.SizeBytes, figure.SHA256, actorID))
	if errors.Is(err, media.ErrNotFound) {
		asset, err = scanAsset(tx.QueryRow(ctx, `SELECT `+columns+` FROM assets WHERE object_key=$1`, figure.ObjectKey))
		if err != nil {
			return media.Asset{}, err
		}
		if asset.Status != media.StatusActive || asset.VerifiedAt == nil || asset.PublicURL != "" || asset.SizeBytes != figure.SizeBytes || asset.SHA256 != figure.SHA256 || asset.MimeType != figure.MimeType {
			return media.Asset{}, media.ErrConflict
		}
	} else if err != nil {
		return media.Asset{}, mapError(err)
	} else if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID: actorID, Action: "media.draft_figure.verified", ResourceType: "asset", ResourceID: asset.ID,
		Metadata: map[string]any{"questionId": questionID, "revision": version, "sha256": figure.SHA256},
	}); err != nil {
		return media.Asset{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return media.Asset{}, fmt.Errorf("register draft figure: %w", err)
	}
	return asset, nil
}

// ResolveDraftFigureStorageKey is called only after authorization against the
// requested release identity. A carry-forward alias never inherits the old URL.
func (r *Repository) ResolveDraftFigureStorageKey(ctx context.Context, asset media.Asset) (string, error) {
	var key string
	err := r.db.QueryRow(ctx, `
        SELECT COALESCE(src.object_key,a.object_key) FROM assets a
        LEFT JOIN draft_figure_storage_aliases m ON m.asset_id=a.id
        LEFT JOIN assets src ON src.id=m.source_asset_id
        WHERE a.id=$1::uuid AND a.status='active' AND a.verified_at IS NOT NULL AND a.object_key=$2
          AND (m.asset_id IS NULL OR (src.id IS NOT NULL AND src.sha256=a.sha256 AND src.size_bytes=a.size_bytes
               AND src.mime_type=a.mime_type AND src.verified_at IS NOT NULL AND NOT EXISTS
               (SELECT 1 FROM draft_figure_storage_aliases chain WHERE chain.asset_id=src.id)))
    `, asset.ID, asset.ObjectKey).Scan(&key)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", media.ErrNotFound
	}
	if err != nil {
		return "", mapError(err)
	}
	parts := strings.Split(strings.TrimPrefix(asset.ObjectKey, media.DraftFigurePrefix), "/")
	if len(parts) != 3 || !strings.HasPrefix(key, media.DraftFigurePrefix+parts[0]+"/") || !strings.HasSuffix(key, "/"+asset.SHA256+".webp") {
		return "", media.ErrConflict
	}
	return key, nil
}

const creationTargetQuery = `SELECT id::text FROM question_creation_reservations WHERE id=$1::uuid AND actor_id=$2::uuid AND expires_at>now() AND NOT EXISTS (SELECT 1 FROM questions WHERE id=$1::uuid)`

func checkCreationTarget(row pgx.Row) error {
	var id string
	if err := row.Scan(&id); errors.Is(err, pgx.ErrNoRows) {
		return media.ErrNotFound
	} else if err != nil {
		return mapError(err)
	}
	return nil
}
func (r *Repository) CheckCreationFigureTarget(ctx context.Context, actorID, questionID string) error {
	return checkCreationTarget(r.db.QueryRow(ctx, creationTargetQuery, questionID, actorID))
}

func (r *Repository) CheckInitialFigureRead(ctx context.Context, actorID, questionID, assetID string) error {
	var allowed bool
	err := r.db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM question_creation_reservations WHERE id=$2::uuid AND actor_id=$1::uuid AND expires_at>now())
 OR EXISTS(SELECT 1 FROM question_versions WHERE question_id=$2::uuid AND version=1 AND image_asset_id=$3::uuid)
 OR EXISTS(SELECT 1 FROM question_options WHERE question_id=$2::uuid AND version=1 AND asset_id=$3::uuid)`, actorID, questionID, assetID).Scan(&allowed)
	if err != nil {
		return mapError(err)
	}
	if !allowed {
		return media.ErrNotFound
	}
	return nil
}
