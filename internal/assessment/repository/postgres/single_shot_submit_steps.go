package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

// singleShotSubmitStep owns the transaction-bound values for one single-shot
// submission. The caller (SingleShotSubmit) owns Begin/Rollback/Commit.
type singleShotSubmitStep struct {
	r            *Repository
	ctx          context.Context
	tx           pgx.Tx
	studentID    string
	assessmentID string
	req          assessment.SingleShotSubmissionRequest
}

type singleShotAssessmentMeta struct {
	assessmentID     string
	version          int
	title            string
	maxAttempts      int
	passingScore     float64
	timeLimitSeconds *int
}

type singleShotQuestionMeta struct {
	id      string
	version int
	correct *int
}

type singleShotScore struct {
	total      int
	correct    int
	wrong      int
	unanswered int
	score      float64
}

func (s *singleShotSubmitStep) lockSubmissionKey() error {
	_, err := s.tx.Exec(s.ctx, `SELECT pg_advisory_xact_lock(hashtext('single_shot:' || $1))`, s.req.SubmissionKey)
	return err
}

func (s *singleShotSubmitStep) findExistingSubmission() (attemptID, owner, status string, sameAssessment bool, err error) {
	err = s.tx.QueryRow(s.ctx, `
		SELECT t.id::text,t.student_id::text,t.status,(a.id::text=$2 OR a.assessment_code=$2)
		FROM assessment_attempts t JOIN assessments a ON a.id=t.assessment_id
		WHERE (t.submission_key = $1 OR t.start_key = $1)
		LIMIT 1
	`, s.req.SubmissionKey, s.assessmentID).Scan(&attemptID, &owner, &status, &sameAssessment)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", "", false, nil
	}
	return attemptID, owner, status, sameAssessment, err
}

func (s *singleShotSubmitStep) resolvePublishedAssessment() (singleShotAssessmentMeta, error) {
	var meta singleShotAssessmentMeta
	err := s.tx.QueryRow(s.ctx, `
		SELECT
			a.id::text,
			a.published_version,
			v.title,
			v.max_attempts,
			v.passing_score,
			v.time_limit_seconds
		FROM assessments a
		JOIN assessment_versions v ON v.assessment_id = a.id AND v.version = a.published_version
		WHERE (a.id::text = $1 OR a.assessment_code = $1)
		  AND a.workflow_status = 'approved'
		  AND a.is_published = true
		  AND a.is_visible = true
		FOR UPDATE OF a
	`, s.assessmentID).Scan(
		&meta.assessmentID,
		&meta.version,
		&meta.title,
		&meta.maxAttempts,
		&meta.passingScore,
		&meta.timeLimitSeconds,
	)
	if err != nil {
		return singleShotAssessmentMeta{}, mapError(err)
	}
	return meta, nil
}

// locateOrCreateAttempt returns expired=true after expiring an old attempt;
// the caller must commit that transition and return ErrAttemptExpired.
func (s *singleShotSubmitStep) locateOrCreateAttempt(meta singleShotAssessmentMeta) (attemptID string, expired bool, err error) {
	var expiresAt *time.Time
	err = s.tx.QueryRow(s.ctx, `
		SELECT id::text, expires_at
		FROM assessment_attempts
		WHERE assessment_id = $1::uuid
		  AND assessment_version = $2
		  AND student_id = $3::uuid
		  AND status = 'in_progress'
		  AND assignment_id IS NULL
		  AND session_id IS NULL
		  AND placement_id IS NULL
		ORDER BY created_at DESC
		LIMIT 1
		FOR UPDATE
	`, meta.assessmentID, meta.version, s.studentID).Scan(&attemptID, &expiresAt)
	if err == nil {
		if expiresAt != nil && time.Now().After(*expiresAt) {
			_, _ = s.tx.Exec(s.ctx, `UPDATE assessment_attempts SET status = 'expired', updated_at = now() WHERE id = $1::uuid`, attemptID)
			return attemptID, true, nil
		}
		return attemptID, false, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", false, err
	}
	var used int
	err = s.tx.QueryRow(s.ctx, `
		SELECT count(*)
		FROM assessment_attempts
		WHERE assessment_id = $1::uuid
		  AND assessment_version = $2
		  AND student_id = $3::uuid
		  AND assignment_id IS NULL
		  AND session_id IS NULL
		  AND placement_id IS NULL
	`, meta.assessmentID, meta.version, s.studentID).Scan(&used)
	if err != nil {
		return "", false, err
	}
	if used >= meta.maxAttempts {
		return "", false, assessment.ErrConflict
	}
	startKey := s.req.SubmissionKey
	if startKey == "" {
		startKey = "direct-" + meta.assessmentID + "-" + time.Now().UTC().Format(time.RFC3339Nano)
	}
	err = s.tx.QueryRow(s.ctx, `
		INSERT INTO assessment_attempts (
			assessment_id,
			assessment_version,
			student_id,
			attempt_number,
			start_key,
			expires_at
		)
		VALUES (
			$1::uuid,
			$2,
			$3::uuid,
			$4,
			$5,
			CASE WHEN $6::int IS NULL THEN NULL ELSE now() + make_interval(secs => $6) END
		)
		RETURNING id::text
	`, meta.assessmentID, meta.version, s.studentID, used+1, startKey, meta.timeLimitSeconds).Scan(&attemptID)
	if err != nil {
		return "", false, mapError(err)
	}
	return attemptID, false, nil
}

func (s *singleShotSubmitStep) loadQuestions(meta singleShotAssessmentMeta) ([]singleShotQuestionMeta, error) {
	qRows, err := s.tx.Query(s.ctx, `
		SELECT aq.question_id::text, aq.question_version, qv.correct_option_index
		FROM assessment_version_questions aq
		JOIN question_versions qv ON qv.question_id = aq.question_id AND qv.version = aq.question_version
		WHERE aq.assessment_id = $1::uuid AND aq.assessment_version = $2
	`, meta.assessmentID, meta.version)
	if err != nil {
		return nil, err
	}
	defer qRows.Close()
	var questions []singleShotQuestionMeta
	for qRows.Next() {
		var q singleShotQuestionMeta
		if err := qRows.Scan(&q.id, &q.version, &q.correct); err != nil {
			return nil, err
		}
		questions = append(questions, q)
	}
	qRows.Close()
	return questions, nil
}

func (s *singleShotSubmitStep) persistAnswers(attemptID string, meta singleShotAssessmentMeta, questions []singleShotQuestionMeta) error {
	for _, q := range questions {
		selected, ok := s.req.Answers[q.id]
		if ok && selected >= 0 {
			isCorrect := q.correct != nil && selected == *q.correct
			_, err := s.tx.Exec(s.ctx, `
				INSERT INTO assessment_answers (
					attempt_id,
					assessment_id,
					assessment_version,
					question_id,
					question_version,
					selected_option_index,
					is_correct,
					scored_at,
					last_saved_at
				)
				VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6, $7, now(), now())
				ON CONFLICT (attempt_id, question_id) DO UPDATE SET
					selected_option_index = EXCLUDED.selected_option_index,
					is_correct = EXCLUDED.is_correct,
					scored_at = now(),
					last_saved_at = now()
			`, attemptID, meta.assessmentID, meta.version, q.id, q.version, selected, isCorrect)
			if err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *singleShotSubmitStep) scoreAttempt(attemptID string, meta singleShotAssessmentMeta) (singleShotScore, error) {
	var sc singleShotScore
	err := s.tx.QueryRow(s.ctx, `
		WITH q AS (
			SELECT aq.question_id, aq.points, qv.correct_option_index
			FROM assessment_version_questions aq
			JOIN question_versions qv ON qv.question_id = aq.question_id AND qv.version = aq.question_version
			WHERE aq.assessment_id = $1::uuid AND aq.assessment_version = $2
		),
		s AS (
			SELECT q.*, aa.selected_option_index
			FROM q
			LEFT JOIN assessment_answers aa ON aa.attempt_id = $3::uuid AND aa.question_id = q.question_id
		)
		SELECT
			count(*)::int,
			count(*) FILTER (WHERE selected_option_index IS NOT NULL AND selected_option_index = correct_option_index)::int,
			count(*) FILTER (WHERE selected_option_index IS NOT NULL AND selected_option_index <> correct_option_index)::int,
			count(*) FILTER (WHERE selected_option_index IS NULL)::int,
			CASE WHEN sum(points) > 0 THEN 100.0 * COALESCE(sum(points) FILTER (WHERE selected_option_index = correct_option_index), 0) / sum(points) ELSE 0 END
		FROM s
	`, meta.assessmentID, meta.version, attemptID).Scan(&sc.total, &sc.correct, &sc.wrong, &sc.unanswered, &sc.score)
	if err != nil {
		return singleShotScore{}, err
	}
	return sc, nil
}

func (s *singleShotSubmitStep) persistResult(attemptID string, meta singleShotAssessmentMeta, sc singleShotScore) error {
	timeSpent := s.req.TimeSpentSeconds
	if timeSpent <= 0 {
		timeSpent = 0
	}
	passed := sc.score >= meta.passingScore
	_, err := s.tx.Exec(s.ctx, `
		INSERT INTO assessment_results (
			attempt_id,
			assessment_id,
			assessment_version,
			student_id,
			score,
			total_questions,
			correct_answers,
			wrong_answers,
			unanswered,
			passed,
			time_spent_seconds
		)
		VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6, $7, $8, $9, $10, $11)
		ON CONFLICT (attempt_id) DO UPDATE SET
			score = EXCLUDED.score,
			total_questions = EXCLUDED.total_questions,
			correct_answers = EXCLUDED.correct_answers,
			wrong_answers = EXCLUDED.wrong_answers,
			unanswered = EXCLUDED.unanswered,
			passed = EXCLUDED.passed,
			time_spent_seconds = EXCLUDED.time_spent_seconds,
			finalized_at = now()
	`, attemptID, meta.assessmentID, meta.version, s.studentID, sc.score, sc.total, sc.correct, sc.wrong, sc.unanswered, passed, timeSpent)
	if err != nil {
		return mapError(err)
	}
	return nil
}

func (s *singleShotSubmitStep) finalizeAttempt(attemptID string) error {
	submissionKey := s.req.SubmissionKey
	if submissionKey == "" {
		submissionKey = "sub-" + attemptID
	}
	_, err := s.tx.Exec(s.ctx, `
		UPDATE assessment_attempts
		SET status = 'submitted',
		    submission_key = $2,
		    submitted_at = now(),
		    updated_at = now()
		WHERE id = $1::uuid
	`, attemptID, submissionKey)
	if err != nil {
		return mapError(err)
	}
	return nil
}

func (s *singleShotSubmitStep) writeAudit(attemptID string, meta singleShotAssessmentMeta, sc singleShotScore) error {
	return s.r.auditTx(s.ctx, s.tx, operations.AuditEvent{
		ActorUserID:  s.studentID,
		Action:       "assessment.attempt.single_shot_submit",
		ResourceType: "assessment_attempt",
		ResourceID:   attemptID,
		Metadata: map[string]any{
			"assessmentId": meta.assessmentID,
			"score":        sc.score,
			"source":       s.req.Source,
		},
	})
}
