package postgres

import (
	"context"
	"time"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (r *Repository) RaiseHand(
	ctx context.Context,
	sessionID, studentID string,
) (realtime.HandRaise, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.HandRaise{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status realtime.SessionStatus
	if err = tx.QueryRow(ctx, `
		SELECT status
		FROM classroom_sessions
		WHERE id=$1::uuid
		FOR UPDATE
	`, sessionID).Scan(&status); err != nil {
		return realtime.HandRaise{}, mapError(err)
	}
	if status != realtime.SessionLive {
		return realtime.HandRaise{}, realtime.ErrConflict
	}

	var joined bool
	if err = tx.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM classroom_participants
			WHERE session_id=$1::uuid AND student_id=$2::uuid AND joined_at IS NOT NULL
		)
	`, sessionID, studentID).Scan(&joined); err != nil {
		return realtime.HandRaise{}, err
	}
	if !joined {
		return realtime.HandRaise{}, realtime.ErrConflict
	}

	now := time.Now().UTC()
	var out realtime.HandRaise
	err = tx.QueryRow(ctx, `
		INSERT INTO classroom_hand_raises(session_id,student_id,raised_at,lowered_at,lowered_by)
		VALUES($1::uuid,$2::uuid,$3,NULL,NULL)
		ON CONFLICT(session_id,student_id) DO UPDATE
		SET raised_at=CASE
			WHEN classroom_hand_raises.lowered_at IS NULL THEN classroom_hand_raises.raised_at
			ELSE EXCLUDED.raised_at
		END,
		lowered_at=NULL,
		lowered_by=NULL
		RETURNING session_id::text,student_id::text,raised_at
	`, sessionID, studentID, now).Scan(&out.SessionID, &out.StudentID, &out.RaisedAt)
	if err != nil {
		return realtime.HandRaise{}, mapError(err)
	}
	_ = tx.QueryRow(ctx, `SELECT COALESCE(name,'') FROM users WHERE id=$1::uuid`, studentID).Scan(&out.StudentName)

	if err = tx.Commit(ctx); err != nil {
		return realtime.HandRaise{}, err
	}
	return out, nil
}

func (r *Repository) LowerHand(
	ctx context.Context,
	sessionID, studentID, actorID string,
) error {
	now := time.Now().UTC()
	_, err := r.db.Exec(ctx, `
		UPDATE classroom_hand_raises
		SET lowered_at=$3,lowered_by=$4::uuid
		WHERE session_id=$1::uuid AND student_id=$2::uuid AND lowered_at IS NULL
	`, sessionID, studentID, now, actorID)
	return mapError(err)
}

func (r *Repository) ListRaisedHands(
	ctx context.Context,
	sessionID string,
) ([]realtime.HandRaise, error) {
	rows, err := r.db.Query(ctx, `
		SELECT h.session_id::text,h.student_id::text,COALESCE(u.name,''),h.raised_at
		FROM classroom_hand_raises h
		LEFT JOIN users u ON u.id=h.student_id
		WHERE h.session_id=$1::uuid AND h.lowered_at IS NULL
		ORDER BY h.raised_at ASC,h.student_id
	`, sessionID)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()

	out := []realtime.HandRaise{}
	for rows.Next() {
		var item realtime.HandRaise
		if err = rows.Scan(&item.SessionID, &item.StudentID, &item.StudentName, &item.RaisedAt); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}
