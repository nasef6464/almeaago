package postgres

import (
	"context"
	"strings"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// CreateSelfQuizSnapshot is an internal persistence boundary, not an
// authorization API. Its caller must authenticate the student and authorize
// every selected question and scope before calling it. No HTTP route exposes
// this method until that candidate policy is wired and tested.
func (r *Repository) CreateSelfQuizSnapshot(ctx context.Context, studentID string, input assessment.SelfQuizInput, selected []assessment.EligibleSelfQuizQuestion) (string, error) {
	in, err := assessment.NormalizeSelfQuizInput(input)
	if err != nil {
		return "", err
	}
	if strings.TrimSpace(studentID) == "" {
		return "", assessment.ErrInvalidSelfQuizInput
	}
	fingerprint, err := selfQuizRequestFingerprint(in)
	if err != nil {
		return "", err
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	step := &selfQuizSnapshotStep{
		r:           r,
		ctx:         ctx,
		tx:          tx,
		studentID:   studentID,
		in:          in,
		fingerprint: fingerprint,
		selected:    selected,
	}

	// Keep this order: advisory start-key lock, section, skill scope, collection
	// and question locks, then validate-before-write steps.
	if err := step.lockStartKey(); err != nil {
		return "", err
	}
	existing, found, err := step.findExistingSnapshot()
	if err != nil {
		return "", err
	}
	if found {
		if existing.owner != studentID || existing.kind != "self" || existing.priorFingerprint != fingerprint {
			return "", assessment.ErrConflict
		}
		if err = tx.Commit(ctx); err != nil {
			return "", err
		}
		return existing.id, nil
	}
	if err := step.validateSelection(); err != nil {
		return "", err
	}
	if err := step.checkSectionScope(); err != nil {
		return "", err
	}
	if err := step.loadSkillScopes(); err != nil {
		return "", err
	}
	bank, err := step.resolveCollectionBank()
	if err != nil {
		return "", err
	}
	if err := step.verifySelectedQuestions(bank); err != nil {
		return "", err
	}
	attemptID, err := step.insertAttempt()
	if err != nil {
		return "", err
	}
	if err := step.insertSettings(attemptID); err != nil {
		return "", err
	}
	if err := step.insertSnapshotRows(attemptID); err != nil {
		return "", err
	}
	if err := step.writeAudit(attemptID); err != nil {
		return "", err
	}
	if err = tx.Commit(ctx); err != nil {
		return "", err
	}
	return attemptID, nil
}
