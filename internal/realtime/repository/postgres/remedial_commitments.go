package postgres

import (
	"context"
	"time"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// ListRemedialCommitments returns only recorded scheduled conflicts in the
// authorized school, and intersects target IDs with the explicit learner set.
// This does not assert complete teacher or school calendar availability.
func (r *Repository) ListRemedialCommitments(ctx context.Context, schoolID, classID string, teacherIDs, studentIDs []string, start, end time.Time, limit int) ([]realtime.RemedialCommitment, error) {
	if limit < 1 || limit > 501 || len(teacherIDs) > 50 || len(studentIDs) > 50 || !start.Before(end) {
		return nil, realtime.ErrInvalidInput
	}
	rows, err := r.db.Query(ctx, `
 SELECT teacher_id::text,class_id::text,
 ARRAY(SELECT target FROM jsonb_array_elements_text(target_student_ids) AS targets(target) WHERE target=ANY($4::text[])),
 scheduled_at,scheduled_at+duration_minutes*interval '1 minute'
 FROM classroom_remedial_schedules
 WHERE school_id=$1::uuid AND status='scheduled'
 AND scheduled_at>=$5::timestamptz-interval '180 minutes' AND scheduled_at<$6::timestamptz
 AND scheduled_at+duration_minutes*interval '1 minute'>$5::timestamptz
 AND (class_id=$2::uuid OR teacher_id=ANY($3::uuid[]) OR target_student_ids ?| $4::text[])
 ORDER BY scheduled_at,id LIMIT $7`, schoolID, classID, teacherIDs, studentIDs, start, end, limit)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := []realtime.RemedialCommitment{}
	for rows.Next() {
		var c realtime.RemedialCommitment
		if err := rows.Scan(&c.TeacherID, &c.ClassID, &c.StudentIDs, &c.Start, &c.End); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}
