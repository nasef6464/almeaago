package postgres

import (
	"context"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// One bounded set-based query: the shared board receives completion only,
// never answers, correctness, grades or rankings.
func (r *Repository) ProjectorProgress(ctx context.Context, sessionID string) ([]realtime.ProjectorProgressRow, error) {
	rows, err := r.db.Query(ctx, `
        WITH active_questions AS (
          SELECT q.ordinal
          FROM classroom_sessions s
          JOIN classroom_questions q ON q.session_id=s.id AND q.batch_id=s.active_batch_id
          WHERE s.id=$1::uuid AND s.status='live' AND q.published_at IS NOT NULL
            AND (s.published_mode='batch' OR q.ordinal=s.active_question_ordinal)
        ), response_counts AS (
          SELECT r.student_id,count(*)::int AS answered
          FROM classroom_responses r JOIN active_questions q ON q.ordinal=r.question_ordinal
          WHERE r.session_id=$1::uuid GROUP BY r.student_id
        )
        SELECT p.student_id::text,u.name,COALESCE(rc.answered,0),
               (SELECT count(*)::int FROM active_questions)
        FROM classroom_participants p JOIN users u ON u.id=p.student_id
        LEFT JOIN response_counts rc ON rc.student_id=p.student_id
        JOIN classroom_sessions s ON s.id=p.session_id AND s.status='live'
        WHERE p.session_id=$1::uuid AND p.joined_at IS NOT NULL
        ORDER BY u.name,p.student_id
    `, sessionID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []realtime.ProjectorProgressRow{}
	for rows.Next() {
		var row realtime.ProjectorProgressRow
		if err = rows.Scan(&row.StudentID, &row.StudentName, &row.Answered, &row.Expected); err != nil {
			return nil, err
		}
		result = append(result, row)
	}
	return result, rows.Err()
}
