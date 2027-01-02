package postgres

import (
	"context"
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

func (s *singleShotSubmitStep) resolvePublishedAssessment() (singleShotAssessmentMeta, error) {
	var meta singleShotAssessmentMeta
	var feedbackMode assessment.PracticeFeedbackMode
	err := s.tx.QueryRow(s.ctx, `
		SELECT
			a.id::text,
			a.published_version,
			v.title,
			v.max_attempts,
			v.passing_score,
			v.time_limit_seconds,v.practice_feedback_mode
		FROM assessments a
		JOIN assessment_versions v ON v.assessment_id = a.id AND v.version = a.published_version
		WHERE (a.id = $2::uuid OR a.assessment_code = $1)
		  AND a.workflow_status = 'approved'
		  AND a.is_published = true
		  AND a.is_visible = true
		  AND NOT (v.assessment_kind='mock' AND COALESCE(v.mock_category,'')='specialized' AND v.subject_id IS NOT NULL)
		FOR UPDATE OF a
	`, s.assessmentID, uuidParamOrNil(s.assessmentID)).Scan(
		&meta.assessmentID,
		&meta.version,
		&meta.title,
		&meta.maxAttempts,
		&meta.passingScore,
		&meta.timeLimitSeconds, &feedbackMode,
	)
	if err != nil {
		return singleShotAssessmentMeta{}, mapError(err)
	}
	if feedbackMode == assessment.PracticeFeedbackAfterAnswer {
		return singleShotAssessmentMeta{}, assessment.ErrConflict
	}
	return meta, nil
}

type singleShotAttemptCandidate struct {
	ID      string
	Expired bool
}

// locateOrCreateAttempt returns expired=true after closing a timed-out
// match (or all stale rows if no implicit candidate is live). The caller
// must commit the expiry transitions and return ErrAttemptExpired.
func (s *singleShotSubmitStep) locateOrCreateAttempt(meta singleShotAssessmentMeta, matchedID string) (attemptID string, expired bool, err error) {
	// An explicit key can never fall back to another attempt. Without a key
	// match, anything beyond one possible attempt requires explicit selection.
	rows, err := s.tx.Query(s.ctx, `
		SELECT id::text, COALESCE(expires_at <= statement_timestamp(), false)
		FROM assessment_attempts
		WHERE assessment_id = $1::uuid
		  AND assessment_version = $2
		  AND student_id = $3::uuid
		  AND status = 'in_progress'
		  AND assignment_id IS NULL
		  AND session_id IS NULL
		  AND placement_id IS NULL
		  AND ((NULLIF($4, '') IS NOT NULL AND id = NULLIF($4, '')::uuid)
		       OR (NULLIF($4, '') IS NULL AND (expires_at IS NULL OR expires_at > statement_timestamp())))
		ORDER BY id
		LIMIT 2
		FOR UPDATE
	`, meta.assessmentID, meta.version, s.studentID, matchedID)
	if err != nil {
		return "", false, err
	}
	attempts, err := pgx.CollectRows(rows, pgx.RowToStructByPos[singleShotAttemptCandidate])
	if err != nil {
		return "", false, err
	}
	switch len(attempts) {
	case 2:
		return "", false, assessment.ErrAttemptSelectionRequired
	case 1:
		attempt := attempts[0]
		if attempt.Expired {
			_, err := s.tx.Exec(s.ctx, `UPDATE assessment_attempts SET status = 'expired', updated_at = now() WHERE id = $1::uuid`, attempt.ID)
			return attempt.ID, err == nil, err
		}
		return attempt.ID, false, nil
	}
	if matchedID != "" {
		return "", false, assessment.ErrConflict
	}
	// Rows can remain in_progress after their deadline without another write.
	// If every open row has timed out, report expiry for this submission rather
	// than silently grading these answers in a fresh attempt. A later request
	// without a matched key can start anew if the regular attempt limit allows.
	tag, err := s.tx.Exec(s.ctx, `
		UPDATE assessment_attempts SET status = 'expired', updated_at = now()
		WHERE assessment_id = $1::uuid
		  AND assessment_version = $2
		  AND student_id = $3::uuid
		  AND status = 'in_progress'
		  AND assignment_id IS NULL
		  AND session_id IS NULL
		  AND placement_id IS NULL
		  AND expires_at <= statement_timestamp()
	`, meta.assessmentID, meta.version, s.studentID)
	if err != nil {
		return "", false, err
	}
	if tag.RowsAffected() > 0 {
		return "", true, nil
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
	if err = snapshotPreparedAttemptQuestions(s.ctx, s.tx, attemptID, meta.assessmentID, meta.version); err != nil {
		return "", false, err
	}
	return attemptID, false, nil
}

func (s *singleShotSubmitStep) persistAnswers(attemptID string, meta singleShotAssessmentMeta) error {
	if len(s.req.Answers) == 0 {
		return nil
	}
	questionIDs := make([]string, 0, len(s.req.Answers))
	options := make([]int64, 0, len(s.req.Answers))
	for id, option := range s.req.Answers {
		// Non-UUID keys never matched a question before (the text join just
		// missed); skip them so the uuid[] cast below cannot fail the submit.
		if option >= 0 && uuidParamOrNil(id) != nil {
			questionIDs = append(questionIDs, id)
			options = append(options, int64(option))
		}
	}
	_, err := s.tx.Exec(s.ctx, `
		INSERT INTO assessment_answers (attempt_id,assessment_id,assessment_version,question_id,question_version,selected_option_index)
		SELECT $1::uuid,aq.assessment_id,aq.assessment_version,aq.question_id,aq.question_version,input.option_index
		FROM assessment_attempt_questions($1::uuid,$2::uuid,$3) aq
		JOIN unnest($4::text[]::uuid[],$5::bigint[]) AS input(question_id,option_index) ON aq.question_id=input.question_id
		ON CONFLICT (attempt_id, question_id) DO UPDATE SET
			selected_option_index = EXCLUDED.selected_option_index,
			text_answer = EXCLUDED.text_answer,
			last_saved_at = GREATEST(assessment_answers.last_saved_at, clock_timestamp())
	`, attemptID, meta.assessmentID, meta.version, questionIDs, options)
	return mapError(err)
}

func (s *singleShotSubmitStep) scoreAttempt(attemptID string, meta singleShotAssessmentMeta) (singleShotScore, error) {
	var sc singleShotScore
	err := s.tx.QueryRow(s.ctx, `
		WITH q AS (
			SELECT aq.question_id, aq.question_version, aq.points, qv.correct_option_index
			FROM assessment_attempt_questions($3::uuid,$1::uuid,$2) aq
			JOIN question_versions qv ON (qv.question_id,qv.version)=(aq.question_id,aq.question_version)
		), graded AS (
			UPDATE assessment_answers aa
			SET is_correct=COALESCE(aa.selected_option_index=q.correct_option_index,false), scored_at=now()
			FROM q
			WHERE aa.attempt_id=$3::uuid AND (aa.question_id,aa.question_version)=(q.question_id,q.question_version)
		), s AS (
			SELECT q.*, aa.selected_option_index
			FROM q
			LEFT JOIN assessment_answers aa ON aa.attempt_id=$3::uuid AND (aa.question_id,aa.question_version)=(q.question_id,q.question_version)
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
