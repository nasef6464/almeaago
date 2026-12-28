package postgres

import (
	"context"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// ListStudentLiveSessions starts from current roster membership, not historic
// participants. The same active school/contract predicate protects staff lists,
// and the join endpoint revalidates the membership at the moment of entry.
func (r *Repository) ListStudentLiveSessions(ctx context.Context, studentID string, limit int) ([]realtime.StudentLiveSession, error) {
	rows, err := r.db.Query(ctx, `
		SELECT classroom_sessions.id::text, school.name, class.name, subject.name,
		       teacher.name, classroom_sessions.started_at
		FROM class_memberships cm
		JOIN classes class ON class.id=cm.class_id
		JOIN classroom_sessions ON classroom_sessions.class_id=class.id
		  AND classroom_sessions.school_id=class.school_id AND classroom_sessions.status='live'
		JOIN users student ON student.id=cm.user_id AND student.status='active'
		JOIN schools school ON school.id=class.school_id
		JOIN subjects subject ON subject.id=classroom_sessions.subject_id
		JOIN users teacher ON teacher.id=classroom_sessions.teacher_id
		WHERE cm.user_id=$1::uuid AND cm.status='active'
		  AND EXISTS (SELECT 1 FROM school_memberships sm
		    WHERE sm.user_id=cm.user_id AND sm.school_id=class.school_id AND sm.role='student' AND sm.status='active')
		  AND `+activeRealtimeSchoolClassSQL("classroom_sessions")+`
		ORDER BY classroom_sessions.started_at DESC, classroom_sessions.id DESC
		LIMIT $2
	`, studentID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make([]realtime.StudentLiveSession, 0)
	for rows.Next() {
		var row realtime.StudentLiveSession
		if err := rows.Scan(&row.ID, &row.SchoolName, &row.ClassName, &row.SubjectName, &row.TeacherName, &row.StartedAt); err != nil {
			return nil, err
		}
		result = append(result, row)
	}
	return result, rows.Err()
}
