package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func (r *Repository) ListDueReviewCards(
	ctx context.Context,
	student string,
	tab learning.ReviewTab,
	pathID, subjectID string,
	page, limit int,
	now time.Time,
) ([]learning.ReviewCard, bool, error) {
	args := []any{student, pathID, now, limit + 1, (page - 1) * limit}
	filter := ""
	if tab == learning.ReviewSaved {
		filter = " AND saved_for_review=true"
	} else if tab == learning.ReviewMistakes {
		filter = " AND (has_mistake=true OR review_type='error_recovery')"
	}
	if subjectID != "" {
		args = append(args, subjectID)
		filter += fmt.Sprintf(" AND subject_id=$%d::uuid", len(args))
	}
	rows, err := r.db.Query(ctx, `
		SELECT id::text,question_id::text,question_version,path_id::text,subject_id::text,
		       COALESCE((SELECT code FROM paths WHERE id=review_cards.path_id),''),review_type,saved_for_review,saved_at,has_mistake,next_review_at,updated_at
		FROM review_cards
		WHERE student_id=$1::uuid
		  AND path_id=$2::uuid
		  AND next_review_at <= $3
		  `+filter+`
		ORDER BY next_review_at ASC,id
		LIMIT $4 OFFSET $5
	`, args...)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()

	cards := []learning.ReviewCard{}
	for rows.Next() {
		var card learning.ReviewCard
		if err = rows.Scan(
			&card.ID, &card.QuestionID, &card.QuestionVersion, &card.PathID, &card.SubjectID, &card.PathCode,
			&card.ReviewType, &card.SavedForReview, &card.SavedAt, &card.HasMistake,
			&card.NextReviewAt, &card.UpdatedAt,
		); err != nil {
			return nil, false, err
		}
		cards = append(cards, card)
	}
	if err = rows.Err(); err != nil {
		return nil, false, err
	}
	more := len(cards) > limit
	if more {
		cards = cards[:limit]
	}
	if err = r.loadReviewCardSkills(ctx, cards); err != nil {
		return nil, false, err
	}
	return cards, more, nil
}

func (r *Repository) GetReviewCard(
	ctx context.Context,
	student, cardID string,
) (learning.ReviewCard, error) {
	var card learning.ReviewCard
	err := r.db.QueryRow(ctx, `
		SELECT id::text,question_id::text,question_version,path_id::text,subject_id::text,
		       COALESCE((SELECT code FROM paths WHERE id=review_cards.path_id),''),review_type,saved_for_review,saved_at,has_mistake,next_review_at,updated_at
		FROM review_cards
		WHERE id=$1::uuid AND student_id=$2::uuid
	`, cardID, student).Scan(
		&card.ID, &card.QuestionID, &card.QuestionVersion, &card.PathID, &card.SubjectID, &card.PathCode,
		&card.ReviewType, &card.SavedForReview, &card.SavedAt, &card.HasMistake,
		&card.NextReviewAt, &card.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return card, learning.ErrNotFound
	}
	return card, err
}

func (r *Repository) GetReviewSubmissionByKey(
	ctx context.Context,
	student, key string,
) (*learning.ReviewSubmission, error) {
	var row learning.ReviewSubmission
	err := r.db.QueryRow(ctx, `
		SELECT id::text,student_id::text,review_card_id::text,question_id::text,question_version,
		       selected_option_index,is_correct,evidence_type,quality,review_type_after,next_review_at,submitted_at
		FROM review_answer_submissions
		WHERE student_id=$1::uuid AND submission_key=$2
	`, student, key).Scan(
		&row.ID, &row.StudentID, &row.CardID, &row.QuestionID, &row.QuestionVersion,
		&row.SelectedOptionIndex, &row.Correct, &row.EvidenceType, &row.Quality,
		&row.ReviewTypeAfter, &row.NextReviewAt, &row.SubmittedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

func (r *Repository) ApplyReviewAnswer(
	ctx context.Context,
	event learning.ReviewAnswerEvent,
) (learning.ReviewSubmission, error) {
	tx, err := r.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return learning.ReviewSubmission{}, err
	}
	defer tx.Rollback(ctx)

	if err = lockStudentEvidenceTx(ctx, tx, event.StudentID); err != nil {
		return learning.ReviewSubmission{}, err
	}

	existing, err := findReviewSubmissionTx(ctx, tx, event.StudentID, event.SubmissionKey)
	if err != nil {
		return learning.ReviewSubmission{}, err
	}
	if existing != nil {
		if existing.CardID != event.CardID || existing.SelectedOptionIndex != event.SelectedOptionIndex {
			return learning.ReviewSubmission{}, learning.ErrConflict
		}
		return *existing, nil
	}

	card, err := lockReviewCardForAnswerTx(ctx, tx, event.CardID, event.StudentID)
	if err != nil {
		return learning.ReviewSubmission{}, err
	}
	if err = validateReviewCardAnswer(card, event); err != nil {
		return learning.ReviewSubmission{}, err
	}

	schedule := learning.SM2(learning.SM2Card{
		EaseFactor: card.ease, Interval: card.interval, Repetitions: card.repetitions,
	}, event.Quality, event.OccurredAt)
	afterType := "error_recovery"
	if event.Correct {
		afterType = "mastery_review"
	}

	submission, err := insertReviewSubmissionTx(ctx, tx, event, afterType, schedule)
	if err != nil {
		return learning.ReviewSubmission{}, err
	}
	evidenceID, err := insertReviewEvidenceTx(ctx, tx, event, submission.ID, card.pathID, card.subjectID)
	if err != nil {
		return learning.ReviewSubmission{}, err
	}
	if err = linkReviewEvidenceSkillsTx(ctx, tx, evidenceID, event.CardID); err != nil {
		return learning.ReviewSubmission{}, err
	}
	if err = updateReviewedCardTx(ctx, tx, event, evidenceID, afterType, schedule); err != nil {
		return learning.ReviewSubmission{}, err
	}

	skillIDs, err := reviewCardSkillIDsTx(ctx, tx, event.CardID)
	if err != nil {
		return learning.ReviewSubmission{}, err
	}
	if err = applyReviewSkillProgressTx(ctx, tx, event.StudentID, skillIDs); err != nil {
		return learning.ReviewSubmission{}, err
	}

	if err = tx.Commit(ctx); err != nil {
		return learning.ReviewSubmission{}, err
	}
	return submission, nil
}

// findReviewSubmissionTx loads the submission recorded under an idempotency key.
// A nil result means this key has not been answered yet.
func findReviewSubmissionTx(ctx context.Context, tx pgx.Tx, studentID, submissionKey string) (*learning.ReviewSubmission, error) {
	var row learning.ReviewSubmission
	err := tx.QueryRow(ctx, `
		SELECT id::text,student_id::text,review_card_id::text,question_id::text,question_version,
		       selected_option_index,is_correct,evidence_type,quality,review_type_after,next_review_at,submitted_at
		FROM review_answer_submissions
		WHERE student_id=$1::uuid AND submission_key=$2
	`, studentID, submissionKey).Scan(
		&row.ID, &row.StudentID, &row.CardID, &row.QuestionID, &row.QuestionVersion,
		&row.SelectedOptionIndex, &row.Correct, &row.EvidenceType, &row.Quality,
		&row.ReviewTypeAfter, &row.NextReviewAt, &row.SubmittedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

type reviewCardAnswerState struct {
	questionID      string
	questionVersion int
	pathID          string
	subjectID       string
	ease            float64
	interval        int
	repetitions     int
	nextReviewAt    time.Time
	updatedAt       time.Time
}

// lockReviewCardForAnswerTx locks the answered card so its optimistic token,
// due check, and SM2 fields are read and updated under the same row lock.
func lockReviewCardForAnswerTx(ctx context.Context, tx pgx.Tx, cardID, studentID string) (reviewCardAnswerState, error) {
	var card reviewCardAnswerState
	err := tx.QueryRow(ctx, `
		SELECT question_id::text,question_version,path_id::text,subject_id::text,
		       ease_factor::float8,interval_days,repetitions,next_review_at,updated_at
		FROM review_cards
		WHERE id=$1::uuid AND student_id=$2::uuid
		FOR UPDATE
	`, cardID, studentID).Scan(
		&card.questionID, &card.questionVersion, &card.pathID, &card.subjectID,
		&card.ease, &card.interval, &card.repetitions, &card.nextReviewAt, &card.updatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return reviewCardAnswerState{}, learning.ErrNotFound
	}
	return card, err
}

func validateReviewCardAnswer(card reviewCardAnswerState, event learning.ReviewAnswerEvent) error {
	if !card.updatedAt.Equal(event.ExpectedCardUpdated) ||
		card.questionID != event.QuestionID || card.questionVersion != event.QuestionVersion {
		return learning.ErrConflict
	}
	if event.OccurredAt.Before(card.nextReviewAt) {
		return learning.ErrNotDue
	}
	return nil
}

func insertReviewSubmissionTx(ctx context.Context, tx pgx.Tx, event learning.ReviewAnswerEvent, afterType string, schedule learning.SM2Result) (learning.ReviewSubmission, error) {
	var submission learning.ReviewSubmission
	err := tx.QueryRow(ctx, `
		INSERT INTO review_answer_submissions(
			student_id,review_card_id,question_id,question_version,selected_option_index,
			is_correct,evidence_type,quality,submission_key,review_type_after,next_review_at,submitted_at
		) VALUES(
			$1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8,$9,$10,$11,$12
		)
		RETURNING id::text,student_id::text,review_card_id::text,question_id::text,question_version,
		          selected_option_index,is_correct,evidence_type,quality,review_type_after,next_review_at,submitted_at
	`, event.StudentID, event.CardID, event.QuestionID, event.QuestionVersion,
		event.SelectedOptionIndex, event.Correct, string(event.EvidenceType), event.Quality,
		event.SubmissionKey, afterType, schedule.NextReview, event.OccurredAt).Scan(
		&submission.ID, &submission.StudentID, &submission.CardID, &submission.QuestionID,
		&submission.QuestionVersion, &submission.SelectedOptionIndex, &submission.Correct,
		&submission.EvidenceType, &submission.Quality, &submission.ReviewTypeAfter,
		&submission.NextReviewAt, &submission.SubmittedAt,
	)
	if err != nil {
		if isReviewUniqueViolation(err) {
			return learning.ReviewSubmission{}, learning.ErrConflict
		}
		return learning.ReviewSubmission{}, err
	}
	return submission, nil
}

func insertReviewEvidenceTx(ctx context.Context, tx pgx.Tx, event learning.ReviewAnswerEvent, submissionID, pathID, subjectID string) (string, error) {
	var evidenceID string
	err := tx.QueryRow(ctx, `
		INSERT INTO mastery_evidence(
			student_id,evidence_type,review_submission_id,question_id,question_version,
			path_id,subject_id,answered,is_correct,occurred_at
		) VALUES(
			$1::uuid,$2,$3::uuid,$4::uuid,$5,$6::uuid,$7::uuid,true,$8,$9
		)
		RETURNING id::text
	`, event.StudentID, string(event.EvidenceType), submissionID, event.QuestionID,
		event.QuestionVersion, pathID, subjectID, event.Correct, event.OccurredAt).Scan(&evidenceID)
	if err != nil {
		return "", err
	}
	return evidenceID, nil
}

func linkReviewEvidenceSkillsTx(ctx context.Context, tx pgx.Tx, evidenceID, cardID string) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO mastery_evidence_skills(evidence_id,skill_id)
		SELECT $1::uuid,skill_id
		FROM review_card_skills
		WHERE review_card_id=$2::uuid
		ON CONFLICT DO NOTHING
	`, evidenceID, cardID)
	return err
}

func updateReviewedCardTx(ctx context.Context, tx pgx.Tx, event learning.ReviewAnswerEvent, evidenceID, afterType string, schedule learning.SM2Result) error {
	_, err := tx.Exec(ctx, `
		UPDATE review_cards
		SET review_type=$3,
		    has_mistake=has_mistake OR NOT $4,
		    ease_factor=$5,
		    interval_days=$6,
		    repetitions=$7,
		    next_review_at=$8,
		    last_quality=$9,
		    last_evidence_id=$10::uuid,
		    last_reviewed_at=$11,
		    updated_at=now()
		WHERE id=$1::uuid AND student_id=$2::uuid
	`, event.CardID, event.StudentID, afterType, event.Correct, schedule.EaseFactor,
		schedule.Interval, schedule.Repetitions, schedule.NextReview, event.Quality,
		evidenceID, event.OccurredAt)
	return err
}

func reviewCardSkillIDsTx(ctx context.Context, tx pgx.Tx, cardID string) ([]string, error) {
	skillRows, err := tx.Query(ctx, `
		SELECT skill_id::text
		FROM review_card_skills
		WHERE review_card_id=$1::uuid
		ORDER BY skill_id
	`, cardID)
	if err != nil {
		return nil, err
	}
	defer skillRows.Close()
	var skillIDs []string
	for skillRows.Next() {
		var skillID string
		if err = skillRows.Scan(&skillID); err != nil {
			return nil, err
		}
		skillIDs = append(skillIDs, skillID)
	}
	if err = skillRows.Err(); err != nil {
		return nil, err
	}
	return skillIDs, nil
}

// applyReviewSkillProgressTx refreshes progress for the card's skills. Review
// answers never replace last_attempt_id and never enqueue mastery outbox events.
func applyReviewSkillProgressTx(ctx context.Context, tx pgx.Tx, studentID string, skillIDs []string) error {
	if len(skillIDs) == 0 {
		return nil
	}
	aggregates, err := aggregateSkillMasteryTx(ctx, tx, studentID, skillIDs)
	if err != nil {
		return err
	}
	for _, item := range aggregates {
		if _, err = tx.Exec(ctx, `
				INSERT INTO skill_progress(
					student_id,path_id,subject_id,skill_id,mastery,status,attempts,evidence_count,
					last_attempt_id,last_evidence_at,recommended_action
				) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8,NULL,$9,$10)
				ON CONFLICT(student_id,path_id,subject_id,skill_id) DO UPDATE SET
					mastery=EXCLUDED.mastery,
					status=EXCLUDED.status,
					attempts=EXCLUDED.attempts,
					evidence_count=EXCLUDED.evidence_count,
					last_attempt_id=skill_progress.last_attempt_id,
					last_evidence_at=EXCLUDED.last_evidence_at,
					recommended_action=EXCLUDED.recommended_action,
					updated_at=now()
			`, studentID, item.pathID, item.subjectID, item.skillID, item.mastery,
			learning.SkillStatusFor(item.mastery, item.evidenceCount, item.distinctQuestions, item.last, time.Now().UTC()), item.attempts, item.evidenceCount,
			item.last, learning.RecommendedAction(item.mastery, item.attempts)); err != nil {
			return err
		}
	}
	return nil
}

func (r *Repository) loadReviewCardSkills(ctx context.Context, cards []learning.ReviewCard) error {
	if len(cards) == 0 {
		return nil
	}
	ids := make([]string, 0, len(cards))
	for _, card := range cards {
		ids = append(ids, card.ID)
	}
	predicate, args := uuidInPredicate("review_card_id", ids, 1)
	rows, err := r.db.Query(ctx, `
		SELECT review_card_id::text,skill_id::text
		FROM review_card_skills
		WHERE `+predicate+`
		ORDER BY review_card_id,skill_id
	`, args...)
	if err != nil {
		return err
	}
	defer rows.Close()

	index := make(map[string]int, len(cards))
	for i := range cards {
		index[cards[i].ID] = i
	}
	for rows.Next() {
		var cardID, skillID string
		if err = rows.Scan(&cardID, &skillID); err != nil {
			return err
		}
		if i, ok := index[cardID]; ok {
			cards[i].SkillIDs = append(cards[i].SkillIDs, skillID)
		}
	}
	return rows.Err()
}

func isReviewUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
