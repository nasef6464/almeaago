package domain

import (
	"errors"
	"fmt"
	"time"
)

var ErrInvalidGoalReadiness = errors.New("invalid goal readiness input")

// GoalSkillSet is a frozen set from a published goal revision. Each target
// represents one independently counted skill within its subject.
type GoalSkillSet struct {
	ID      string      `json:"id"`
	Version string      `json:"version"`
	PathID  string      `json:"pathId"`
	Skills  []GoalSkill `json:"skills"`
}

type GoalSkill struct {
	SubjectID     string `json:"subjectId"`
	SkillID       string `json:"skillId"`
	ParentSkillID string `json:"parentSkillId,omitempty"`
	Weight        int    `json:"weight"`
}

type GoalReadinessPolicy struct {
	Version            string `json:"version"`
	MinimumEvidence    int    `json:"minimumEvidence"`
	MaxEvidenceAgeDays int    `json:"maxEvidenceAgeDays"`
}

// GoalSkillEvidence is an already deduplicated projection of eligible evidence
// inside the policy window, not the mixed totals on SkillProgress. A latest eligible
// timestamp with a zero recent count distinguishes stale from unmeasured.
type GoalSkillEvidence struct {
	StudentID      string    `json:"studentId"`
	PathID         string    `json:"pathId"`
	SubjectID      string    `json:"subjectId"`
	SkillID        string    `json:"skillId"`
	EligibleCount  int       `json:"eligibleCount"`
	LastEvidenceAt time.Time `json:"lastEvidenceAt"`
}

type GoalReadinessInput struct {
	StudentID    string              `json:"studentId"`
	Goal         GoalSkillSet        `json:"goal"`
	Policy       GoalReadinessPolicy `json:"policy"`
	Evidence     []GoalSkillEvidence `json:"evidence"`
	DataRevision string              `json:"dataRevision"`
	EvaluatedAt  time.Time           `json:"evaluatedAt"`
}

type GoalReadiness struct {
	GoalID        string         `json:"goalId"`
	GoalVersion   string         `json:"goalVersion"`
	PolicyVersion string         `json:"policyVersion"`
	DataRevision  string         `json:"dataRevision"`
	EvaluatedAt   time.Time      `json:"evaluatedAt"`
	Coverage      float64        `json:"coverage"`
	CoveredSkills int            `json:"coveredSkills"`
	TotalSkills   int            `json:"totalSkills"`
	MissingSkills []GoalSkillGap `json:"missingSkills"`
}

type GoalSkillGap struct {
	SubjectID string `json:"subjectId"`
	SkillID   string `json:"skillId"`
	Reason    string `json:"reason"`
}

type goalSkillKey struct {
	subjectID string
	skillID   string
}

// EvaluateGoalReadiness computes the coverage component of a shadow decision.
// Coverage alone does not determine whether a student is ready for an exam.
func EvaluateGoalReadiness(input GoalReadinessInput) (GoalReadiness, error) {
	goal, policy := input.Goal, input.Policy
	if input.StudentID == "" || goal.ID == "" || goal.Version == "" || goal.PathID == "" ||
		input.DataRevision == "" || input.EvaluatedAt.IsZero() || len(goal.Skills) == 0 ||
		policy.Version == "" || policy.MinimumEvidence < 1 || policy.MaxEvidenceAgeDays < 1 {
		return GoalReadiness{}, ErrInvalidGoalReadiness
	}

	targets := make(map[goalSkillKey]struct{}, len(goal.Skills))
	var totalWeight float64
	for _, skill := range goal.Skills {
		key := goalSkillKey{skill.SubjectID, skill.SkillID}
		if skill.SubjectID == "" || skill.SkillID == "" || skill.Weight < 1 {
			return GoalReadiness{}, fmt.Errorf("%w: incomplete target skill", ErrInvalidGoalReadiness)
		}
		if _, exists := targets[key]; exists {
			return GoalReadiness{}, fmt.Errorf("%w: duplicate target skill", ErrInvalidGoalReadiness)
		}
		targets[key] = struct{}{}
		totalWeight += float64(skill.Weight)
	}
	for _, skill := range goal.Skills {
		if _, exists := targets[goalSkillKey{skill.SubjectID, skill.ParentSkillID}]; exists {
			return GoalReadiness{}, fmt.Errorf("%w: target includes a skill and its parent", ErrInvalidGoalReadiness)
		}
	}

	evidence := make(map[goalSkillKey]GoalSkillEvidence, len(targets))
	for _, row := range input.Evidence {
		key := goalSkillKey{row.SubjectID, row.SkillID}
		if _, exists := targets[key]; !exists || row.StudentID != input.StudentID || row.PathID != goal.PathID {
			continue
		}
		if _, exists := evidence[key]; exists {
			return GoalReadiness{}, fmt.Errorf("%w: duplicate eligible evidence summary", ErrInvalidGoalReadiness)
		}
		if row.EligibleCount < 0 || row.LastEvidenceAt.After(input.EvaluatedAt) ||
			(row.EligibleCount > 0 && row.LastEvidenceAt.IsZero()) {
			return GoalReadiness{}, fmt.Errorf("%w: invalid eligible evidence summary", ErrInvalidGoalReadiness)
		}
		evidence[key] = row
	}

	result := GoalReadiness{
		GoalID: goal.ID, GoalVersion: goal.Version, PolicyVersion: policy.Version,
		DataRevision: input.DataRevision, EvaluatedAt: input.EvaluatedAt.UTC(),
		TotalSkills: len(goal.Skills), MissingSkills: []GoalSkillGap{},
	}
	cutoff := result.EvaluatedAt.AddDate(0, 0, -policy.MaxEvidenceAgeDays)
	var coveredWeight float64
	for _, skill := range goal.Skills {
		row := evidence[goalSkillKey{skill.SubjectID, skill.SkillID}]
		var reason string
		switch {
		case !row.LastEvidenceAt.IsZero() && row.LastEvidenceAt.Before(cutoff):
			reason = "STALE_EVIDENCE"
		case row.EligibleCount == 0:
			reason = "NOT_MEASURED"
		case row.EligibleCount < policy.MinimumEvidence:
			reason = "INSUFFICIENT_EVIDENCE"
		default:
			result.CoveredSkills++
			coveredWeight += float64(skill.Weight)
			continue
		}
		result.MissingSkills = append(result.MissingSkills, GoalSkillGap{
			SubjectID: skill.SubjectID, SkillID: skill.SkillID, Reason: reason,
		})
	}
	result.Coverage = coveredWeight / totalWeight
	return result, nil
}
