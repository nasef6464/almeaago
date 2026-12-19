package postgres

import (
	"context"
	"time"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (r *Repository) AppendBatch(
	ctx context.Context,
	record realtime.AppendBatchRecord,
) (realtime.Batch, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.Batch{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status realtime.SessionStatus
	if err = tx.QueryRow(ctx, `
		SELECT status
		FROM classroom_sessions
		WHERE id=$1::uuid
		FOR UPDATE
	`, record.SessionID).Scan(&status); err != nil {
		return realtime.Batch{}, mapError(err)
	}
	if status != realtime.SessionDraft && status != realtime.SessionScheduled && status != realtime.SessionLive {
		return realtime.Batch{}, realtime.ErrConflict
	}

	var nextBatch, nextOrdinal int
	if err = tx.QueryRow(ctx, `
		SELECT COALESCE(max(batch_number),0)+1
		FROM classroom_batches
		WHERE session_id=$1::uuid
	`, record.SessionID).Scan(&nextBatch); err != nil {
		return realtime.Batch{}, err
	}
	if err = tx.QueryRow(ctx, `
		SELECT COALESCE(max(ordinal),-1)+1
		FROM classroom_questions
		WHERE session_id=$1::uuid
	`, record.SessionID).Scan(&nextOrdinal); err != nil {
		return realtime.Batch{}, err
	}

	var batchID string
	if err = tx.QueryRow(ctx, `
		INSERT INTO classroom_batches(session_id,batch_number,label)
		VALUES($1::uuid,$2,$3)
		RETURNING id::text
	`, record.SessionID, nextBatch, record.Label).Scan(&batchID); err != nil {
		return realtime.Batch{}, mapError(err)
	}
	if len(record.Questions) > 0 {
		ordinals := make([]int32, len(record.Questions))
		questionIDs := make([]string, len(record.Questions))
		versions := make([]int32, len(record.Questions))
		for index, ref := range record.Questions {
			ordinals[index] = int32(nextOrdinal + index)
			questionIDs[index] = ref.ID
			versions[index] = int32(ref.Version)
		}
		if _, err = tx.Exec(ctx, `
			INSERT INTO classroom_questions(
				session_id,ordinal,batch_id,question_id,question_version
			)
			SELECT
				$1::uuid,
				requested.ordinal,
				$2::uuid,
				requested.question_id,
				requested.question_version
			FROM unnest($3::int[], $4::uuid[], $5::int[])
				AS requested(ordinal, question_id, question_version)
			ORDER BY requested.ordinal
		`, record.SessionID, batchID, ordinals, questionIDs, versions); err != nil {
			return realtime.Batch{}, mapError(err)
		}
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  record.ActorUserID,
		Action:       "realtime.classroom.batch.append",
		ResourceType: "classroom_session",
		ResourceID:   record.SessionID,
		Metadata: map[string]any{
			"batchId":       batchID,
			"batchNumber":   nextBatch,
			"questionCount": len(record.Questions),
		},
	}); err != nil {
		return realtime.Batch{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return realtime.Batch{}, err
	}
	return r.GetBatch(ctx, record.SessionID, batchID)
}

func (r *Repository) GetBatch(
	ctx context.Context,
	sessionID, batchID string,
) (realtime.Batch, error) {
	var out realtime.Batch
	err := r.db.QueryRow(ctx, `
		SELECT id::text,session_id::text,batch_number,label,started_at,ended_at,
		       competition_enabled,challenge_duration_seconds,timer_started_at,timer_ends_at,created_at
		FROM classroom_batches
		WHERE id=$1::uuid AND session_id=$2::uuid
	`, batchID, sessionID).Scan(
		&out.ID,
		&out.SessionID,
		&out.BatchNumber,
		&out.Label,
		&out.StartedAt,
		&out.EndedAt,
		&out.CompetitionEnabled,
		&out.ChallengeDurationSeconds,
		&out.TimerStartedAt,
		&out.TimerEndsAt,
		&out.CreatedAt,
	)
	if err != nil {
		return realtime.Batch{}, mapError(err)
	}
	rows, err := r.db.Query(ctx, `
		SELECT ordinal,batch_id::text,question_id::text,question_version,published_at,revealed_at,
		       challenge_duration_seconds,published_at + challenge_duration_seconds * interval '1 second'
		FROM classroom_questions
		WHERE session_id=$1::uuid AND batch_id=$2::uuid
		ORDER BY ordinal
	`, sessionID, batchID)
	if err != nil {
		return realtime.Batch{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var item realtime.PinnedQuestion
		if err = rows.Scan(
			&item.Ordinal,
			&item.BatchID,
			&item.QuestionID,
			&item.QuestionVersion,
			&item.PublishedAt,
			&item.RevealedAt,
			&item.ChallengeDurationSeconds,
			&item.ChallengeEndsAt,
		); err != nil {
			return realtime.Batch{}, err
		}
		out.Questions = append(out.Questions, item)
	}
	return out, rows.Err()
}

func (r *Repository) PublishQuestion(
	ctx context.Context,
	sessionID, actorID string,
	ordinal int,
) (realtime.Session, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.Session{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var mode realtime.PublishedMode
	var status realtime.SessionStatus
	if err = tx.QueryRow(ctx, `
		SELECT status,published_mode
		FROM classroom_sessions
		WHERE id=$1::uuid
		FOR UPDATE
	`, sessionID).Scan(&status, &mode); err != nil {
		return realtime.Session{}, mapError(err)
	}
	if status != realtime.SessionLive {
		return realtime.Session{}, realtime.ErrConflict
	}

	var batchID string
	var batchEnded *time.Time
	if err = tx.QueryRow(ctx, `
		SELECT q.batch_id::text,b.ended_at
		FROM classroom_questions q
		JOIN classroom_batches b ON b.id=q.batch_id AND b.session_id=q.session_id
		WHERE q.session_id=$1::uuid AND q.ordinal=$2
		FOR UPDATE OF q,b
	`, sessionID, ordinal).Scan(&batchID, &batchEnded); err != nil {
		return realtime.Session{}, mapError(err)
	}
	if batchEnded != nil {
		return realtime.Session{}, realtime.ErrConflict
	}

	now := time.Now().UTC()
	if _, err = tx.Exec(ctx, `
		UPDATE classroom_batches
		SET started_at=COALESCE(started_at,$3)
		WHERE id=$1::uuid AND session_id=$2::uuid
	`, batchID, sessionID, now); err != nil {
		return realtime.Session{}, err
	}
	if mode == realtime.PublishedBatch {
		if _, err = tx.Exec(ctx, `
			UPDATE classroom_questions
			SET published_at=COALESCE(published_at,$3)
			WHERE session_id=$1::uuid AND batch_id=$2::uuid
		`, sessionID, batchID, now); err != nil {
			return realtime.Session{}, err
		}
	} else {
		if _, err = tx.Exec(ctx, `
			UPDATE classroom_questions
			SET published_at=COALESCE(published_at,$3)
			WHERE session_id=$1::uuid AND ordinal=$2
		`, sessionID, ordinal, now); err != nil {
			return realtime.Session{}, err
		}
	}
	if _, err = tx.Exec(ctx, `
		UPDATE classroom_sessions
		SET active_batch_id=$2::uuid,active_question_ordinal=$3,revision=revision+1,updated_at=$4
		WHERE id=$1::uuid
	`, sessionID, batchID, ordinal, now); err != nil {
		return realtime.Session{}, mapError(err)
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorID,
		Action:       "realtime.classroom.question.publish",
		ResourceType: "classroom_session",
		ResourceID:   sessionID,
		Metadata:     map[string]any{"ordinal": ordinal, "batchId": batchID, "mode": mode},
	}); err != nil {
		return realtime.Session{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return realtime.Session{}, err
	}
	return r.GetSession(ctx, sessionID)
}

func (r *Repository) RevealQuestion(
	ctx context.Context,
	sessionID, actorID string,
	ordinal int,
) (realtime.PinnedQuestion, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.PinnedQuestion{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	now := time.Now().UTC()

	var publishedAt *time.Time
	var revealedAt *time.Time
	var out realtime.PinnedQuestion
	err = tx.QueryRow(ctx, `
		SELECT q.ordinal,q.batch_id::text,q.question_id::text,q.question_version,q.published_at,q.revealed_at
		FROM classroom_questions q
		JOIN classroom_sessions s ON s.id=q.session_id
		WHERE q.session_id=$1::uuid AND q.ordinal=$2 AND s.status='live'
		FOR UPDATE OF q
	`, sessionID, ordinal).Scan(
		&out.Ordinal,
		&out.BatchID,
		&out.QuestionID,
		&out.QuestionVersion,
		&publishedAt,
		&revealedAt,
	)
	if err != nil {
		return realtime.PinnedQuestion{}, mapError(err)
	}
	if publishedAt == nil {
		return realtime.PinnedQuestion{}, realtime.ErrConflict
	}
	if revealedAt == nil {
		if _, err = tx.Exec(ctx, `
			UPDATE classroom_questions
			SET revealed_at=$3
			WHERE session_id=$1::uuid AND ordinal=$2
		`, sessionID, ordinal, now); err != nil {
			return realtime.PinnedQuestion{}, err
		}
		if _, err = tx.Exec(ctx, `
			UPDATE classroom_sessions SET revision=revision+1,updated_at=$2 WHERE id=$1::uuid
		`, sessionID, now); err != nil {
			return realtime.PinnedQuestion{}, err
		}
		revealedAt = &now
	}
	out.PublishedAt = publishedAt
	out.RevealedAt = revealedAt
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorID,
		Action:       "realtime.classroom.question.reveal",
		ResourceType: "classroom_session",
		ResourceID:   sessionID,
		Metadata:     map[string]any{"ordinal": ordinal},
	}); err != nil {
		return realtime.PinnedQuestion{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return realtime.PinnedQuestion{}, err
	}
	return out, nil
}

func (r *Repository) EndBatch(
	ctx context.Context,
	sessionID, batchID, actorID string,
) (realtime.Batch, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.Batch{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status realtime.SessionStatus
	var activeBatchID string
	if err = tx.QueryRow(ctx, `
		SELECT status,COALESCE(active_batch_id::text,'')
		FROM classroom_sessions
		WHERE id=$1::uuid
		FOR UPDATE
	`, sessionID).Scan(&status, &activeBatchID); err != nil {
		return realtime.Batch{}, mapError(err)
	}
	if status != realtime.SessionLive {
		return realtime.Batch{}, realtime.ErrConflict
	}
	var endedAt *time.Time
	if err = tx.QueryRow(ctx, `
		SELECT ended_at
		FROM classroom_batches
		WHERE id=$1::uuid AND session_id=$2::uuid
		FOR UPDATE
	`, batchID, sessionID).Scan(&endedAt); err != nil {
		return realtime.Batch{}, mapError(err)
	}
	now := time.Now().UTC()
	if endedAt == nil {
		if _, err = tx.Exec(ctx, `
			UPDATE classroom_batches
			SET started_at=COALESCE(started_at,$3),ended_at=$3
			WHERE id=$1::uuid AND session_id=$2::uuid
		`, batchID, sessionID, now); err != nil {
			return realtime.Batch{}, err
		}
	}
	if activeBatchID == batchID {
		if _, err = tx.Exec(ctx, `
			UPDATE classroom_sessions
			SET active_batch_id=NULL,active_question_ordinal=NULL,revision=revision+1,updated_at=$2
			WHERE id=$1::uuid
		`, sessionID, now); err != nil {
			return realtime.Batch{}, err
		}
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorID,
		Action:       "realtime.classroom.batch.end",
		ResourceType: "classroom_session",
		ResourceID:   sessionID,
		Metadata:     map[string]any{"batchId": batchID},
	}); err != nil {
		return realtime.Batch{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return realtime.Batch{}, err
	}
	return r.GetBatch(ctx, sessionID, batchID)
}
