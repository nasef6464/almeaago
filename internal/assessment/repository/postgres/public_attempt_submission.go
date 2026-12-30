package postgres

import (
	"context"
	"encoding/json"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

func (r *Repository) SubmitPublic(ctx context.Context, code string, in assessment.PublicSubmitInput) (assessment.PublicSubmission, error) {
	hash := publicHash(in.ParticipantKey)
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.PublicSubmission{}, err
	}
	defer tx.Rollback(ctx)

	var assessmentID, sessionID, existingKey string
	var version int
	var status assessment.AttemptStatus
	var expiresAt *time.Time
	err = tx.QueryRow(ctx, `
		SELECT pa.assessment_id::text,pa.assessment_version,pa.session_id::text,pa.status,pa.expires_at,COALESCE(pa.submission_key,'')
		  FROM assessment_public_attempts pa
		  JOIN assessment_sessions s ON s.id=pa.session_id
		 WHERE pa.id=$1::uuid
		   AND pa.participant_key_hash=$2
		   AND lower(s.session_code)=lower($3)
		 FOR UPDATE OF pa
	`, in.PublicAttemptID, hash, code).Scan(&assessmentID, &version, &sessionID, &status, &expiresAt, &existingKey)
	if err != nil {
		return assessment.PublicSubmission{}, mapError(err)
	}
	if status == assessment.AttemptSubmitted {
		if existingKey != in.SubmissionKey {
			return assessment.PublicSubmission{}, assessment.ErrAttemptSubmitted
		}
		if err = tx.Commit(ctx); err != nil {
			return assessment.PublicSubmission{}, err
		}
		return r.getPublicSubmission(ctx, in.PublicAttemptID)
	}
	if status != assessment.AttemptInProgress {
		return assessment.PublicSubmission{}, assessment.ErrAttemptExpired
	}
	if expiresAt != nil && time.Now().After(*expiresAt) {
		if _, err = tx.Exec(ctx, `UPDATE assessment_public_attempts SET status='expired',updated_at=now() WHERE id=$1::uuid`, in.PublicAttemptID); err != nil {
			return assessment.PublicSubmission{}, err
		}
		if err = tx.Commit(ctx); err != nil {
			return assessment.PublicSubmission{}, err
		}
		return assessment.PublicSubmission{}, assessment.ErrAttemptExpired
	}

	var maxSubmissions *int
	var showResults bool
	var requireAll bool
	err = tx.QueryRow(ctx, `
		SELECT s.max_submissions,v.show_results_report,v.require_answer_before_next
		  FROM assessment_sessions s
		  JOIN assessment_versions v ON v.assessment_id=s.assessment_id AND v.version=s.assessment_version
		 WHERE s.id=$1::uuid
		   AND s.status='active'
		   AND (s.opens_at IS NULL OR s.opens_at<=now())
		   AND (s.closes_at IS NULL OR s.closes_at>now())
		 FOR UPDATE OF s
	`, sessionID).Scan(&maxSubmissions, &showResults, &requireAll)
	if err != nil {
		return assessment.PublicSubmission{}, mapError(err)
	}
	if maxSubmissions != nil {
		var used int
		if err = tx.QueryRow(ctx, `SELECT count(*)::int FROM assessment_public_results r JOIN assessment_public_attempts a ON a.id=r.public_attempt_id WHERE a.session_id=$1::uuid`, sessionID).Scan(&used); err != nil {
			return assessment.PublicSubmission{}, err
		}
		if used >= *maxSubmissions {
			return assessment.PublicSubmission{}, assessment.ErrConflict
		}
	}

	raw, err := json.Marshal(in.Answers)
	if err != nil {
		return assessment.PublicSubmission{}, err
	}
	tag, err := tx.Exec(ctx, `
		WITH incoming AS (
			SELECT "questionId" AS question_id,"selectedOptionIndex" AS selected_option_index
			  FROM jsonb_to_recordset($4::jsonb)
			       AS x("questionId" text,"selectedOptionIndex" integer)
		)
		INSERT INTO assessment_public_answers(
			public_attempt_id,assessment_id,assessment_version,question_id,question_version,
			selected_option_index,is_correct
		)
		SELECT $1::uuid,$2::uuid,$3,aq.question_id,aq.question_version,i.selected_option_index,
		       (i.selected_option_index IS NOT NULL AND i.selected_option_index=qv.correct_option_index)
		  FROM incoming i
		  JOIN assessment_version_questions aq
		    ON aq.assessment_id=$2::uuid
		   AND aq.assessment_version=$3
		   AND aq.question_id=i.question_id::uuid
		  JOIN question_versions qv
		    ON qv.question_id=aq.question_id AND qv.version=aq.question_version
		  LEFT JOIN question_options qo
		    ON qo.question_id=aq.question_id
		   AND qo.version=aq.question_version
		   AND qo.option_index=i.selected_option_index
		 WHERE i.selected_option_index IS NULL OR qo.option_index IS NOT NULL
	`, in.PublicAttemptID, assessmentID, version, string(raw))
	if err != nil {
		return assessment.PublicSubmission{}, mapError(err)
	}
	if tag.RowsAffected() != int64(len(in.Answers)) {
		return assessment.PublicSubmission{}, assessment.ErrConflict
	}

	var total, answered int
	if err = tx.QueryRow(ctx, `
		SELECT count(*)::int,
		       count(*) FILTER (WHERE a.selected_option_index IS NOT NULL)::int
		  FROM assessment_version_questions q
		  LEFT JOIN assessment_public_answers a
		    ON a.public_attempt_id=$3::uuid AND a.question_id=q.question_id
		 WHERE q.assessment_id=$1::uuid AND q.assessment_version=$2
	`, assessmentID, version, in.PublicAttemptID).Scan(&total, &answered); err != nil {
		return assessment.PublicSubmission{}, err
	}
	if requireAll && answered != total {
		return assessment.PublicSubmission{}, assessment.ErrConflict
	}

	var result assessment.Result
	var passScore float64
	err = tx.QueryRow(ctx, `
		WITH q AS (
			SELECT aq.question_id,aq.points,qv.correct_option_index
			  FROM assessment_version_questions aq
			  JOIN question_versions qv ON qv.question_id=aq.question_id AND qv.version=aq.question_version
			 WHERE aq.assessment_id=$1::uuid AND aq.assessment_version=$2
		), s AS (
			SELECT q.*,a.selected_option_index
			  FROM q
			  LEFT JOIN assessment_public_answers a
			    ON a.public_attempt_id=$3::uuid AND a.question_id=q.question_id
		)
		SELECT count(*)::int,
		       count(*) FILTER (WHERE selected_option_index=correct_option_index)::int,
		       count(*) FILTER (WHERE selected_option_index IS NOT NULL AND selected_option_index<>correct_option_index)::int,
		       count(*) FILTER (WHERE selected_option_index IS NULL)::int,
		       CASE WHEN sum(points)>0
		            THEN 100.0*COALESCE(sum(points) FILTER (WHERE selected_option_index=correct_option_index),0)/sum(points)
		            ELSE 0 END,
		       (SELECT passing_score FROM assessment_versions WHERE assessment_id=$1::uuid AND version=$2)
		  FROM s
	`, assessmentID, version, in.PublicAttemptID).Scan(
		&result.TotalQuestions, &result.CorrectAnswers, &result.WrongAnswers, &result.Unanswered,
		&result.Score, &passScore,
	)
	if err != nil {
		return assessment.PublicSubmission{}, err
	}
	result.AttemptID = in.PublicAttemptID
	result.Passed = result.Score >= passScore
	result.TimeSpentSeconds = in.TimeSpentSeconds

	err = tx.QueryRow(ctx, `
		INSERT INTO assessment_public_results(
			public_attempt_id,assessment_id,assessment_version,score,total_questions,correct_answers,
			wrong_answers,unanswered,passed,time_spent_seconds
		) VALUES($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9,$10)
		RETURNING finalized_at
	`, in.PublicAttemptID, assessmentID, version, result.Score, result.TotalQuestions, result.CorrectAnswers,
		result.WrongAnswers, result.Unanswered, result.Passed, result.TimeSpentSeconds).Scan(&result.FinalizedAt)
	if err != nil {
		return assessment.PublicSubmission{}, mapError(err)
	}

	_, err = tx.Exec(ctx, `
		UPDATE assessment_public_attempts
		   SET status='submitted',submission_key=$2,participant_name=$3,school_name=$4,classroom_name=$5,
		       contact=$6,submitted_at=now(),updated_at=now()
		 WHERE id=$1::uuid
	`, in.PublicAttemptID, in.SubmissionKey, in.ParticipantName, in.SchoolName, in.ClassroomName, in.Contact)
	if err != nil {
		return assessment.PublicSubmission{}, mapError(err)
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.PublicSubmission{}, err
	}
	if !showResults {
		return assessment.PublicSubmission{ResultVisible: false}, nil
	}
	return assessment.PublicSubmission{ResultVisible: true, Result: &result}, nil
}

func (r *Repository) getPublicSubmission(ctx context.Context, id string) (assessment.PublicSubmission, error) {
	var out assessment.Result
	var show bool
	err := r.db.QueryRow(ctx, `
		SELECT r.public_attempt_id::text,r.score,r.total_questions,r.correct_answers,r.wrong_answers,
		       r.unanswered,r.passed,r.time_spent_seconds,r.finalized_at,v.show_results_report
		  FROM assessment_public_results r
		  JOIN assessment_versions v ON v.assessment_id=r.assessment_id AND v.version=r.assessment_version
		 WHERE r.public_attempt_id=$1::uuid
	`, id).Scan(
		&out.AttemptID, &out.Score, &out.TotalQuestions, &out.CorrectAnswers, &out.WrongAnswers,
		&out.Unanswered, &out.Passed, &out.TimeSpentSeconds, &out.FinalizedAt, &show,
	)
	if err != nil {
		return assessment.PublicSubmission{}, mapError(err)
	}
	if !show {
		return assessment.PublicSubmission{ResultVisible: false}, nil
	}
	return assessment.PublicSubmission{ResultVisible: true, Result: &out}, nil
}
