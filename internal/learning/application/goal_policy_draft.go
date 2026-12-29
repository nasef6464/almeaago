package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

const DraftGoalPolicyVersion = "shadow-v1"

type GoalPolicyDraftSkill struct {
	SkillID string `json:"skillId"`
	Weight  int    `json:"weight"`
}
type GoalPolicyDraftInput struct {
	PathID             string                 `json:"pathId"`
	MinimumEvidence    int                    `json:"minimumEvidence"`
	MaxEvidenceAgeDays int                    `json:"maxEvidenceAgeDays"`
	Skills             []GoalPolicyDraftSkill `json:"skills"`
}
type GoalPolicyDraft struct {
	GoalID             string               `json:"goalId"`
	Version            string               `json:"version"`
	Status             string               `json:"status"`
	PolicyVersion      string               `json:"policyVersion"`
	PathID             string               `json:"pathId"`
	MinimumEvidence    int                  `json:"minimumEvidence"`
	MaxEvidenceAgeDays int                  `json:"maxEvidenceAgeDays"`
	Skills             []learning.GoalSkill `json:"skills"`
}
type GoalPolicyDraftWriter interface {
	CreateGoalPolicyDraft(context.Context, string, GoalPolicyDraftInput) (GoalPolicyDraft, error)
}
type GoalPolicyDraftService struct{ writer GoalPolicyDraftWriter }

func NewGoalPolicyDraftService(writer GoalPolicyDraftWriter) *GoalPolicyDraftService {
	return &GoalPolicyDraftService{writer: writer}
}
func (s *GoalPolicyDraftService) Create(ctx context.Context, actor identity.User, in GoalPolicyDraftInput) (GoalPolicyDraft, error) {
	if !actor.HasRole(identity.RoleAdmin) || !coverageUUID.MatchString(actor.ID) || s.writer == nil {
		return GoalPolicyDraft{}, ErrForbidden
	}
	if !coverageUUID.MatchString(in.PathID) || in.MinimumEvidence < 1 || in.MinimumEvidence > 100 || in.MaxEvidenceAgeDays < 1 || in.MaxEvidenceAgeDays > 365 || len(in.Skills) < 1 || len(in.Skills) > 500 {
		return GoalPolicyDraft{}, ErrInvalidInput
	}
	in.PathID = strings.ToLower(in.PathID)
	in.Skills = append([]GoalPolicyDraftSkill(nil), in.Skills...)
	seen := map[string]bool{}
	for i, v := range in.Skills {
		id := strings.ToLower(v.SkillID)
		if !coverageUUID.MatchString(id) || seen[id] || v.Weight < 1 || v.Weight > 1000 {
			return GoalPolicyDraft{}, ErrInvalidInput
		}
		seen[id] = true
		in.Skills[i].SkillID = id
	}
	return s.writer.CreateGoalPolicyDraft(ctx, strings.ToLower(actor.ID), in)
}
