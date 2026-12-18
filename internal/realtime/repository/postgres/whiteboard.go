package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (r *Repository) GetWhiteboard(
	ctx context.Context,
	sessionID string,
) (realtime.WhiteboardState, error) {
	var out realtime.WhiteboardState
	var raw []byte
	var updatedAt time.Time
	err := r.db.QueryRow(ctx, `
		SELECT session_id::text,theme,elements,revision,COALESCE(updated_by::text,''),updated_at
		FROM classroom_whiteboards
		WHERE session_id=$1::uuid
	`, sessionID).Scan(
		&out.SessionID,
		&out.Theme,
		&raw,
		&out.Revision,
		&out.UpdatedBy,
		&updatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return realtime.WhiteboardState{
			SessionID: sessionID,
			Theme:     realtime.WhiteboardMathGrid,
			Elements:  json.RawMessage(`[]`),
			Revision:  0,
		}, nil
	}
	if err != nil {
		return realtime.WhiteboardState{}, mapError(err)
	}
	out.Elements = json.RawMessage(raw)
	out.UpdatedAt = &updatedAt
	return out, nil
}

func (r *Repository) SaveWhiteboard(
	ctx context.Context,
	sessionID, actorID string,
	theme realtime.WhiteboardTheme,
	elements json.RawMessage,
) (realtime.WhiteboardState, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.WhiteboardState{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status realtime.SessionStatus
	if err = tx.QueryRow(ctx, `
		SELECT status
		FROM classroom_sessions
		WHERE id=$1::uuid
		FOR UPDATE
	`, sessionID).Scan(&status); err != nil {
		return realtime.WhiteboardState{}, mapError(err)
	}
	if status != realtime.SessionLive {
		return realtime.WhiteboardState{}, realtime.ErrConflict
	}

	var out realtime.WhiteboardState
	var raw []byte
	var updatedAt time.Time
	now := time.Now().UTC()
	err = tx.QueryRow(ctx, `
		INSERT INTO classroom_whiteboards(session_id,theme,elements,revision,updated_by,updated_at)
		VALUES($1::uuid,$2,$3::jsonb,1,$4::uuid,$5)
		ON CONFLICT(session_id) DO UPDATE
		SET theme=EXCLUDED.theme,
		    elements=EXCLUDED.elements,
		    revision=classroom_whiteboards.revision+1,
		    updated_by=EXCLUDED.updated_by,
		    updated_at=EXCLUDED.updated_at
		RETURNING session_id::text,theme,elements,revision,COALESCE(updated_by::text,''),updated_at
	`, sessionID, theme, []byte(elements), actorID, now).Scan(
		&out.SessionID,
		&out.Theme,
		&raw,
		&out.Revision,
		&out.UpdatedBy,
		&updatedAt,
	)
	if err != nil {
		return realtime.WhiteboardState{}, mapError(err)
	}
	if err = tx.Commit(ctx); err != nil {
		return realtime.WhiteboardState{}, err
	}
	out.Elements = json.RawMessage(raw)
	out.UpdatedAt = &updatedAt
	return out, nil
}
