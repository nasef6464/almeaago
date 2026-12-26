package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (r *Repository) SaveQuestionNote(ctx context.Context, studentID, attemptID, questionID, note string) error {
	// Bind the report to both the learner's own completed attempt and the exact
	// version they were shown. The client never supplies author or version.
	var saved bool
	err := r.db.QueryRow(ctx, `
  WITH owned AS MATERIALIZED (
   SELECT x.id, x.assessment_id, x.assessment_version
   FROM assessment_attempts x
   LEFT JOIN assessment_versions v ON (v.assessment_id,v.version)=(x.assessment_id,x.assessment_version)
   WHERE x.id=$2::uuid AND x.student_id=$1::uuid AND x.status='submitted'
     AND (x.attempt_kind='self' OR v.allow_question_review)
  ), pinned AS (
   SELECT o.id, s.question_id, s.question_version
   FROM owned o JOIN self_quiz_questions s ON s.attempt_id=o.id
   WHERE o.assessment_id IS NULL AND s.question_id=$3::uuid
   UNION ALL
   SELECT o.id, p.question_id, p.question_version
   FROM owned o CROSS JOIN LATERAL assessment_attempt_questions(o.id,o.assessment_id,o.assessment_version) p
   WHERE o.assessment_id IS NOT NULL AND p.question_id=$3::uuid
  )
  INSERT INTO assessment_question_notes(attempt_id,question_id,question_version,note)
  SELECT id,question_id,question_version,$4 FROM pinned
  ON CONFLICT (attempt_id,question_id) DO UPDATE SET note=EXCLUDED.note,
   updated_at=CASE WHEN assessment_question_notes.note IS DISTINCT FROM EXCLUDED.note
                    THEN now() ELSE assessment_question_notes.updated_at END
  RETURNING true
 `, studentID, attemptID, questionID, note).Scan(&saved)
	return mapError(err)
}

// An absent note gives the same result for an unowned attempt or an attempt
// without that note, so this read discloses nothing about another learner.
func (r *Repository) GetQuestionNote(ctx context.Context, studentID, attemptID, questionID string) (*string, error) {
	var note string
	err := r.db.QueryRow(ctx, `SELECT n.note FROM assessment_question_notes n
 JOIN assessment_attempts a ON a.id=n.attempt_id
 WHERE n.attempt_id=$1::uuid AND n.question_id=$2::uuid AND a.student_id=$3::uuid`, attemptID, questionID, studentID).Scan(&note)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &note, nil
}

func (r *Repository) ListQuestionNotes(ctx context.Context, page int) ([]assessment.QuestionNote, bool, error) {
	const size = 30
	rows, err := r.db.Query(ctx, `
 SELECT n.id::text,
        n.question_id::text,q.question_code,n.question_version,v.text_content,n.note,n.updated_at
 FROM assessment_question_notes n
 JOIN question_versions v ON (v.question_id,v.version)=(n.question_id,n.question_version)
 JOIN questions q ON q.id=n.question_id
 ORDER BY n.updated_at DESC,n.attempt_id DESC,n.question_id DESC
 LIMIT $1 OFFSET $2`, size+1, (page-1)*size)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	items := make([]assessment.QuestionNote, 0, size+1)
	for rows.Next() {
		var item assessment.QuestionNote
		if err := rows.Scan(&item.ID, &item.QuestionID, &item.QuestionCode, &item.QuestionVersion, &item.Stem, &item.Note, &item.UpdatedAt); err != nil {
			return nil, false, err
		}
		item.Stem = question.LearnerStem(item.Stem, item.QuestionCode)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, false, err
	}
	return items[:min(len(items), size)], len(items) > size, nil
}
