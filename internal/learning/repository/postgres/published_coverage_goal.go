package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

var ErrCoverageGoalUnavailable = errors.New("published coverage goal version is unavailable")

type coverageQueryer interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

func readPublishedCoverageGoal(ctx context.Context, q coverageQueryer, id, version string, at time.Time) (learning.GoalSkillSet, learning.GoalReadinessPolicy, error) {
	rows, err := q.Query(ctx, `
		SELECT g.path_id::text, g.policy_version, g.minimum_evidence, g.max_evidence_age_days,
		       s.subject_id::text, s.skill_id::text, coalesce(s.parent_skill_id::text, ''), s.weight
		FROM readiness_goal_versions g
		JOIN readiness_goal_skills s USING (goal_id, version)
		WHERE g.goal_id = $1::uuid AND g.version = $2 AND g.published_at <= $3
		ORDER BY s.subject_id, s.skill_id`, id, version, at)
	if err != nil {
		return learning.GoalSkillSet{}, learning.GoalReadinessPolicy{}, err
	}
	defer rows.Close()
	goal := learning.GoalSkillSet{ID: id, Version: version}
	var policy learning.GoalReadinessPolicy
	for rows.Next() {
		var skill learning.GoalSkill
		if err := rows.Scan(&goal.PathID, &policy.Version, &policy.MinimumEvidence, &policy.MaxEvidenceAgeDays,
			&skill.SubjectID, &skill.SkillID, &skill.ParentSkillID, &skill.Weight); err != nil {
			return learning.GoalSkillSet{}, learning.GoalReadinessPolicy{}, err
		}
		goal.Skills = append(goal.Skills, skill)
	}
	if err := rows.Err(); err != nil {
		return learning.GoalSkillSet{}, learning.GoalReadinessPolicy{}, err
	}
	if len(goal.Skills) == 0 {
		return learning.GoalSkillSet{}, learning.GoalReadinessPolicy{}, ErrCoverageGoalUnavailable
	}
	return goal, policy, nil
}

type CoverageComparison struct {
	GoalCoverage learning.GoalReadiness    `json:"goalCoverage"`
	CurrentPath  learning.MasteryReadiness `json:"currentPathReadiness"`
}

// ComparePublishedCoverageGoal reads all inputs from one database snapshot.
func (r *Repository) ComparePublishedCoverageGoal(ctx context.Context, input learning.GoalReadinessInput) (CoverageComparison, error) {
	tx, err := r.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return CoverageComparison{}, err
	}
	defer tx.Rollback(ctx)
	return comparePublishedCoverageGoal(ctx, tx, input)
}

func comparePublishedCoverageGoal(ctx context.Context, q coverageQueryer, input learning.GoalReadinessInput) (CoverageComparison, error) {
	var err error
	input.Goal, input.Policy, err = readPublishedCoverageGoal(ctx, q, input.Goal.ID, input.Goal.Version, input.EvaluatedAt)
	if err != nil {
		return CoverageComparison{}, err
	}
	input.Evidence, err = readGoalSkillEvidence(ctx, q, input, true)
	if err != nil {
		return CoverageComparison{}, err
	}
	goalCoverage, err := learning.EvaluateGoalReadiness(input)
	if err != nil {
		return CoverageComparison{}, err
	}
	const maxCurrentSkills = 10000
	page, err := listCurrentActiveSkillProgress(ctx, q, input.StudentID, input.Goal.PathID, "", 1, maxCurrentSkills)
	if err != nil {
		return CoverageComparison{}, err
	}
	if page.HasMore {
		return CoverageComparison{}, errors.New("current path readiness exceeds comparison limit")
	}
	page.Items, err = skillProgressAsOf(ctx, q, input.StudentID, input.Goal.PathID, "", page.Items, input.EvaluatedAt)
	if err != nil {
		return CoverageComparison{}, err
	}
	totalSkillsInScope, err := countSkillsInScope(ctx, q, input.Goal.PathID, "")
	if err != nil {
		return CoverageComparison{}, err
	}
	return CoverageComparison{
		GoalCoverage: goalCoverage,
		CurrentPath:  learning.MasteryReadinessInScope(page.Items, totalSkillsInScope, input.EvaluatedAt),
	}, nil
}
