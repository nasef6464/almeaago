package postgres

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (r *Repository) CreateSession(
	ctx context.Context,
	record realtime.CreateRecord,
) (realtime.Session, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.Session{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var sessionID string
	err = tx.QueryRow(ctx, `
		INSERT INTO classroom_sessions(
			school_id,class_id,subject_id,teacher_id,status,day,period,published_mode,
			pin_hash,pin_expires_at,created_by,create_idempotency_key,create_request_fingerprint
		)
		VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,'draft',$5,$6,$7,$8,$9,$10::uuid,
			NULLIF($11,''),NULLIF($12,''))
		ON CONFLICT (created_by, create_idempotency_key)
			WHERE create_idempotency_key IS NOT NULL DO NOTHING
		RETURNING id::text
	`,
		record.SchoolID,
		record.ClassID,
		record.SubjectID,
		record.TeacherID,
		record.Day,
		record.Period,
		record.PublishedMode,
		record.PINHash,
		record.PINExpiresAt,
		record.ActorUserID,
		record.IdempotencyKey,
		record.RequestFingerprint,
	).Scan(&sessionID)
	if err != nil && record.IdempotencyKey != "" && isNoRows(err) {
		return r.replayCreateTx(ctx, tx, record)
	}
	if err != nil {
		return realtime.Session{}, mapError(err)
	}

	var batchID string
	err = tx.QueryRow(ctx, `
		INSERT INTO classroom_batches(session_id,batch_number,label)
		VALUES($1::uuid,1,'الدفعة 1')
		RETURNING id::text
	`, sessionID).Scan(&batchID)
	if err != nil {
		return realtime.Session{}, mapError(err)
	}
	if len(record.Questions) > 0 {
		ordinals := make([]int32, len(record.Questions))
		questionIDs := make([]string, len(record.Questions))
		versions := make([]int32, len(record.Questions))
		durations := make([]*int32, len(record.Questions))
		for ordinal, ref := range record.Questions {
			ordinals[ordinal] = int32(ordinal)
			questionIDs[ordinal] = ref.ID
			versions[ordinal] = int32(ref.Version)
			if ref.ChallengeDurationSeconds != nil {
				duration := int32(*ref.ChallengeDurationSeconds)
				durations[ordinal] = &duration
			}
		}
		if _, err = tx.Exec(ctx, `
			INSERT INTO classroom_questions(
				session_id,ordinal,batch_id,question_id,question_version,challenge_duration_seconds
			)
			SELECT
				$1::uuid,
				requested.ordinal,
				$2::uuid,
				requested.question_id,
				requested.question_version,
				requested.challenge_duration_seconds
			FROM unnest($3::int[], $4::uuid[], $5::int[], $6::int[])
				AS requested(ordinal, question_id, question_version, challenge_duration_seconds)
			ORDER BY requested.ordinal
		`, sessionID, batchID, ordinals, questionIDs, versions, durations); err != nil {
			return realtime.Session{}, mapError(err)
		}
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  record.ActorUserID,
		Action:       "realtime.classroom.create",
		ResourceType: "classroom_session",
		ResourceID:   sessionID,
		Metadata: map[string]any{
			"schoolId":      record.SchoolID,
			"classId":       record.ClassID,
			"subjectId":     record.SubjectID,
			"questionCount": len(record.Questions),
		},
	}); err != nil {
		return realtime.Session{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return realtime.Session{}, err
	}
	return r.GetSession(ctx, sessionID)
}

func (r *Repository) GetSession(ctx context.Context, sessionID string) (realtime.Session, error) {
	out, err := scanSession(r.db.QueryRow(ctx, sessionSelect+` WHERE id=$1::uuid`, sessionID))
	return out, mapError(err)
}

func (r *Repository) FindLiveByPINHash(ctx context.Context, hash string) (realtime.Session, error) {
	out, err := scanSession(r.db.QueryRow(ctx, sessionSelect+`
		WHERE pin_hash=$1
		  AND status='live'
		  AND pin_expires_at > now()
		ORDER BY started_at DESC,created_at DESC
		LIMIT 1
	`, hash))
	return out, mapError(err)
}

func (r *Repository) ListTeacherSessions(
	ctx context.Context,
	teacherID string,
	schoolID string,
	limit int,
) ([]realtime.Session, error) {
	rows, err := r.db.Query(ctx, sessionSelect+`
		WHERE `+teacherRealtimeScopeSQL("classroom_sessions")+`
		AND ($2 = '' OR school_id=$2::uuid)
		ORDER BY created_at DESC,id DESC
		LIMIT $3
	`, teacherID, strings.TrimSpace(schoolID), limit)
	if err != nil {
		return nil, err
	}
	return scanSessions(rows, limit)
}

func (r *Repository) ListSupervisorSessions(
	ctx context.Context,
	supervisorID string,
	schoolID string,
	limit int,
) ([]realtime.Session, error) {
	rows, err := r.db.Query(ctx, sessionSelect+`
		WHERE `+supervisorRealtimeScopeSQL("classroom_sessions")+`
		AND ($2 = '' OR school_id=$2::uuid)
		ORDER BY created_at DESC,id DESC
		LIMIT $3
	`, supervisorID, strings.TrimSpace(schoolID), limit)
	if err != nil {
		return nil, err
	}
	return scanSessions(rows, limit)
}

func (r *Repository) ListSchoolAdminSessions(
	ctx context.Context,
	adminID string,
	schoolID string,
	limit int,
) ([]realtime.Session, error) {
	rows, err := r.db.Query(ctx, sessionSelect+`
		WHERE `+directorRealtimeScopeSQL("classroom_sessions")+`
		AND ($2 = '' OR school_id=$2::uuid)
		ORDER BY created_at DESC,id DESC
		LIMIT $3
	`, adminID, strings.TrimSpace(schoolID), limit)
	if err != nil {
		return nil, err
	}
	return scanSessions(rows, limit)
}

func (r *Repository) ListAllSessions(
	ctx context.Context,
	schoolID string,
	limit int,
) ([]realtime.Session, error) {
	rows, err := r.db.Query(ctx, sessionSelect+`
		WHERE ($1 = '' OR school_id=$1::uuid)
		ORDER BY created_at DESC,id DESC
		LIMIT $2
	`, strings.TrimSpace(schoolID), limit)
	if err != nil {
		return nil, err
	}
	return scanSessions(rows, limit)
}

func scanSessions(rows pgx.Rows, limit int) ([]realtime.Session, error) {
	defer rows.Close()

	out := make([]realtime.Session, 0, limit)
	for rows.Next() {
		item, scanErr := scanSession(rows)
		if scanErr != nil {
			return nil, scanErr
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *Repository) SessionQuestions(
	ctx context.Context,
	sessionID string,
) ([]realtime.PinnedQuestion, error) {
	rows, err := r.db.Query(ctx, `
		SELECT ordinal,batch_id::text,question_id::text,question_version,published_at,revealed_at,
		       challenge_duration_seconds,published_at + challenge_duration_seconds * interval '1 second'
		FROM classroom_questions
		WHERE session_id=$1::uuid
		ORDER BY ordinal
	`, sessionID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []realtime.PinnedQuestion{}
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
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *Repository) QuestionByOrdinal(
	ctx context.Context,
	sessionID string,
	ordinal int,
) (realtime.PinnedQuestion, error) {
	var out realtime.PinnedQuestion
	err := r.db.QueryRow(ctx, `
		SELECT ordinal,batch_id::text,question_id::text,question_version,published_at,revealed_at,
		       challenge_duration_seconds,published_at + challenge_duration_seconds * interval '1 second'
		FROM classroom_questions
		WHERE session_id=$1::uuid AND ordinal=$2
	`, sessionID, ordinal).Scan(
		&out.Ordinal,
		&out.BatchID,
		&out.QuestionID,
		&out.QuestionVersion,
		&out.PublishedAt,
		&out.RevealedAt,
		&out.ChallengeDurationSeconds,
		&out.ChallengeEndsAt,
	)
	return out, mapError(err)
}

func (r *Repository) StartSession(
	ctx context.Context,
	sessionID, actorID string,
	expectedRevision int,
) (realtime.Session, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.Session{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status realtime.SessionStatus
	var revision int
	var schoolID, classID string
	if err = tx.QueryRow(ctx, `
		SELECT status,revision,school_id::text,class_id::text
		FROM classroom_sessions
		WHERE id=$1::uuid
		FOR UPDATE
	`, sessionID).Scan(&status, &revision, &schoolID, &classID); err != nil {
		return realtime.Session{}, mapError(err)
	}
	if status == realtime.SessionLive {
		if err = tx.Commit(ctx); err != nil {
			return realtime.Session{}, err
		}
		return r.GetSession(ctx, sessionID)
	}
	if status != realtime.SessionDraft && status != realtime.SessionScheduled {
		return realtime.Session{}, realtime.ErrConflict
	}
	if expectedRevision > 0 && revision != expectedRevision {
		return realtime.Session{}, realtime.ErrConflict
	}
	now := time.Now().UTC()
	// A forgotten live session (PIN expired, no teacher activity for an
	// hour) must not lock the class forever via the one-live index: close
	// it with its frozen report, then start. A still-active live session
	// is untouched and the unique index keeps rejecting the second start.
	if err = r.closeStaleLiveTx(ctx, tx, sessionID, schoolID, classID, actorID, now); err != nil {
		return realtime.Session{}, err
	}
	_, err = tx.Exec(ctx, `
		UPDATE classroom_sessions
		SET status='live',started_at=$2,ended_at=NULL,pin_expires_at=GREATEST(pin_expires_at,$2::timestamptz + interval '4 hours'),revision=revision+1,updated_at=$2
		WHERE id=$1::uuid
	`, sessionID, now)
	if err != nil {
		return realtime.Session{}, mapError(err)
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorID,
		Action:       "realtime.classroom.start",
		ResourceType: "classroom_session",
		ResourceID:   sessionID,
	}); err != nil {
		return realtime.Session{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return realtime.Session{}, mapError(err)
	}
	return r.GetSession(ctx, sessionID)
}

func isNoRows(err error) bool { return errors.Is(err, pgx.ErrNoRows) }

// replayCreateTx returns the session an earlier identical create intent
// already inserted. A still-draft session gets the fresh PIN (the first
// response may have been lost, and nobody can have joined a draft); a
// started session keeps its PIN untouched.
func (r *Repository) replayCreateTx(
	ctx context.Context,
	tx pgx.Tx,
	record realtime.CreateRecord,
) (realtime.Session, error) {
	var sessionID, fingerprint string
	var status realtime.SessionStatus
	if err := tx.QueryRow(ctx, `
		SELECT id::text,status,COALESCE(create_request_fingerprint,'')
		FROM classroom_sessions
		WHERE created_by=$1::uuid AND create_idempotency_key=$2
		FOR UPDATE
	`, record.ActorUserID, record.IdempotencyKey).Scan(&sessionID, &status, &fingerprint); err != nil {
		return realtime.Session{}, mapError(err)
	}
	if fingerprint != record.RequestFingerprint {
		return realtime.Session{}, realtime.ErrConflict
	}
	if status == realtime.SessionDraft || status == realtime.SessionScheduled {
		if _, err := tx.Exec(ctx, `
			UPDATE classroom_sessions
			SET pin_hash=$2,pin_expires_at=$3,revision=revision+1,updated_at=now()
			WHERE id=$1::uuid
		`, sessionID, record.PINHash, record.PINExpiresAt); err != nil {
			return realtime.Session{}, mapError(err)
		}
		if err := r.auditTx(ctx, tx, operations.AuditEvent{
			ActorUserID:  record.ActorUserID,
			Action:       "realtime.classroom.create_replay_pin_rotate",
			ResourceType: "classroom_session",
			ResourceID:   sessionID,
		}); err != nil {
			return realtime.Session{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return realtime.Session{}, mapError(err)
	}
	out, err := r.GetSession(ctx, sessionID)
	out.CreateReplayed = true
	return out, err
}

func (r *Repository) closeStaleLiveTx(
	ctx context.Context,
	tx pgx.Tx,
	exceptSessionID, schoolID, classID, actorID string,
	now time.Time,
) error {
	rows, err := tx.Query(ctx, sessionSelect+`
		WHERE school_id=$1::uuid AND class_id=$2::uuid AND id<>$3::uuid
		  AND status='live' AND pin_expires_at<=$4 AND updated_at<$4 - interval '1 hour'
		FOR UPDATE
	`, schoolID, classID, exceptSessionID, now)
	if err != nil {
		return err
	}
	stale := []realtime.Session{}
	for rows.Next() {
		item, scanErr := scanSession(rows)
		if scanErr != nil {
			rows.Close()
			return scanErr
		}
		stale = append(stale, item)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return err
	}
	for _, item := range stale {
		roster, rosterErr := classroomRosterTx(ctx, tx, item.SchoolID, item.ClassID)
		if rosterErr != nil {
			return rosterErr
		}
		if err = r.finalizeLiveTx(ctx, tx, item, actorID, roster, "realtime.classroom.auto_end_stale", now); err != nil {
			return err
		}
	}
	return nil
}

// classroomRosterTx mirrors the canonical active school/class roster scope
// used by organizations.SmartClassroomRoster.
func classroomRosterTx(ctx context.Context, tx pgx.Tx, schoolID, classID string) ([]string, error) {
	rows, err := tx.Query(ctx, `
		SELECT u.id::text
		FROM class_memberships cm
		JOIN users u ON u.id=cm.user_id AND u.status='active'
		JOIN school_memberships sm
		  ON sm.user_id=u.id AND sm.school_id=$1::uuid
		 AND sm.role='student' AND sm.status='active'
		JOIN classes c ON c.id=cm.class_id AND c.school_id=sm.school_id AND c.status='active'
		WHERE cm.class_id=$2::uuid AND cm.status='active'
		ORDER BY u.id
	`, schoolID, classID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}
