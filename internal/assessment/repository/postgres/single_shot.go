package postgres

import (
	"context"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

func (r *Repository) SingleShotSubmit(
	ctx context.Context,
	studentID, assessmentID string,
	req assessment.SingleShotSubmissionRequest,
) (assessment.ResultDetail, error) {
	// 1. Idempotency Check
	if req.SubmissionKey != "" {
		result, found, err := r.FindSingleShotResult(ctx, studentID, assessmentID, req.SubmissionKey)
		if err != nil {
			return assessment.ResultDetail{}, err
		}
		if found {
			return result, nil
		}
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.ResultDetail{}, err
	}
	defer tx.Rollback(ctx)

	step := &singleShotSubmitStep{
		r:            r,
		ctx:          ctx,
		tx:           tx,
		studentID:    studentID,
		assessmentID: assessmentID,
		req:          req,
	}

	// Concurrency Serialization: If submissionKey is provided, serialize concurrent requests
	// for the same student + submission key using transaction-level advisory locking.
	if req.SubmissionKey != "" {
		if err := step.lockSubmissionKey(); err != nil {
			return assessment.ResultDetail{}, err
		}
		// Re-check after acquiring advisory lock (in case a concurrent submission just committed)
		existingAttemptID, owner, status, sameAssessment, err := step.findExistingSubmission()
		if err != nil {
			return assessment.ResultDetail{}, err
		}
		if existingAttemptID != "" {
			if owner != studentID || !sameAssessment {
				return assessment.ResultDetail{}, assessment.ErrConflict
			}
			if status == "submitted" {
				_ = tx.Rollback(ctx)
				return r.GetResultDetail(ctx, studentID, existingAttemptID)
			}
		}
	}

	// 2. Resolve Assessment & Published Version
	meta, err := step.resolvePublishedAssessment()
	if err != nil {
		return assessment.ResultDetail{}, err
	}

	// 3. Locate or Create Attempt
	attemptID, expired, err := step.locateOrCreateAttempt(meta)
	if err != nil {
		return assessment.ResultDetail{}, err
	}
	if expired {
		_ = tx.Commit(ctx)
		return assessment.ResultDetail{}, assessment.ErrAttemptExpired
	}

	// 4. Query All Assessment Version Questions
	questions, err := step.loadQuestions(meta)
	if err != nil {
		return assessment.ResultDetail{}, err
	}

	// 5. Bulk Persist Answers
	if err := step.persistAnswers(attemptID, meta, questions); err != nil {
		return assessment.ResultDetail{}, err
	}

	// 6. Score & Grade
	score, err := step.scoreAttempt(attemptID, meta)
	if err != nil {
		return assessment.ResultDetail{}, err
	}
	if err := step.persistResult(attemptID, meta, score); err != nil {
		return assessment.ResultDetail{}, err
	}
	if err := step.finalizeAttempt(attemptID); err != nil {
		return assessment.ResultDetail{}, err
	}
	if err := step.writeAudit(attemptID, meta, score); err != nil {
		return assessment.ResultDetail{}, err
	}

	if err = tx.Commit(ctx); err != nil {
		return assessment.ResultDetail{}, err
	}

	return r.GetResultDetail(ctx, studentID, attemptID)
}
