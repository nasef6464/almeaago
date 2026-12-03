package postgres

import (
	"context"
	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

func validateAssessmentCollectionSource(ctx context.Context, tx pgx.Tx, w assessment.Write) error {
	ids, err := assessment.CollectionSourceIDs(w.Version.Presentation)
	if err != nil {
		return assessment.ErrConflict
	}
	if len(ids) == 0 {
		return nil
	}
	if len(w.Questions) == 0 || w.OwnerType != assessment.OwnerPlatform {
		return assessment.ErrConflict
	}
	questions := make([]string, 0, len(w.Questions))
	for _, q := range w.Questions {
		questions = append(questions, q.QuestionID)
	}
	var banks, covered int
	err = tx.QueryRow(ctx, `
 WITH scope AS (
  SELECT id FROM question_collections WHERE id::text=ANY($1::text[]) AND path_id=$2::uuid
    AND ($3='' OR subject_id=NULLIF($3,'')::uuid) FOR SHARE
 ), members AS (
  SELECT m.question_id,m.collection_id FROM question_collection_members m JOIN scope c ON c.id=m.collection_id
  WHERE m.question_id::text=ANY($4::text[]) FOR SHARE OF m
 )
 SELECT (SELECT count(DISTINCT collection_id) FROM members), (SELECT count(DISTINCT question_id) FROM members)
 `, ids, w.Version.PathID, w.Version.SubjectID, questions).Scan(&banks, &covered)
	if err != nil {
		return mapError(err)
	}
	if banks != len(ids) || covered != len(questions) {
		return assessment.ErrConflict
	}
	return nil
}
