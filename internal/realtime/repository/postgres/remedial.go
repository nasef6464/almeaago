package postgres

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/jackc/pgx/v5"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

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
		if !isCanonicalUUID(trimmedSkill) {
			return realtime.RemedialSchedule{}, realtime.ErrInvalidInput
		}
		var skillExists bool
		if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM skills WHERE id=$1::uuid)`, trimmedSkill).Scan(&skillExists); err != nil {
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
