package postgres

import "context"

func (r *Repository) ListInteractiveAnswers(ctx context.Context, studentID, courseID, lessonID string) ([]string, error) {
	rows, err := r.db.Query(ctx, `
		SELECT question_id FROM lesson_interactive_answers
		WHERE student_id=$1::uuid AND course_id=$2::uuid AND lesson_id=$3::uuid
		ORDER BY question_id
	`, studentID, courseID, lessonID)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, mapError(err)
		}
		ids = append(ids, id)
	}
	return ids, mapError(rows.Err())
}

func (r *Repository) AddInteractiveAnswers(ctx context.Context, studentID, courseID, lessonID string, ids []string) error {
	// Consistent key order also avoids lock-order inversions between overlapping batches.
	_, err := r.db.Exec(ctx, `
		INSERT INTO lesson_interactive_answers(student_id,course_id,lesson_id,question_id)
		SELECT $1::uuid,$2::uuid,$3::uuid,question_id
		FROM unnest($4::text[]) AS answers(question_id)
		ORDER BY question_id
		ON CONFLICT (student_id,course_id,lesson_id,question_id) DO NOTHING
	`, studentID, courseID, lessonID, ids)
	return mapError(err)
}
