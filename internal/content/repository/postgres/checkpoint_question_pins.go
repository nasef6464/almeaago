package postgres

import (
	"context"
	"encoding/json"
	"github.com/jackc/pgx/v5"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	"strings"
)

func hasLessonCheckpointPinData(write content.LessonWrite) bool {
	return write.LessonType == content.LessonVideo && strings.Contains(write.ContentText, "sourceQuestionId")
}

// This is the content aggregate's dependency record. Lesson JSON carries the
// current immutable display snapshot; pins retain the referenced revisions.
func replaceLessonCheckpointPinsTx(ctx context.Context, tx pgx.Tx, lessonID string, write content.LessonWrite) error {
	if _, err := tx.Exec(ctx, `DELETE FROM lesson_checkpoint_question_pins WHERE lesson_id=$1::uuid`, lessonID); err != nil {
		return mapError(err)
	}
	if write.LessonType != content.LessonVideo {
		return nil
	}
	var doc struct {
		Questions []struct {
			ID         string `json:"id"`
			QuestionID string `json:"sourceQuestionId"`
			Version    int    `json:"sourceQuestionVersion"`
		} `json:"interactiveQuestions"`
	}
	// Historical descriptions and invalid historical inline collections
	// have no asserted provenance. New source references were validated by
	// the content application service.
	if json.Unmarshal([]byte(write.ContentText), &doc) != nil {
		return nil
	}
	for _, q := range doc.Questions {
		if q.QuestionID == "" && q.Version == 0 {
			continue
		}
		if q.QuestionID == "" || q.Version < 1 {
			return content.ErrConflict
		}
		if _, err := tx.Exec(ctx, `INSERT INTO lesson_checkpoint_question_pins(lesson_id,checkpoint_id,question_id,question_version)
			VALUES($1::uuid,$2,$3::uuid,$4)`, lessonID, q.ID, q.QuestionID, q.Version); err != nil {
			return mapError(err)
		}
	}
	return nil
}

func (r *Repository) loadLessonCheckpointPins(ctx context.Context, lessonID string) ([]content.LessonCheckpointPin, error) {
	rows, err := r.db.Query(ctx, `SELECT checkpoint_id, question_id::text, question_version FROM lesson_checkpoint_question_pins WHERE lesson_id=$1::uuid ORDER BY checkpoint_id`, lessonID)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := []content.LessonCheckpointPin{}
	for rows.Next() {
		var pin content.LessonCheckpointPin
		if err := rows.Scan(&pin.CheckpointID, &pin.QuestionID, &pin.QuestionVersion); err != nil {
			return nil, mapError(err)
		}
		out = append(out, pin)
	}
	return out, mapError(rows.Err())
}
