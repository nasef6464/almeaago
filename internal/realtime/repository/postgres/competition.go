package postgres

import (
	"context"
	"math"
	"time"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (r *Repository) CompetitionState(
	ctx context.Context,
	sessionID string,
) (*realtime.CompetitionState, error) {
	var state realtime.CompetitionState
	state.SessionID = sessionID
	var enabled bool
	err := r.db.QueryRow(ctx, `
		SELECT
			COALESCE(s.active_batch_id::text,''),
			COALESCE(b.competition_enabled,false),
			b.challenge_duration_seconds,
			b.timer_started_at,
			b.timer_ends_at
		FROM classroom_sessions s
		LEFT JOIN classroom_batches b
		  ON b.id=s.active_batch_id AND b.session_id=s.id
		WHERE s.id=$1::uuid
	`, sessionID).Scan(
		&state.ActiveBatchID,
		&enabled,
		&state.ChallengeDurationSeconds,
		&state.TimerStartedAt,
		&state.TimerEndsAt,
	)
	if err != nil {
		return nil, mapError(err)
	}
	if state.ActiveBatchID == "" || !enabled {
		return nil, nil
	}
	state.CompetitionEnabled = true
	state.ServerNow = time.Now().UTC()
	state.Expired = state.TimerEndsAt != nil && !state.ServerNow.Before(*state.TimerEndsAt)
	return &state, nil
}

func (r *Repository) ConfigureCompetition(
	ctx context.Context,
	sessionID, actorID string,
	durationSeconds int,
) (realtime.CompetitionState, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.CompetitionState{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status realtime.SessionStatus
	var batchID string
	if err = tx.QueryRow(ctx, `
		SELECT status,COALESCE(active_batch_id::text,'')
		FROM classroom_sessions
		WHERE id=$1::uuid
		FOR UPDATE
	`, sessionID).Scan(&status, &batchID); err != nil {
		return realtime.CompetitionState{}, mapError(err)
	}
	if status != realtime.SessionLive || batchID == "" {
		return realtime.CompetitionState{}, realtime.ErrConflict
	}
	var endedAt *time.Time
	if err = tx.QueryRow(ctx, `
		SELECT ended_at
		FROM classroom_batches
		WHERE id=$1::uuid AND session_id=$2::uuid
		FOR UPDATE
	`, batchID, sessionID).Scan(&endedAt); err != nil {
		return realtime.CompetitionState{}, mapError(err)
	}
	if endedAt != nil {
		return realtime.CompetitionState{}, realtime.ErrConflict
	}
	now := time.Now().UTC()
	endsAt := now.Add(time.Duration(durationSeconds) * time.Second)
	if _, err = tx.Exec(ctx, `
		UPDATE classroom_batches
		SET competition_enabled=true,
		    challenge_duration_seconds=$3,
		    timer_started_at=$4,
		    timer_ends_at=$5
		WHERE id=$1::uuid AND session_id=$2::uuid
	`, batchID, sessionID, durationSeconds, now, endsAt); err != nil {
		return realtime.CompetitionState{}, mapError(err)
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorID,
		Action:       "realtime.classroom.competition.configure",
		ResourceType: "classroom_session",
		ResourceID:   sessionID,
		Metadata: map[string]any{
			"batchId":         batchID,
			"durationSeconds": durationSeconds,
		},
	}); err != nil {
		return realtime.CompetitionState{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return realtime.CompetitionState{}, err
	}
	state, err := r.CompetitionState(ctx, sessionID)
	if err != nil || state == nil {
		return realtime.CompetitionState{}, err
	}
	return *state, nil
}

func (r *Repository) EndCompetition(
	ctx context.Context,
	sessionID, actorID string,
) (realtime.CompetitionState, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.CompetitionState{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status realtime.SessionStatus
	var batchID string
	if err = tx.QueryRow(ctx, `
		SELECT status,COALESCE(active_batch_id::text,'')
		FROM classroom_sessions
		WHERE id=$1::uuid
		FOR UPDATE
	`, sessionID).Scan(&status, &batchID); err != nil {
		return realtime.CompetitionState{}, mapError(err)
	}
	if status != realtime.SessionLive || batchID == "" {
		return realtime.CompetitionState{}, realtime.ErrConflict
	}
	var enabled bool
	var timerEndsAt *time.Time
	if err = tx.QueryRow(ctx, `
		SELECT competition_enabled,timer_ends_at
		FROM classroom_batches
		WHERE id=$1::uuid AND session_id=$2::uuid
		FOR UPDATE
	`, batchID, sessionID).Scan(&enabled, &timerEndsAt); err != nil {
		return realtime.CompetitionState{}, mapError(err)
	}
	if !enabled {
		return realtime.CompetitionState{}, realtime.ErrConflict
	}
	now := time.Now().UTC()
	if timerEndsAt == nil || timerEndsAt.After(now) {
		timerEndsAt = &now
		if _, err = tx.Exec(ctx, `
			UPDATE classroom_batches
			SET timer_ends_at=$3
			WHERE id=$1::uuid AND session_id=$2::uuid
		`, batchID, sessionID, now); err != nil {
			return realtime.CompetitionState{}, err
		}
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorID,
		Action:       "realtime.classroom.competition.end",
		ResourceType: "classroom_session",
		ResourceID:   sessionID,
		Metadata:     map[string]any{"batchId": batchID},
	}); err != nil {
		return realtime.CompetitionState{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return realtime.CompetitionState{}, err
	}
	state, err := r.CompetitionState(ctx, sessionID)
	if err != nil || state == nil {
		return realtime.CompetitionState{}, err
	}
	return *state, nil
}

func (r *Repository) Competition(
	ctx context.Context,
	sessionID string,
) (realtime.Competition, error) {
	state, err := r.CompetitionState(ctx, sessionID)
	if err != nil {
		return realtime.Competition{}, err
	}
	if state == nil {
		return realtime.Competition{
			State:       realtime.CompetitionState{SessionID: sessionID},
			Leaderboard: []realtime.CompetitionStanding{},
		}, nil
	}

	// Standings stay locked while solving runs: no names, correct counts
	// or scores leave the repository until the teacher ends the
	// competition, its timer expires, the session ends, or every question
	// in the active batch has been explicitly revealed.
	var sessionStatus realtime.SessionStatus
	var batchQuestions, revealedQuestions int
	if err = r.db.QueryRow(ctx, `
		SELECT s.status,
			count(q.ordinal)::int,
			count(q.ordinal) FILTER (WHERE q.revealed_at IS NOT NULL)::int
		FROM classroom_sessions s
		LEFT JOIN classroom_questions q
		  ON q.session_id=s.id AND q.batch_id=$2::uuid
		WHERE s.id=$1::uuid
		GROUP BY s.status
	`, sessionID, state.ActiveBatchID).Scan(&sessionStatus, &batchQuestions, &revealedQuestions); err != nil {
		return realtime.Competition{}, mapError(err)
	}
	revealed := state.Expired ||
		sessionStatus == realtime.SessionEnded ||
		sessionStatus == realtime.SessionArchived ||
		(batchQuestions > 0 && revealedQuestions == batchQuestions)
	if !revealed {
		var respondents int
		if err = r.db.QueryRow(ctx, `
			SELECT count(DISTINCT r.student_id)::int
			FROM classroom_responses r
			JOIN classroom_questions q
			  ON q.session_id=r.session_id AND q.ordinal=r.question_ordinal
			WHERE r.session_id=$1::uuid AND q.batch_id=$2::uuid
		`, sessionID, state.ActiveBatchID).Scan(&respondents); err != nil {
			return realtime.Competition{}, err
		}
		return realtime.Competition{
			State:            *state,
			ParticipantCount: respondents,
			ResultsRevealed:  false,
			Leaderboard:      []realtime.CompetitionStanding{},
		}, nil
	}

	rows, err := r.db.Query(ctx, `
		SELECT
			r.student_id::text,
			COALESCE(u.name,''),
			count(*)::int AS answered,
			count(*) FILTER(WHERE r.is_correct)::int AS correct,
			max(r.submitted_at) AS last_submitted_at
		FROM classroom_responses r
		JOIN classroom_questions q
		  ON q.session_id=r.session_id
		 AND q.ordinal=r.question_ordinal
		LEFT JOIN users u
		  ON u.id=r.student_id
		WHERE r.session_id=$1::uuid
		  AND q.batch_id=$2::uuid
		GROUP BY r.student_id,u.name
		ORDER BY
			count(*) FILTER(WHERE r.is_correct) DESC,
			count(*) DESC,
			max(r.submitted_at) ASC,
			r.student_id
	`, sessionID, state.ActiveBatchID)
	if err != nil {
		return realtime.Competition{}, err
	}
	defer rows.Close()

	out := realtime.Competition{
		State:           *state,
		ResultsRevealed: true,
		Leaderboard:     []realtime.CompetitionStanding{},
	}
	for rows.Next() {
		var item realtime.CompetitionStanding
		if err = rows.Scan(
			&item.StudentID,
			&item.StudentName,
			&item.Answered,
			&item.Correct,
			&item.LastSubmittedAt,
		); err != nil {
			return realtime.Competition{}, err
		}
		if item.Answered > 0 {
			item.Accuracy = int(math.Round(float64(item.Correct) / float64(item.Answered) * 100))
		}
		item.Score = item.Correct * 100
		out.Leaderboard = append(out.Leaderboard, item)
	}
	if err = rows.Err(); err != nil {
		return realtime.Competition{}, err
	}
	out.ParticipantCount = len(out.Leaderboard)
	return out, nil
}
