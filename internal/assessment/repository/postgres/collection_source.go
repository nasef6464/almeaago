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
	mix, err := assessment.ReadCollectionMix(w.Version.Presentation, ids)
	if err != nil || (mix != nil && mix.Count != len(w.Questions)) {
		return assessment.ErrInvalidCollectionSource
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
	  SELECT id FROM question_collections WHERE id=ANY($1::uuid[]) AND path_id=$2::uuid AND NOT is_archived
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
	if mix != nil {
		return validateAssessmentCollectionMix(ctx, tx, mix, w.Questions)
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

func validateAssessmentCollectionMix(ctx context.Context, tx pgx.Tx, mix *assessment.CollectionMix, placements []assessment.QuestionPlacement) error {
	quotas, err := assessment.CollectionMixQuotas(mix.Count, mix.Weights)
	if err != nil {
		return err
	}
	banks := make([]string, len(mix.Weights))
	bankIndex := make(map[string]int, len(banks))
	for i, w := range mix.Weights {
		banks[i] = w.BankID
		bankIndex[w.BankID] = i
	}
	questions := make([]string, len(placements))
	versions := make([]int, len(placements))
	for i, p := range placements {
		questions[i] = p.QuestionID
		versions[i] = p.QuestionVersion
	}
	var subjectCount int
	if err = tx.QueryRow(ctx, `SELECT count(DISTINCT subject_id) FROM question_collections WHERE id=ANY($1::uuid[]) AND NOT is_archived`, banks).Scan(&subjectCount); err != nil {
		return mapError(err)
	}
	if subjectCount != 1 {
		return assessment.ErrInvalidCollectionSource
	}
	rows, err := tx.Query(ctx, `
	  SELECT m.collection_id::text,m.question_id::text
	  FROM effective_question_collection_members m
	  JOIN unnest($2::uuid[],$3::int[]) AS picked(id,version) ON picked.id=m.question_id
	  JOIN questions q ON q.id=picked.id AND q.current_version=picked.version
	  WHERE m.collection_id=ANY($1::uuid[]) AND q.workflow_status='approved' AND q.owner_type='platform'
	`, banks, questions, versions)
	if err != nil {
		return mapError(err)
	}
	defer rows.Close()
	members := make([][]string, len(banks))
	for rows.Next() {
		var bank, id string
		if err = rows.Scan(&bank, &id); err != nil {
			return err
		}
		members[bankIndex[bank]] = append(members[bankIndex[bank]], id)
	}
	if err = rows.Err(); err != nil {
		return err
	}
	if !assessment.CanAllocateCollectionMix(quotas, members) {
		return assessment.ErrInvalidCollectionSource
	}
	return nil
}
