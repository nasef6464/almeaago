package postgres

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"

	media "github.com/nasef6464/almeaago/internal/media/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

// The question head is locked by AppendVersion. A submitted asset from the
// current version may carry its verified bytes forward, but not its release ID.
// Non-draft assets and freshly uploaded next-version figures still go through
// the ordinary scope validation after this rewrite.
func rebindDraftFiguresTx(ctx context.Context, tx pgx.Tx, actorID, questionID string, current int, command *question.VersionCommand) error {
	mapped := make(map[string]string, len(command.Options)+1)
	rebind := func(id string) (string, error) {
		if id == "" {
			return id, nil
		}
		if nextID, ok := mapped[id]; ok {
			return nextID, nil
		}
		nextID, err := rebindDraftFigureTx(ctx, tx, actorID, questionID, current, id)
		if err != nil {
			return "", err
		}
		mapped[id] = nextID
		return nextID, nil
	}
	var err error
	if command.ImageAssetID, err = rebind(command.ImageAssetID); err != nil {
		return err
	}
	command.Options = append([]question.Option(nil), command.Options...)
	for i := range command.Options {
		if command.Options[i].AssetID, err = rebind(command.Options[i].AssetID); err != nil {
			return err
		}
	}
	return nil
}

func rebindDraftFigureTx(ctx context.Context, tx pgx.Tx, actorID, questionID string, current int, id string) (string, error) {
	scope := media.DraftFigureScope(questionID, current)
	var key, digest, mime, backingID string
	var size int64
	var attached bool
	err := tx.QueryRow(ctx, `
        SELECT a.object_key,COALESCE(a.sha256,''),a.mime_type,a.size_bytes,
               COALESCE(m.source_asset_id,a.id)::text,
               (EXISTS (SELECT 1 FROM question_versions q WHERE q.question_id=$2::uuid AND q.version=$3 AND q.image_asset_id=a.id)
                OR EXISTS (SELECT 1 FROM question_options o WHERE o.question_id=$2::uuid AND o.version=$3 AND o.asset_id=a.id))
        FROM assets a LEFT JOIN draft_figure_storage_aliases m ON m.asset_id=a.id
        WHERE a.id=$1::uuid AND a.status='active' AND a.verified_at IS NOT NULL
              AND a.object_key LIKE $4 || '%'
        FOR SHARE OF a
    `, id, questionID, current, scope).Scan(&key, &digest, &mime, &size, &backingID, &attached)
	if errors.Is(err, pgx.ErrNoRows) {
		return id, nil
	} // ordinary next-scope validation is still mandatory
	if err != nil {
		return "", mapError(err)
	}
	if !attached || key != scope+digest+".webp" || mime != "image/webp" || size < 1 || len(digest) != 64 {
		return "", question.ErrConflict
	}

	// Flatten alias chains and prove the original backing bytes are verified and
	// from this same question. The physical object's identity is never copied
	// into a public URL or returned by the question API.
	var physicalKey string
	err = tx.QueryRow(ctx, `
        SELECT a.object_key FROM assets a
        WHERE a.id=$1::uuid AND a.sha256=$2 AND a.mime_type=$3 AND a.size_bytes=$4
          AND a.verified_at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM draft_figure_storage_aliases m WHERE m.asset_id=a.id)
        FOR SHARE OF a
    `, backingID, digest, mime, size).Scan(&physicalKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", question.ErrConflict
	}
	if err != nil {
		return "", mapError(err)
	}
	if !strings.HasPrefix(physicalKey, media.DraftFigurePrefix+questionID+"/") || !strings.HasSuffix(physicalKey, "/"+digest+".webp") {
		return "", question.ErrConflict
	}

	nextKey := media.DraftFigureScope(questionID, current+1) + digest + ".webp"
	var nextID string
	err = tx.QueryRow(ctx, `
        INSERT INTO assets(object_key,mime_type,size_bytes,sha256,status,created_by,verified_at)
        VALUES ($1,$2,$3,$4,'active',$5::uuid,now())
        ON CONFLICT (object_key) DO NOTHING RETURNING id::text
    `, nextKey, mime, size, digest, actorID).Scan(&nextID)
	if errors.Is(err, pgx.ErrNoRows) {
		// A verified upload of the same bytes may already occupy the new key.
		// It is safe to use only while it is still an unreleased next binding.
		err = tx.QueryRow(ctx, `
            SELECT id::text FROM assets WHERE object_key=$1 AND mime_type=$2 AND size_bytes=$3 AND sha256=$4
              AND status='active' AND verified_at IS NOT NULL AND public_url IS NULL FOR SHARE
        `, nextKey, mime, size, digest).Scan(&nextID)
		if errors.Is(err, pgx.ErrNoRows) {
			return "", question.ErrConflict
		}
		if err != nil {
			return "", mapError(err)
		}
		return nextID, nil
	}
	if err != nil {
		return "", mapError(err)
	}
	if _, err = tx.Exec(ctx, `INSERT INTO draft_figure_storage_aliases(asset_id,source_asset_id) VALUES ($1::uuid,$2::uuid)`, nextID, backingID); err != nil {
		return "", mapError(err)
	}
	return nextID, nil
}
