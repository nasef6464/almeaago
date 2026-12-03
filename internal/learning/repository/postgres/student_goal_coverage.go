package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

// ReadStudentGoalCoverage reads a published target and the student's own evidence
// in one database snapshot, without fetching their legacy path readiness.
func (r *Repository) ReadStudentGoalCoverage(ctx context.Context, studentID, pathID, goalID, version string, at time.Time) (learning.GoalReadiness, error) {
	tx, err := r.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return learning.GoalReadiness{}, err
	}
	defer tx.Rollback(ctx)

	goal, policy, err := readPublishedCoverageGoal(ctx, tx, goalID, version, at)
	if errors.Is(err, ErrCoverageGoalUnavailable) || (err == nil && goal.PathID != pathID) {
		return learning.GoalReadiness{}, learning.ErrNotFound
	}
	if err != nil {
		return learning.GoalReadiness{}, err
	}
	visible, err := studentGoalTaxonomyVisible(ctx, tx, goal)
	if err != nil {
		return learning.GoalReadiness{}, err
	}
	if !visible {
		return learning.GoalReadiness{}, learning.ErrNotFound
	}

	input := learning.GoalReadinessInput{StudentID: studentID, Goal: goal, Policy: policy, EvaluatedAt: at}
	input.Evidence, err = readGoalSkillEvidence(ctx, tx, input, true)
	if err != nil {
		return learning.GoalReadiness{}, err
	}
	// The revision tracks the eligible evidence summary and frozen policy.
	// Polling a still-current snapshot leaves the revision unchanged.
	revisionInput := input
	revisionInput.EvaluatedAt = time.Time{}
	canonical, err := json.Marshal(revisionInput)
	if err != nil {
		return learning.GoalReadiness{}, err
	}
	revision := sha256.Sum256(canonical)
	input.DataRevision = hex.EncodeToString(revision[:])
	return learning.EvaluateGoalReadiness(input)
}

// Apply the learner taxonomy visibility rules to every target subject and
// each path ancestor. Hiding one target makes the whole frozen goal unavailable
// rather than shrinking its denominator.
func studentGoalTaxonomyVisible(ctx context.Context, tx pgx.Tx, goal learning.GoalSkillSet) (bool, error) {
	var visible bool
	err := tx.QueryRow(ctx, `
		WITH RECURSIVE goal_path AS (
			SELECT id, parent_path_id, status='active' AND COALESCE(presentation->>'isVisible','true') <> 'false' AS visible
			FROM paths WHERE id=$1::uuid
			UNION
			SELECT p.id, p.parent_path_id, p.status='active' AND COALESCE(p.presentation->>'isVisible','true') <> 'false'
			FROM paths p JOIN goal_path child ON p.id=child.parent_path_id
		)
		SELECT EXISTS (SELECT 1 FROM goal_path WHERE parent_path_id IS NULL)
		    AND NOT EXISTS (SELECT 1 FROM goal_path WHERE NOT visible)
		    AND NOT EXISTS (
		        SELECT 1
		        FROM readiness_goal_skills gs
		        JOIN subjects s ON s.id=gs.subject_id
		        LEFT JOIN levels l ON l.id=s.level_id AND l.path_id=s.path_id
		        WHERE (gs.goal_id, gs.version)=($2::uuid,$3)
		          AND NOT COALESCE(
		              s.path_id=$1::uuid AND s.status='active' AND COALESCE(s.presentation->>'isVisible','true') <> 'false'
		              AND (s.level_id IS NULL OR (l.status='active' AND COALESCE(l.presentation->>'isVisible','true') <> 'false')),
		              FALSE
		          )
		    )`, goal.PathID, goal.ID, goal.Version).Scan(&visible)
	return visible, err
}
