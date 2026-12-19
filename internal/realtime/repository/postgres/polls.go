package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (r *Repository) CreatePoll(
	ctx context.Context,
	record realtime.CreatePollRecord,
) (realtime.Poll, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.Poll{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status realtime.SessionStatus
	if err = tx.QueryRow(ctx, `
		SELECT status
		FROM classroom_sessions
		WHERE id=$1::uuid
		FOR UPDATE
	`, record.SessionID).Scan(&status); err != nil {
		return realtime.Poll{}, mapError(err)
	}
	if status != realtime.SessionLive {
		return realtime.Poll{}, realtime.ErrConflict
	}

	now := time.Now().UTC()
	if _, err = tx.Exec(ctx, `
		UPDATE classroom_polls
		SET status='closed',closed_at=$2
		WHERE session_id=$1::uuid AND status='active'
	`, record.SessionID, now); err != nil {
		return realtime.Poll{}, mapError(err)
	}

	optionsJSON, err := json.Marshal(record.Options)
	if err != nil {
		return realtime.Poll{}, err
	}

	var pollID string
	err = tx.QueryRow(ctx, `
		INSERT INTO classroom_polls(
			session_id,poll_type,prompt,options,correct_option_index,time_limit_seconds,status,started_at,created_by
		)
		VALUES($1::uuid,$2,$3,$4::jsonb,$5,$6,'active',$7,$8::uuid)
		RETURNING id::text
	`,
		record.SessionID,
		record.Type,
		record.Prompt,
		optionsJSON,
		record.CorrectOptionIndex,
		record.TimeLimitSeconds,
		now,
		record.ActorUserID,
	).Scan(&pollID)
	if err != nil {
		return realtime.Poll{}, mapError(err)
	}

	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  record.ActorUserID,
		Action:       "realtime.classroom.poll.create",
		ResourceType: "classroom_session",
		ResourceID:   record.SessionID,
		Metadata:     map[string]any{"pollId": pollID, "type": record.Type},
	}); err != nil {
		return realtime.Poll{}, err
	}

	if err = tx.Commit(ctx); err != nil {
		return realtime.Poll{}, err
	}
	return r.getPollByID(ctx, record.SessionID, pollID, "")
}

func (r *Repository) GetActivePoll(
	ctx context.Context,
	sessionID, studentID string,
) (*realtime.Poll, error) {
	var pollID string
	err := r.db.QueryRow(ctx, `
		SELECT id::text
		FROM classroom_polls
		WHERE session_id=$1::uuid AND status='active'
		ORDER BY created_at DESC,id DESC
		LIMIT 1
	`, sessionID).Scan(&pollID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, mapError(err)
	}
	poll, err := r.getPollByID(ctx, sessionID, pollID, studentID)
	if err != nil {
		return nil, err
	}
	return &poll, nil
}

func (r *Repository) VotePoll(
	ctx context.Context,
	sessionID, pollID, studentID string,
	optionIndex int,
) (realtime.Poll, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.Poll{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	now := time.Now().UTC()
	var pollStatus realtime.PollStatus
	var optionsRaw []byte
	var expired bool
	if err = tx.QueryRow(ctx, `
		SELECT status,options,(time_limit_seconds IS NOT NULL AND started_at + (time_limit_seconds * interval '1 second') <= $3)
		FROM classroom_polls
		WHERE id=$1::uuid AND session_id=$2::uuid
		FOR SHARE
	`, pollID, sessionID, now).Scan(&pollStatus, &optionsRaw, &expired); err != nil {
		return realtime.Poll{}, mapError(err)
	}
	if pollStatus != realtime.PollActive || expired {
		return realtime.Poll{}, realtime.ErrConflict
	}

	var options []string
	if err = json.Unmarshal(optionsRaw, &options); err != nil {
		return realtime.Poll{}, err
	}
	if optionIndex < 0 || optionIndex >= len(options) {
		return realtime.Poll{}, realtime.ErrConflict
	}

	var joined bool
	if err = tx.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM classroom_participants
			WHERE session_id=$1::uuid AND student_id=$2::uuid AND joined_at IS NOT NULL
		)
	`, sessionID, studentID).Scan(&joined); err != nil {
		return realtime.Poll{}, err
	}
	if !joined {
		return realtime.Poll{}, realtime.ErrConflict
	}

	if _, err = tx.Exec(ctx, `
		INSERT INTO classroom_poll_votes(poll_id,session_id,student_id,option_index,voted_at)
		VALUES($1::uuid,$2::uuid,$3::uuid,$4,$5)
		ON CONFLICT(poll_id,student_id) DO UPDATE
		SET option_index=EXCLUDED.option_index,voted_at=EXCLUDED.voted_at
	`, pollID, sessionID, studentID, optionIndex, now); err != nil {
		return realtime.Poll{}, mapError(err)
	}

	if err = tx.Commit(ctx); err != nil {
		return realtime.Poll{}, err
	}
	return r.getPollByID(ctx, sessionID, pollID, studentID)
}

func (r *Repository) ClosePoll(
	ctx context.Context,
	sessionID, pollID, actorID string,
) (realtime.Poll, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.Poll{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status realtime.PollStatus
	if err = tx.QueryRow(ctx, `
		SELECT status
		FROM classroom_polls
		WHERE id=$1::uuid AND session_id=$2::uuid
		FOR UPDATE
	`, pollID, sessionID).Scan(&status); err != nil {
		return realtime.Poll{}, mapError(err)
	}
	if status == realtime.PollActive {
		now := time.Now().UTC()
		if _, err = tx.Exec(ctx, `
			UPDATE classroom_polls
			SET status='closed',closed_at=$3
			WHERE id=$1::uuid AND session_id=$2::uuid
		`, pollID, sessionID, now); err != nil {
			return realtime.Poll{}, mapError(err)
		}
		if err = r.auditTx(ctx, tx, operations.AuditEvent{
			ActorUserID:  actorID,
			Action:       "realtime.classroom.poll.close",
			ResourceType: "classroom_session",
			ResourceID:   sessionID,
			Metadata:     map[string]any{"pollId": pollID},
		}); err != nil {
			return realtime.Poll{}, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return realtime.Poll{}, err
	}
	return r.getPollByID(ctx, sessionID, pollID, "")
}

func (r *Repository) getPollByID(
	ctx context.Context,
	sessionID, pollID, studentID string,
) (realtime.Poll, error) {
	var out realtime.Poll
	var optionsRaw []byte
	err := r.db.QueryRow(ctx, `
		SELECT id::text,session_id::text,poll_type,prompt,options,correct_option_index,
		       time_limit_seconds,status,started_at,closed_at
		FROM classroom_polls
		WHERE id=$1::uuid AND session_id=$2::uuid
	`, pollID, sessionID).Scan(
		&out.ID,
		&out.SessionID,
		&out.Type,
		&out.Prompt,
		&optionsRaw,
		&out.CorrectOptionIndex,
		&out.TimeLimitSeconds,
		&out.Status,
		&out.StartedAt,
		&out.ClosedAt,
	)
	if err != nil {
		return realtime.Poll{}, mapError(err)
	}
	if err = json.Unmarshal(optionsRaw, &out.Options); err != nil {
		return realtime.Poll{}, err
	}
	out.Counts = map[string]int{}
	for idx := range out.Options {
		out.Counts[fmt.Sprint(idx)] = 0
	}

	rows, err := r.db.Query(ctx, `
		SELECT option_index,count(*)::int
		FROM classroom_poll_votes
		WHERE poll_id=$1::uuid
		GROUP BY option_index
	`, pollID)
	if err != nil {
		return realtime.Poll{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var idx, cnt int
		if err = rows.Scan(&idx, &cnt); err != nil {
			return realtime.Poll{}, err
		}
		out.Counts[fmt.Sprint(idx)] = cnt
		out.TotalVotes += cnt
	}
	if err = rows.Err(); err != nil {
		return realtime.Poll{}, err
	}
	rows.Close()

	if strings.TrimSpace(studentID) != "" {
		var myVote int
		voteErr := r.db.QueryRow(ctx, `
			SELECT option_index
			FROM classroom_poll_votes
			WHERE poll_id=$1::uuid AND student_id=$2::uuid
		`, pollID, studentID).Scan(&myVote)
		if voteErr == nil {
			out.MyVote = &myVote
		} else if !errors.Is(voteErr, pgx.ErrNoRows) {
			return realtime.Poll{}, mapError(voteErr)
		}
	}
	return out, nil
}
