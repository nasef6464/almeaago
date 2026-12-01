package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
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
		FOR UPDATE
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

func (r *Repository) CreateRemedialSchedule(
	ctx context.Context,
	record realtime.CreateRemedialScheduleRecord,
) (realtime.RemedialSchedule, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.RemedialSchedule{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	uniqueTargets := uniqueStrings(record.TargetStudentIDs)
	if len(uniqueTargets) > 0 {
		var validCount int
		if err = tx.QueryRow(ctx, `
			SELECT count(*)::int
			FROM unnest($1::uuid[]) AS req(student_id)
			JOIN users u
			  ON u.id=req.student_id
			 AND u.status='active'
			JOIN school_memberships sm
			  ON sm.user_id=u.id
			 AND sm.school_id=$2::uuid
			 AND sm.role='student'
			 AND sm.status='active'
			JOIN classes c
			  ON c.id=$3::uuid
			 AND c.school_id=sm.school_id
			 AND c.status='active'
			JOIN class_memberships cm
			  ON cm.class_id=c.id
			 AND cm.user_id=u.id
			 AND cm.status='active'
		`, uniqueTargets, record.SchoolID, record.ClassID).Scan(&validCount); err != nil {
			return realtime.RemedialSchedule{}, mapError(err)
		}
		if validCount != len(uniqueTargets) {
			return realtime.RemedialSchedule{}, realtime.ErrInvalidInput
		}
	}

	targetJSON, err := json.Marshal(uniqueTargets)
	if err != nil {
		return realtime.RemedialSchedule{}, err
	}

	var skillParam any
	if trimmedSkill := strings.TrimSpace(record.SkillID); trimmedSkill != "" {
		var skillExists bool
		if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM skills WHERE id::text=$1)`, trimmedSkill).Scan(&skillExists); err != nil {
			return realtime.RemedialSchedule{}, mapError(err)
		}
		if !skillExists {
			return realtime.RemedialSchedule{}, realtime.ErrInvalidInput
		}
		skillParam = trimmedSkill
	}

	var sessionParam any
	if strings.TrimSpace(record.SourceSessionID) != "" {
		sessionParam = strings.TrimSpace(record.SourceSessionID)
	}

	var out realtime.RemedialSchedule
	var targetRaw []byte
	err = tx.QueryRow(ctx, `
		INSERT INTO classroom_remedial_schedules(
			source_session_id,school_id,class_id,subject_id,teacher_id,
			skill_id,skill_name,title,scheduled_at,duration_minutes,provider,meeting_url,target_student_ids,status
		)
		VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::uuid,$7,$8,$9,$10,$11,$12,$13::jsonb,'scheduled')
		RETURNING
			id::text,COALESCE(source_session_id::text,''),school_id::text,class_id::text,subject_id::text,teacher_id::text,
			COALESCE(skill_id::text,''),skill_name,title,scheduled_at,duration_minutes,provider,meeting_url,
			target_student_ids,status,created_at
	`,
		sessionParam,
		record.SchoolID,
		record.ClassID,
		record.SubjectID,
		record.TeacherID,
		skillParam,
		record.SkillName,
		record.Title,
		record.ScheduledAt,
		record.DurationMinutes,
		record.Provider,
		record.MeetingURL,
		targetJSON,
	).Scan(
		&out.ID,
		&out.SourceSessionID,
		&out.SchoolID,
		&out.ClassID,
		&out.SubjectID,
		&out.TeacherID,
		&out.SkillID,
		&out.SkillName,
		&out.Title,
		&out.ScheduledAt,
		&out.DurationMinutes,
		&out.Provider,
		&out.MeetingURL,
		&targetRaw,
		&out.Status,
		&out.CreatedAt,
	)
	if err != nil {
		return realtime.RemedialSchedule{}, mapError(err)
	}
	if err = json.Unmarshal(targetRaw, &out.TargetStudentIDs); err != nil {
		return realtime.RemedialSchedule{}, err
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  record.TeacherID,
		Action:       "realtime.classroom.remedial.schedule",
		ResourceType: "classroom_remedial_schedule",
		ResourceID:   out.ID,
		Metadata: map[string]any{
			"sourceSessionId": record.SourceSessionID,
			"schoolId":        record.SchoolID,
			"classId":         record.ClassID,
			"skillId":         out.SkillID,
			"provider":        record.Provider,
		},
	}); err != nil {
		return realtime.RemedialSchedule{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return realtime.RemedialSchedule{}, err
	}
	return out, nil
}

const remedialScheduleSelect = `
	SELECT
		id::text,COALESCE(source_session_id::text,''),school_id::text,class_id::text,subject_id::text,teacher_id::text,
		COALESCE(skill_id::text,''),skill_name,title,scheduled_at,duration_minutes,provider,meeting_url,
		target_student_ids,status,created_at
	FROM classroom_remedial_schedules
`

func scanRemedialSchedules(rows pgx.Rows) ([]realtime.RemedialSchedule, error) {
	defer rows.Close()
	out := []realtime.RemedialSchedule{}
	for rows.Next() {
		var item realtime.RemedialSchedule
		var targetRaw []byte
		if err := rows.Scan(
			&item.ID,
			&item.SourceSessionID,
			&item.SchoolID,
			&item.ClassID,
			&item.SubjectID,
			&item.TeacherID,
			&item.SkillID,
			&item.SkillName,
			&item.Title,
			&item.ScheduledAt,
			&item.DurationMinutes,
			&item.Provider,
			&item.MeetingURL,
			&targetRaw,
			&item.Status,
			&item.CreatedAt,
		); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(targetRaw, &item.TargetStudentIDs); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *Repository) ListTeacherRemedialSchedules(
	ctx context.Context,
	teacherID, schoolID, sessionID string,
	limit int,
) ([]realtime.RemedialSchedule, error) {
	rows, err := r.db.Query(ctx, remedialScheduleSelect+`
		WHERE teacher_id=$1::uuid
		  AND ($2 = '' OR school_id=$2::uuid)
		  AND ($3 = '' OR source_session_id=$3::uuid)
		ORDER BY scheduled_at DESC,created_at DESC
		LIMIT $4
	`, teacherID, strings.TrimSpace(schoolID), strings.TrimSpace(sessionID), limit)
	if err != nil {
		return nil, mapError(err)
	}
	return scanRemedialSchedules(rows)
}

func (r *Repository) ListSupervisorRemedialSchedules(
	ctx context.Context,
	supervisorID, schoolID, sessionID string,
	limit int,
) ([]realtime.RemedialSchedule, error) {
	rows, err := r.db.Query(ctx, remedialScheduleSelect+`
		WHERE EXISTS (
			SELECT 1
			FROM school_supervisor_scopes ss
			WHERE ss.supervisor_user_id=$1::uuid
			  AND ss.school_id=classroom_remedial_schedules.school_id
			  AND ss.status='active'
			  AND (
				ss.scope_type='school'
				OR (ss.scope_type='class' AND ss.class_id=classroom_remedial_schedules.class_id)
			  )
		)
		AND ($2 = '' OR school_id=$2::uuid)
		AND ($3 = '' OR source_session_id=$3::uuid)
		ORDER BY scheduled_at DESC,created_at DESC
		LIMIT $4
	`, supervisorID, strings.TrimSpace(schoolID), strings.TrimSpace(sessionID), limit)
	if err != nil {
		return nil, mapError(err)
	}
	return scanRemedialSchedules(rows)
}

func (r *Repository) ListSchoolAdminRemedialSchedules(
	ctx context.Context,
	adminID, schoolID, sessionID string,
	limit int,
) ([]realtime.RemedialSchedule, error) {
	rows, err := r.db.Query(ctx, remedialScheduleSelect+`
		WHERE EXISTS (
			SELECT 1
			FROM school_memberships sm
			WHERE sm.user_id=$1::uuid
			  AND sm.school_id=classroom_remedial_schedules.school_id
			  AND sm.role='school_admin'
			  AND sm.status='active'
			  AND EXISTS (
				SELECT 1
				FROM school_membership_permissions p
				WHERE p.membership_id=sm.id
				  AND p.permission='SCHOOL_SMART_CLASSROOM_VIEW'
			  )
		)
		AND ($2 = '' OR school_id=$2::uuid)
		AND ($3 = '' OR source_session_id=$3::uuid)
		ORDER BY scheduled_at DESC,created_at DESC
		LIMIT $4
	`, adminID, strings.TrimSpace(schoolID), strings.TrimSpace(sessionID), limit)
	if err != nil {
		return nil, mapError(err)
	}
	return scanRemedialSchedules(rows)
}

func (r *Repository) ListAllRemedialSchedules(
	ctx context.Context,
	schoolID, sessionID string,
	limit int,
) ([]realtime.RemedialSchedule, error) {
	rows, err := r.db.Query(ctx, remedialScheduleSelect+`
		WHERE ($1 = '' OR school_id=$1::uuid)
		  AND ($2 = '' OR source_session_id=$2::uuid)
		ORDER BY scheduled_at DESC,created_at DESC
		LIMIT $3
	`, strings.TrimSpace(schoolID), strings.TrimSpace(sessionID), limit)
	if err != nil {
		return nil, mapError(err)
	}
	return scanRemedialSchedules(rows)
}

func (r *Repository) SynthesizeXAPIStatements(
	ctx context.Context,
	sessionID string,
) ([]realtime.XAPIStatement, error) {
	session, err := r.GetSession(ctx, sessionID)
	if err != nil {
		return nil, err
	}

	statements := []realtime.XAPIStatement{}
	completed := true

	// 1. Participant joins
	joinRows, err := r.db.Query(ctx, `
		SELECT p.student_id::text,COALESCE(u.name,''),p.joined_at,COALESCE(p.joined_method,'')
		FROM classroom_participants p
		LEFT JOIN users u ON u.id=p.student_id
		WHERE p.session_id=$1::uuid AND p.joined_at IS NOT NULL
		ORDER BY p.joined_at ASC
	`, sessionID)
	if err != nil {
		return nil, mapError(err)
	}
	for joinRows.Next() {
		var studentID, studentName, method string
		var joinedAt time.Time
		if scanErr := joinRows.Scan(&studentID, &studentName, &joinedAt, &method); scanErr != nil {
			joinRows.Close()
			return nil, scanErr
		}
		if studentName == "" {
			studentName = studentID
		}
		statements = append(statements, realtime.XAPIStatement{
			ID:        fmt.Sprintf("pg-join-%s-%s", sessionID, studentID),
			Timestamp: joinedAt,
			Actor: realtime.XAPIActor{
				Name:    studentName,
				Account: realtime.XAPIAccount{HomePage: "https://almeaa.com/users", Name: studentID},
			},
			Verb: realtime.XAPIVerb{
				ID:      "http://adlnet.gov/expapi/verbs/launched",
				Display: map[string]string{"ar-SA": "انضم للحصة الذكية", "en-US": "launched"},
			},
			Object: realtime.XAPIObject{
				ID: fmt.Sprintf("https://almeaa.com/classroom/sessions/%s", sessionID),
				Definition: &realtime.XAPIObjectDefinition{
					Name: map[string]string{"ar-SA": fmt.Sprintf("حصة تفاعلية #%s", sessionID)},
					Type: "http://adlnet.gov/expapi/activities/course",
				},
			},
			Result: &realtime.XAPIResult{
				Completion: &completed,
				Response:   method,
			},
		})
	}
	if err = joinRows.Err(); err != nil {
		joinRows.Close()
		return nil, err
	}
	joinRows.Close()

	// 2. Question answers
	respRows, err := r.db.Query(ctx, `
		SELECT r.student_id::text,COALESCE(u.name,''),r.question_ordinal,r.selected_option_index,r.is_correct,r.updated_at
		FROM classroom_responses r
		LEFT JOIN users u ON u.id=r.student_id
		WHERE r.session_id=$1::uuid
		ORDER BY r.updated_at ASC
	`, sessionID)
	if err != nil {
		return nil, mapError(err)
	}
	var totalResponses, totalCorrect int
	for respRows.Next() {
		var studentID, studentName string
		var ordinal, selected int
		var isCorrect bool
		var updatedAt time.Time
		if scanErr := respRows.Scan(&studentID, &studentName, &ordinal, &selected, &isCorrect, &updatedAt); scanErr != nil {
			respRows.Close()
			return nil, scanErr
		}
		if studentName == "" {
			studentName = studentID
		}
		totalResponses++
		if isCorrect {
			totalCorrect++
		}
		correctCopy := isCorrect
		statements = append(statements, realtime.XAPIStatement{
			ID:        fmt.Sprintf("pg-answer-%s-%d-%s", sessionID, ordinal, studentID),
			Timestamp: updatedAt,
			Actor: realtime.XAPIActor{
				Name:    studentName,
				Account: realtime.XAPIAccount{HomePage: "https://almeaa.com/users", Name: studentID},
			},
			Verb: realtime.XAPIVerb{
				ID:      "http://adlnet.gov/expapi/verbs/answered",
				Display: map[string]string{"ar-SA": "أجاب على السؤال", "en-US": "answered"},
			},
			Object: realtime.XAPIObject{
				ID: fmt.Sprintf("https://almeaa.com/classroom/sessions/%s/questions/%d", sessionID, ordinal),
				Definition: &realtime.XAPIObjectDefinition{
					Name: map[string]string{"ar-SA": fmt.Sprintf("سؤال #%d", ordinal+1)},
					Type: "http://adlnet.gov/expapi/activities/cmi.interaction",
				},
			},
			Result: &realtime.XAPIResult{
				Response:   fmt.Sprint(selected),
				Success:    &correctCopy,
				Completion: &completed,
			},
		})
	}
	if err = respRows.Err(); err != nil {
		respRows.Close()
		return nil, err
	}
	respRows.Close()

	// 3. Hand raises
	handRows, err := r.db.Query(ctx, `
		SELECT h.student_id::text,COALESCE(u.name,''),h.raised_at
		FROM classroom_hand_raises h
		LEFT JOIN users u ON u.id=h.student_id
		WHERE h.session_id=$1::uuid
		ORDER BY h.raised_at ASC
	`, sessionID)
	if err != nil {
		return nil, mapError(err)
	}
	for handRows.Next() {
		var studentID, studentName string
		var raisedAt time.Time
		if scanErr := handRows.Scan(&studentID, &studentName, &raisedAt); scanErr != nil {
			handRows.Close()
			return nil, scanErr
		}
		if studentName == "" {
			studentName = studentID
		}
		statements = append(statements, realtime.XAPIStatement{
			ID:        fmt.Sprintf("pg-hand-%s-%s", sessionID, studentID),
			Timestamp: raisedAt,
			Actor: realtime.XAPIActor{
				Name:    studentName,
				Account: realtime.XAPIAccount{HomePage: "https://almeaa.com/users", Name: studentID},
			},
			Verb: realtime.XAPIVerb{
				ID:      "http://adlnet.gov/expapi/verbs/requested",
				Display: map[string]string{"ar-SA": "رفع اليد للمشاركة", "en-US": "requested"},
			},
			Object: realtime.XAPIObject{
				ID: fmt.Sprintf("https://almeaa.com/classroom/sessions/%s/hand-raise", sessionID),
				Definition: &realtime.XAPIObjectDefinition{
					Name: map[string]string{"ar-SA": "طلب المشاركة الصوتية"},
					Type: "http://adlnet.gov/expapi/activities/interaction",
				},
			},
		})
	}
	if err = handRows.Err(); err != nil {
		handRows.Close()
		return nil, err
	}
	handRows.Close()

	// 4. Session completion
	if (session.Status == realtime.SessionEnded || session.Status == realtime.SessionArchived) && session.EndedAt != nil {
		var teacherName string
		_ = r.db.QueryRow(ctx, `SELECT COALESCE(name,'') FROM users WHERE id=$1::uuid`, session.TeacherID).Scan(&teacherName)
		if teacherName == "" {
			teacherName = session.TeacherID
		}
		var rawScore float64
		if totalResponses > 0 {
			rawScore = float64(int(float64(totalCorrect)/float64(totalResponses)*100 + 0.5))
		}
		minScore := 0.0
		maxScore := 100.0
		scaled := rawScore / 100.0
		statements = append(statements, realtime.XAPIStatement{
			ID:        fmt.Sprintf("pg-complete-%s", sessionID),
			Timestamp: *session.EndedAt,
			Actor: realtime.XAPIActor{
				Name:    teacherName,
				Account: realtime.XAPIAccount{HomePage: "https://almeaa.com/users", Name: session.TeacherID},
			},
			Verb: realtime.XAPIVerb{
				ID:      "http://adlnet.gov/expapi/verbs/completed",
				Display: map[string]string{"ar-SA": "أنهى الحصة التفاعلية", "en-US": "completed"},
			},
			Object: realtime.XAPIObject{
				ID: fmt.Sprintf("https://almeaa.com/classroom/sessions/%s", sessionID),
				Definition: &realtime.XAPIObjectDefinition{
					Name: map[string]string{"ar-SA": "الحصة الذكية المكتملة"},
					Type: "http://adlnet.gov/expapi/activities/assessment",
				},
			},
			Result: &realtime.XAPIResult{
				Completion: &completed,
				Score: &realtime.XAPIScore{
					Raw:    &rawScore,
					Min:    &minScore,
					Max:    &maxScore,
					Scaled: &scaled,
				},
				Response: fmt.Sprintf("%d إجابات مسجلة", totalResponses),
			},
		})
	}

	sort.SliceStable(statements, func(i, j int) bool {
		return statements[i].Timestamp.After(statements[j].Timestamp)
	})
	return statements, nil
}
