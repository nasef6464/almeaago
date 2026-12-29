package application

import (
	"context"
	"errors"
	"strings"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

const (
	ataPreviewCandidateLimit = 500
	ataPreviewCountLimit     = 120
	ataPreviewSkillLimit     = 20
)

type ATAPreviewSkillQuota struct {
	SkillID string `json:"skillId"`
	Count   int    `json:"count"`
}
type ATAPreviewInput struct {
	PathID       string                 `json:"pathId"`
	SubjectID    string                 `json:"subjectId"`
	CollectionID string                 `json:"collectionId,omitempty"`
	Count        int                    `json:"count"`
	SkillQuotas  []ATAPreviewSkillQuota `json:"skillQuotas"`
}
type ATAPreviewQuestion struct {
	QuestionID      string   `json:"questionId"`
	QuestionVersion int      `json:"questionVersion"`
	SkillIDs        []string `json:"skillIds"`
}
type ATAPreview struct {
	PreviewOnly    bool                   `json:"previewOnly"`
	Policy         string                 `json:"policy"`
	Status         ATAStatus              `json:"status"`
	Reason         string                 `json:"reason"`
	CandidateLimit int                    `json:"candidateLimit"`
	CandidateCount int                    `json:"candidateCount"`
	Truncated      bool                   `json:"truncated"`
	Questions      []ATAPreviewQuestion   `json:"questions"`
	SkillCounts    []ATAPreviewSkillQuota `json:"skillCounts"`
}
type ataPreviewReader interface {
	ResolveSelfQuizSkills(context.Context, []string) ([]assessment.SelfQuizSkillScope, error)
	ValidateATAPreviewBank(context.Context, string, string, string) (bool, error)
	ListATAPreviewCandidates(context.Context, string, string, string, []string, int) ([]assessment.EligibleSelfQuizQuestion, error)
}

func normalizeATAPreview(in ATAPreviewInput) (ATAPreviewInput, error) {
	in.PathID = strings.ToLower(strings.TrimSpace(in.PathID))
	in.SubjectID = strings.ToLower(strings.TrimSpace(in.SubjectID))
	in.CollectionID = strings.ToLower(strings.TrimSpace(in.CollectionID))
	if !validUUID(in.PathID) || !validUUID(in.SubjectID) || in.CollectionID != "" && !validUUID(in.CollectionID) || in.Count < 1 || in.Count > ataPreviewCountLimit || len(in.SkillQuotas) < 1 || len(in.SkillQuotas) > ataPreviewSkillLimit {
		return ATAPreviewInput{}, ErrInvalidInput
	}
	seen := map[string]bool{}
	in.SkillQuotas = append([]ATAPreviewSkillQuota(nil), in.SkillQuotas...)
	for i, q := range in.SkillQuotas {
		q.SkillID = strings.ToLower(strings.TrimSpace(q.SkillID))
		if !validUUID(q.SkillID) || q.Count < 1 || q.Count > in.Count || seen[q.SkillID] {
			return ATAPreviewInput{}, ErrInvalidInput
		}
		seen[q.SkillID] = true
		in.SkillQuotas[i] = q
	}
	return in, nil
}

// PreviewATA provides an assembly satisfying exact count and selected skill
// quotas. It deliberately makes no psychometric, time, exposure, family or
// scoring claims. The result is not an assessment definition or saved draft.
func (s *Service) PreviewATA(ctx context.Context, actor identity.User, in ATAPreviewInput) (ATAPreview, error) {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleAdmin) {
		return ATAPreview{}, ErrForbidden
	}
	in, err := normalizeATAPreview(in)
	if err != nil {
		return ATAPreview{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	repo, ok := s.repo.(ataPreviewReader)
	if !ok {
		return ATAPreview{}, ErrWorkflow
	}
	ids := make([]string, 0, len(in.SkillQuotas))
	wanted := map[string]bool{}
	req := ATARequest{PathID: in.PathID, Count: in.Count, ConstraintOnly: true, NodeLimit: 50000}
	for _, q := range in.SkillQuotas {
		ids = append(ids, q.SkillID)
		wanted[q.SkillID] = true
		req.Quotas = append(req.Quotas, ATAQuota{Axis: ATASkill, ID: q.SkillID, Range: ATARange{Min: q.Count, Max: q.Count}})
	}
	scopes, err := repo.ResolveSelfQuizSkills(ctx, ids)
	if err != nil {
		if errors.Is(err, assessment.ErrSelfQuizScopeMismatch) {
			return ATAPreview{}, ErrInvalidInput
		}
		return ATAPreview{}, err
	}
	if len(scopes) != len(ids) {
		return ATAPreview{}, ErrInvalidInput
	}
	seenScopes := map[string]bool{}
	for _, scope := range scopes {
		if !wanted[scope.ID] || seenScopes[scope.ID] || !scope.Active || scope.PathID != in.PathID || scope.SubjectID != in.SubjectID {
			return ATAPreview{}, ErrInvalidInput
		}
		seenScopes[scope.ID] = true
	}
	if in.CollectionID != "" {
		valid, err := repo.ValidateATAPreviewBank(ctx, in.PathID, in.SubjectID, in.CollectionID)
		if err != nil {
			return ATAPreview{}, err
		}
		if !valid {
			return ATAPreview{}, ErrInvalidInput
		}
	}
	rows, err := repo.ListATAPreviewCandidates(ctx, in.PathID, in.SubjectID, in.CollectionID, ids, ataPreviewCandidateLimit+1)
	if err != nil {
		return ATAPreview{}, err
	}
	if len(rows) > ataPreviewCandidateLimit+1 {
		return ATAPreview{}, ErrWorkflow
	}
	out := ATAPreview{PreviewOnly: true, Policy: "standalone_exact_skill_counts_v1", CandidateLimit: ataPreviewCandidateLimit,
		Truncated: len(rows) > ataPreviewCandidateLimit, Questions: []ATAPreviewQuestion{}, SkillCounts: []ATAPreviewSkillQuota{}}
	if out.Truncated {
		rows = rows[:ataPreviewCandidateLimit]
	}
	out.CandidateCount = len(rows)
	candidates := make([]ATACandidate, 0, len(rows))
	source := map[string]assessment.EligibleSelfQuizQuestion{}
	for _, q := range rows {
		if q.PathID != in.PathID || q.SubjectID != in.SubjectID || q.Version < 1 || q.Type != "mcq" && q.Type != "true_false" {
			return ATAPreview{}, ErrWorkflow
		}
		selected := []string{}
		seen := map[string]bool{}
		for _, id := range q.SkillIDs {
			if wanted[id] && !seen[id] {
				selected = append(selected, id)
				seen[id] = true
			}
		}
		if len(selected) == 0 {
			return ATAPreview{}, ErrWorkflow
		}
		q.SkillIDs = selected
		candidates = append(candidates, ATACandidate{Question: q, PassageKnown: true})
		source[q.ID] = q
	}
	got, err := OptimizeATA(ctx, req, candidates)
	if err != nil {
		return ATAPreview{}, err
	}
	out.Status = got.Status
	out.Reason = got.StopReason
	if got.Status == ATAInfeasible && out.Truncated {
		out.Status = ATAUnknown
		out.Reason = "candidate_limit"
	}
	if got.Status != ATAOptimal && got.Status != ATAFeasible {
		return out, nil
	}
	out.Status = ATAFeasible
	out.Reason = "verified_exact_constraints"
	counts := map[string]int{}
	for _, p := range got.Placements {
		q := source[p.QuestionID]
		out.Questions = append(out.Questions, ATAPreviewQuestion{QuestionID: q.ID, QuestionVersion: q.Version, SkillIDs: q.SkillIDs})
		for _, skill := range q.SkillIDs {
			counts[skill]++
		}
	}
	for _, q := range in.SkillQuotas {
		out.SkillCounts = append(out.SkillCounts, ATAPreviewSkillQuota{SkillID: q.SkillID, Count: counts[q.SkillID]})
	}
	return out, nil
}
