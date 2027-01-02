package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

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

	// Serialize same-key requests, then lock the assessment before looking up
	// attempts. Direct Start takes a shared assessment lock before inserting.
	if req.SubmissionKey != "" {
		if err := step.lockSubmissionKey(); err != nil {
			return assessment.ResultDetail{}, err
		}
	}
	meta, err := step.resolvePublishedAssessment()
	if err != nil {
		return assessment.ResultDetail{}, err
	}

	var matchedID string
	if req.SubmissionKey != "" {
		var owner, status string
		var sameAssessment, direct bool
		err := tx.QueryRow(ctx, singleShotAttemptByKey, req.SubmissionKey, assessmentID, uuidParamOrNil(assessmentID)).Scan(&matchedID, &owner, &status, &sameAssessment, &direct)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return assessment.ResultDetail{}, err
		}
		if matchedID != "" {
			if owner != studentID || !sameAssessment || !direct {
				return assessment.ResultDetail{}, assessment.ErrConflict
			}
			if status == "submitted" {
				_ = tx.Rollback(ctx)
				return r.GetResultDetail(ctx, studentID, matchedID)
			}
		}
	}

	attemptID, expired, err := step.locateOrCreateAttempt(meta, matchedID)
	if err != nil {
		return assessment.ResultDetail{}, err
	}
	if expired {
		if err := tx.Commit(ctx); err != nil {
			return assessment.ResultDetail{}, err
		}
		return assessment.ResultDetail{}, assessment.ErrAttemptExpired
	}

	// 4. Persist only supplied answers, preserving the earlier saves.
	if err := step.persistAnswers(attemptID, meta); err != nil {
		return assessment.ResultDetail{}, err
	}

	// 5. Grade all saved answers against the attempt's question revisions.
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
