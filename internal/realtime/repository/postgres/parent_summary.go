package postgres

import (
	"context"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// ParentClassroomSessions returns ended sessions of the child's classes in
// the last 60 days, under the canonical parent-authority model: an active
// relationship, an active student with the student role, and either a
// family link without a school or a school link whose school is active and
// where the student is still an active member. linked reports whether any
// qualifying relationship exists, so the service can answer forbidden
// instead of an empty list for an unlinked child.
const parentAuthorityExists = `
	SELECT 1
	FROM parent_student_relationships ps
	JOIN users student ON student.id=ps.student_user_id AND student.status='active'
	JOIN user_roles ur ON ur.user_id=student.id AND ur.role='student'
	WHERE ps.parent_user_id=$1::uuid AND ps.student_user_id=$2::uuid AND ps.status='active'
	  AND (ps.school_id IS NULL OR EXISTS(
		SELECT 1 FROM schools school
		JOIN school_memberships sm ON sm.school_id=school.id
		WHERE school.id=ps.school_id AND school.status='active'
		  AND sm.user_id=ps.student_user_id AND sm.role='student' AND sm.status='active'
	  ))`

func (r *Repository) ParentClassroomSessions(ctx context.Context, parentID, studentID string) ([]realtime.ParentClassroomSession, bool, error) {
	var linked bool
	err := r.db.QueryRow(ctx, `SELECT EXISTS(`+parentAuthorityExists+`)`, parentID, studentID).Scan(&linked)
	if err != nil {
		return nil, false, mapError(err)
	}
	if !linked {
		return nil, false, nil
	}
	rows, err := r.db.Query(ctx, `
		SELECT s.id::text, COALESCE(sc.name,''), COALESCE(c.name,''), COALESCE(sub.name,''),
		       COALESCE(t.name,''), s.day, s.period, s.started_at, s.ended_at,
		       COALESCE(p.attendance_status,'absent'), p.joined_at IS NOT NULL, COALESCE(p.joined_method,''),
		       (SELECT count(*)::int FROM classroom_questions q
		         WHERE q.session_id=s.id AND q.published_at IS NOT NULL),
		       (SELECT count(*)::int FROM classroom_responses resp
		         WHERE resp.session_id=s.id AND resp.student_id=$2::uuid),
		       (SELECT count(*)::int FROM classroom_responses resp
		         WHERE resp.session_id=s.id AND resp.student_id=$2::uuid AND resp.is_correct)
		FROM classroom_sessions s
		JOIN class_memberships cm ON cm.class_id=s.class_id AND cm.user_id=$2::uuid AND cm.status='active'
		 AND cm.joined_at <= COALESCE(s.started_at, s.ended_at)
		LEFT JOIN schools sc ON sc.id=s.school_id
		LEFT JOIN classes c ON c.id=s.class_id
		LEFT JOIN subjects sub ON sub.id=s.subject_id
		LEFT JOIN users t ON t.id=s.teacher_id
		LEFT JOIN classroom_participants p ON p.session_id=s.id AND p.student_id=$2::uuid
		WHERE s.status IN ('ended','archived')
		  AND s.ended_at >= now() - interval '60 days'
		  AND EXISTS(
			SELECT 1
			FROM parent_student_relationships ps
			JOIN users student ON student.id=ps.student_user_id AND student.status='active'
			JOIN user_roles ur ON ur.user_id=student.id AND ur.role='student'
			WHERE ps.parent_user_id=$1::uuid AND ps.student_user_id=$2::uuid AND ps.status='active'
			  AND (ps.school_id IS NULL OR (ps.school_id=s.school_id AND EXISTS(
				SELECT 1 FROM schools school
				JOIN school_memberships sm ON sm.school_id=school.id
				WHERE school.id=ps.school_id AND school.status='active'
				  AND sm.user_id=ps.student_user_id AND sm.role='student' AND sm.status='active'
			  )))
		  )
		ORDER BY s.ended_at DESC, s.id DESC
		LIMIT 50`, parentID, studentID)
	if err != nil {
		return nil, true, mapError(err)
	}
	defer rows.Close()
	out := []realtime.ParentClassroomSession{}
	for rows.Next() {
		var item realtime.ParentClassroomSession
		if err := rows.Scan(&item.SessionID, &item.SchoolName, &item.ClassName, &item.SubjectName,
			&item.TeacherName, &item.Day, &item.Period, &item.StartedAt, &item.EndedAt,
			&item.AttendanceStatus, &item.Joined, &item.JoinedMethod, &item.Questions, &item.Answered, &item.Correct); err != nil {
			return nil, true, mapError(err)
		}
		out = append(out, item)
	}
	return out, true, rows.Err()
}
