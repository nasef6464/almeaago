package postgres

import (
	"context"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (r *Repository) ListQuestionNoteGroups(ctx context.Context, page int) ([]assessment.QuestionNoteGroup, bool, error) {
	const size = 30
	rows, err := r.db.Query(ctx, `
	 WITH grouped AS (
	   SELECT question_id,question_version,count(*)::int AS note_count,max(updated_at) AS last_note
	   FROM assessment_question_notes GROUP BY question_id,question_version
	   ORDER BY last_note DESC,question_id,question_version DESC LIMIT $1 OFFSET $2
	 )
	 SELECT g.question_id::text,q.question_code,g.question_version,q.current_version,v.text_content,
	        g.note_count,g.last_note,s.status,s.revision
	 FROM grouped g JOIN assessment_question_note_groups s USING (question_id,question_version)
	 JOIN question_versions v ON (v.question_id,v.version)=(g.question_id,g.question_version)
	 JOIN questions q ON q.id=g.question_id
	 ORDER BY g.last_note DESC,g.question_id,g.question_version DESC`, size+1, (page-1)*size)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	items := make([]assessment.QuestionNoteGroup, 0, size+1)
	for rows.Next() {
		var item assessment.QuestionNoteGroup
		if err := rows.Scan(&item.QuestionID, &item.QuestionCode, &item.QuestionVersion, &item.CurrentVersion, &item.Stem, &item.NoteCount, &item.UpdatedAt, &item.Status, &item.Revision); err != nil {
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

func (r *Repository) ListQuestionNoteDetails(ctx context.Context, id string, version, page int) ([]assessment.QuestionNoteDetail, bool, error) {
	const size = 30
	rows, err := r.db.Query(ctx, `
	  SELECT n.id::text,n.note,CASE WHEN a.attempt_kind='self' THEN 'اختبار ذاتي'
	    ELSE COALESCE(v.title,'اختبار سابق') END,n.updated_at
	  FROM assessment_question_notes n JOIN assessment_attempts a ON a.id=n.attempt_id
	  LEFT JOIN assessment_versions v ON (v.assessment_id,v.version)=(a.assessment_id,a.assessment_version)
	  WHERE n.question_id=$1::uuid AND n.question_version=$2
	  ORDER BY n.updated_at DESC,n.id DESC LIMIT $3 OFFSET $4`, id, version, size+1, (page-1)*size)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	items := make([]assessment.QuestionNoteDetail, 0, size+1)
	for rows.Next() {
		var item assessment.QuestionNoteDetail
		if err := rows.Scan(&item.ID, &item.Note, &item.AssessmentTitle, &item.UpdatedAt); err != nil {
			return nil, false, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, false, err
	}
	return items[:min(len(items), size)], len(items) > size, nil
}

func (r *Repository) SetQuestionNoteGroupStatus(ctx context.Context, id string, version, revision int, status string) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var current int
	if err = tx.QueryRow(ctx, `SELECT revision FROM assessment_question_note_groups
	    WHERE question_id=$1::uuid AND question_version=$2 FOR UPDATE`, id, version).Scan(&current); err != nil {
		return mapError(err)
	}
	if current != revision {
		return assessment.ErrConflict
	}
	var exists bool
	if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM assessment_question_notes WHERE question_id=$1::uuid AND question_version=$2)`, id, version).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return assessment.ErrNotFound
	}
	if _, err = tx.Exec(ctx, `UPDATE assessment_question_note_groups SET status=$3,revision=revision+1
	  WHERE question_id=$1::uuid AND question_version=$2`, id, version, status); err != nil {
		return mapError(err)
	}
	return tx.Commit(ctx)
}
