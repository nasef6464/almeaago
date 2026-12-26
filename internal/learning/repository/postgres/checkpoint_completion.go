package postgres

import (
	"context"
	"github.com/jackc/pgx/v5"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	"github.com/nasef6464/almeaago/internal/platform/checkpoints"
)

// Called inside the progress/reward transaction. Lock the current lesson to
// serialize with authored edits and validate only server-graded current passes.
func requireCheckpointPasses(ctx context.Context, tx pgx.Tx, student, lessonID, courseID, topicID, progressID string) error {
	var status string
	if err := tx.QueryRow(ctx, `SELECT status FROM lesson_progress WHERE id=$1::uuid FOR UPDATE`, progressID).Scan(&status); err != nil {
		return err
	}
	if status == "completed" {
		return nil
	}
	var kind, body string
	if err := tx.QueryRow(ctx, `SELECT lesson_type,content_text FROM lessons WHERE id=$1::uuid FOR SHARE`, lessonID).Scan(&kind, &body); err != nil {
		return err
	}
	if kind != "video" {
		return nil
	}
	definitions, err := checkpoints.Parse(body)
	if err != nil {
		return learning.ErrConflict
	}
	for _, d := range definitions {
		if !d.Required {
			continue
		}
		var passed bool
		if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM lesson_checkpoint_results
   WHERE student_id=$1::uuid AND lesson_id=$2::uuid
   AND course_id IS NOT DISTINCT FROM NULLIF($3,'')::uuid AND topic_id IS NOT DISTINCT FROM NULLIF($4,'')::uuid
   AND question_id=$5 AND definition_fingerprint=$6 AND passed)`, student, lessonID, courseID, topicID, d.ID, d.Fingerprint).Scan(&passed); err != nil {
			return err
		}
		if !passed {
			return learning.ErrConflict
		}
	}
	return nil
}
