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
	// Lock banks, then question rows, in the same order as self-quiz and
	// bulk updates. Re-evaluate effective membership after obtaining locks.
	var lockedBanks int
	err = tx.QueryRow(ctx, `SELECT count(*) FROM (
	  SELECT id FROM question_collections WHERE id::text=ANY($1::text[]) AND path_id=$2::uuid
	    AND ($3='' OR subject_id=NULLIF($3,'')::uuid) ORDER BY id FOR SHARE
	) locked`, ids, w.Version.PathID, w.Version.SubjectID).Scan(&lockedBanks)
	if err != nil {
		return mapError(err)
	}
	if lockedBanks != len(ids) {
		return assessment.ErrConflict
	}
	var lockedQuestions int
	if err = tx.QueryRow(ctx, `SELECT count(*) FROM (
	  SELECT id FROM questions WHERE id=ANY($1::uuid[]) ORDER BY id FOR SHARE
	) locked`, questions).Scan(&lockedQuestions); err != nil {
		return mapError(err)
	}
	if lockedQuestions != len(questions) {
		return assessment.ErrConflict
	}
	var banks, covered int
	err = tx.QueryRow(ctx, `
 WITH members AS (
  SELECT question_id,collection_id FROM effective_question_collection_members
  WHERE collection_id=ANY($1::uuid[]) AND question_id=ANY($2::uuid[])
 )
 SELECT (SELECT count(DISTINCT collection_id) FROM members), (SELECT count(DISTINCT question_id) FROM members)
 `, ids, questions).Scan(&banks, &covered)
	if err != nil {
		return mapError(err)
	}
	if banks != len(ids) || covered != len(questions) {
		return assessment.ErrConflict
	}
	return nil
}
