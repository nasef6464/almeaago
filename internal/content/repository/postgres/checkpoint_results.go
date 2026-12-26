package postgres

import (
	"context"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	"github.com/nasef6464/almeaago/internal/platform/checkpoints"
)

func (r *Repository) ListCheckpointResults(ctx context.Context, student, courseID, topicID, lessonID string) ([]checkpoints.Result, error) {
	rows, err := r.db.Query(ctx, `
 SELECT question_id,definition_fingerprint,passed FROM lesson_checkpoint_results
 WHERE student_id=$1::uuid AND lesson_id=$2::uuid
 AND course_id IS NOT DISTINCT FROM NULLIF($3,'')::uuid AND topic_id IS NOT DISTINCT FROM NULLIF($4,'')::uuid
 ORDER BY question_id
 `, student, lessonID, courseID, topicID)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := []checkpoints.Result{}
	for rows.Next() {
		var row checkpoints.Result
		if err := rows.Scan(&row.ID, &row.Fingerprint, &row.Passed); err != nil {
			return nil, mapError(err)
		}
		out = append(out, row)
	}
	return out, mapError(rows.Err())
}

func (r *Repository) SaveCheckpointResult(ctx context.Context, student, courseID, topicID, lessonID string, revision int, result checkpoints.Result) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return mapError(err)
	}
	defer tx.Rollback(ctx)
	var current int
	if err = tx.QueryRow(ctx, `SELECT revision FROM lessons WHERE id=$1::uuid FOR SHARE`, lessonID).Scan(&current); err != nil {
		return mapError(err)
	}
	if current != revision {
		return content.ErrConflict
	}
	if _, err = tx.Exec(ctx, `
 INSERT INTO lesson_checkpoint_results(student_id,lesson_id,course_id,topic_id,question_id,definition_fingerprint,passed)
 VALUES($1::uuid,$2::uuid,NULLIF($3,'')::uuid,NULLIF($4,'')::uuid,$5,$6,$7)
 ON CONFLICT (student_id,lesson_id,course_id,topic_id,question_id,definition_fingerprint)
 DO UPDATE SET passed=lesson_checkpoint_results.passed OR EXCLUDED.passed
 `, student, lessonID, courseID, topicID, result.ID, result.Fingerprint, result.Passed); err != nil {
		return mapError(err)
	}
	return mapError(tx.Commit(ctx))
}
