package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	media "github.com/nasef6464/almeaago/internal/media/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

// figureSourceUnavailable reports whether err is PostgreSQL undefined_table
// for question_figure_sources: the API binary deployed before migration
// 000118 ran. Deploy order is migration first; until it lands, reads behave
// as "no saved source" and writes fail explicitly as unavailable (503),
// never as an opaque 500, so drawing insert/restore degrade honestly.
func figureSourceUnavailable(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "42P01"
}

// Sources follow immutable asset IDs. Retrying the same upload is harmless.
func (r *Repository) FigureSource(ctx context.Context, id string, data []byte) ([]byte, error) {
	if data == nil {
		var source []byte
		err := r.db.QueryRow(ctx, "SELECT source_json FROM question_figure_sources WHERE asset_id=$1", id).Scan(&source)
		if errors.Is(err, pgx.ErrNoRows) || figureSourceUnavailable(err) {
			return nil, media.ErrNotFound
		}
		return source, err
	}
	result, err := r.db.Exec(ctx, `INSERT INTO question_figure_sources(asset_id,source_json)
   SELECT id,$2 FROM assets WHERE id=$1 AND status='active' AND verified_at IS NOT NULL
   ON CONFLICT (asset_id) DO NOTHING`, id, data)
	if figureSourceUnavailable(err) {
		return nil, media.ErrUnavailable
	}
	if err != nil {
		return nil, err
	}
	if result.RowsAffected() == 0 {
		var same bool
		if err = r.db.QueryRow(ctx, "SELECT source_json=$2 FROM question_figure_sources WHERE asset_id=$1", id, data).Scan(&same); figureSourceUnavailable(err) {
			return nil, media.ErrUnavailable
		} else if err != nil || !same {
			return nil, media.ErrConflict
		}
	}
	return data, nil
}

type AuditWriter interface {
	WriteTx(ctx context.Context, tx pgx.Tx, event operations.AuditEvent) error
}

type Repository struct {
	db    *pgxpool.Pool
	audit AuditWriter
}

func New(db *pgxpool.Pool, audit AuditWriter) *Repository {
	return &Repository{db: db, audit: audit}
}

func (r *Repository) FindLiveBySHA(ctx context.Context, sha256 string) (media.Asset, error) {
	row := r.db.QueryRow(ctx, `
		SELECT
			id::text, object_key, COALESCE(public_url,''), mime_type, size_bytes,
			COALESCE(sha256,''), version, status, COALESCE(created_by::text,''),
			upload_expires_at, verified_at, created_at
		FROM assets
		WHERE sha256=$1
		  AND object_key NOT LIKE $2 || '%'
		  AND status IN ('pending_upload','active')
		ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, created_at
		LIMIT 1
	`, sha256, media.DraftFigurePrefix)
	return scanAsset(row)
}

func (r *Repository) Reserve(ctx context.Context, actorUserID string, request media.ReserveRequest) (media.Asset, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return media.Asset{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	row := tx.QueryRow(ctx, `
		INSERT INTO assets (
			object_key, public_url, mime_type, size_bytes, sha256, version, status,
			created_by, upload_expires_at
		)
		VALUES ($1,NULLIF($2,''),$3,$4,$5,1,'pending_upload',$6::uuid,$7)
		RETURNING
			id::text, object_key, COALESCE(public_url,''), mime_type, size_bytes,
			COALESCE(sha256,''), version, status, COALESCE(created_by::text,''),
			upload_expires_at, verified_at, created_at
	`, request.ObjectKey, request.PublicURL, request.MimeType, request.SizeBytes, request.SHA256, actorUserID, request.UploadExpiresAt)
	asset, err := scanAsset(row)
	if err != nil {
		return media.Asset{}, mapError(err)
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       "media.upload.reserve",
		ResourceType: "asset",
		ResourceID:   asset.ID,
		Metadata: map[string]any{
			"objectKey": request.ObjectKey,
			"mimeType":  request.MimeType,
			"sizeBytes": request.SizeBytes,
			"sha256":    request.SHA256,
		},
	}); err != nil {
		return media.Asset{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return media.Asset{}, err
	}
	return asset, nil
}

func (r *Repository) RefreshPending(ctx context.Context, actorUserID, assetID string, expiresAt time.Time, transferOwnership, adminOverride bool) (media.Asset, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return media.Asset{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// The guard is re-checked in the UPDATE itself so a takeover cannot steal
	// a reservation that its owner refreshed after the service read it:
	// ownership only moves while the previous window is still expired, and a
	// non-owner refresh needs that expiry or an explicit admin override.
	row := tx.QueryRow(ctx, `
		UPDATE assets
		SET upload_expires_at=$2,
		    created_by=CASE WHEN $4 THEN $3::uuid ELSE created_by END
		WHERE id=$1::uuid
		  AND status='pending_upload'
		  AND (created_by=$3::uuid
		       OR $5
		       OR ($4 AND (upload_expires_at IS NULL OR upload_expires_at<=now())))
		RETURNING
			id::text, object_key, COALESCE(public_url,''), mime_type, size_bytes,
			COALESCE(sha256,''), version, status, COALESCE(created_by::text,''),
			upload_expires_at, verified_at, created_at
	`, assetID, expiresAt, actorUserID, transferOwnership, adminOverride)
	asset, err := scanAsset(row)
	if err != nil {
		return media.Asset{}, mapError(err)
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       "media.upload.refresh",
		ResourceType: "asset",
		ResourceID:   asset.ID,
		Metadata:     map[string]any{"uploadExpiresAt": expiresAt, "takeover": transferOwnership},
	}); err != nil {
		return media.Asset{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return media.Asset{}, err
	}
	return asset, nil
}

func (r *Repository) Get(ctx context.Context, assetID string) (media.Asset, error) {
	return scanAsset(r.db.QueryRow(ctx, `
		SELECT
			id::text, object_key, COALESCE(public_url,''), mime_type, size_bytes,
			COALESCE(sha256,''), version, status, COALESCE(created_by::text,''),
			upload_expires_at, verified_at, created_at
		FROM assets
		WHERE id=$1::uuid
	`, assetID))
}

func (r *Repository) Activate(ctx context.Context, actorUserID, assetID string, adminOverride bool, info media.ObjectInfo) (media.Asset, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return media.Asset{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Ownership and the upload window are re-checked in the UPDATE itself,
	// not only in the service read that preceded byte verification: a
	// reservation taken over after expiry, or one whose window lapsed while
	// verification streamed, must not activate for the original actor. An
	// admin may complete another staff member's reservation (adminOverride),
	// but never past its recorded expiry.
	row := tx.QueryRow(ctx, `
		UPDATE assets
		SET status='active', verified_at=now(), upload_expires_at=NULL
		WHERE id=$1::uuid
		  AND status='pending_upload'
		  AND size_bytes=$2
		  AND mime_type=$3
		  AND sha256=$4
		  AND upload_expires_at IS NOT NULL
		  AND upload_expires_at>now()
		  AND (created_by=$5::uuid OR $6)
		RETURNING
			id::text, object_key, COALESCE(public_url,''), mime_type, size_bytes,
			COALESCE(sha256,''), version, status, COALESCE(created_by::text,''),
			upload_expires_at, verified_at, created_at
	`, assetID, info.SizeBytes, info.MimeType, info.SHA256, actorUserID, adminOverride)
	asset, err := scanAsset(row)
	if err != nil {
		return media.Asset{}, mapError(err)
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       "media.upload.complete",
		ResourceType: "asset",
		ResourceID:   asset.ID,
		Metadata: map[string]any{
			"sizeBytes": info.SizeBytes,
			"mimeType":  info.MimeType,
			"sha256":    info.SHA256,
		},
	}); err != nil {
		return media.Asset{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return media.Asset{}, err
	}
	return asset, nil
}

type scanner interface {
	Scan(dest ...any) error
}

func scanAsset(row scanner) (media.Asset, error) {
	var asset media.Asset
	err := row.Scan(
		&asset.ID,
		&asset.ObjectKey,
		&asset.PublicURL,
		&asset.MimeType,
		&asset.SizeBytes,
		&asset.SHA256,
		&asset.Version,
		&asset.Status,
		&asset.CreatedBy,
		&asset.UploadExpiresAt,
		&asset.VerifiedAt,
		&asset.CreatedAt,
	)
	if err != nil {
		return media.Asset{}, mapError(err)
	}
	return asset, nil
}

func (r *Repository) writeAudit(ctx context.Context, tx pgx.Tx, event operations.AuditEvent) error {
	if r.audit == nil {
		return errors.New("media audit writer is not configured")
	}
	return r.audit.WriteTx(ctx, tx, event)
}

func mapError(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return media.ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "23505", "23503", "23514", "22P02":
			return media.ErrConflict
		}
	}
	return err
}
