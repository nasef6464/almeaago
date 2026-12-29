package application

import (
	"context"
	"errors"
	"sort"
)

type ContentGapKind string

const (
	GapQuestionBank     ContentGapKind = "question_bank"
	GapPublishedContent ContentGapKind = "published_content"
)

// ContentGapSnapshot is a server-built, authorized and revision-pinned input.
// Targets must already refer to approved skill requirements and verified
// inventory. Effort and priority points are explicit owner policy inputs,
// never inferred from scores, demographics, or an AI model.
type ContentGapSnapshot struct {
	Revision      string
	BudgetMinutes int
	Tasks         []ContentGapTask
}
type ContentGapTask struct {
	ID, PathID, SubjectID, SkillID, TargetVersion string
	Kind                                          ContentGapKind
	Required, Available                           int
	EffortMinutes, PriorityPoints                 int
}
type ContentGapDeferred struct{ TaskID, Reason string }
type ContentGapProposal struct {
	Revision                string
	SelectedTaskIDs         []string
	Deferred                []ContentGapDeferred
	Minutes, PriorityPoints int
}

var ErrInvalidContentGapSnapshot = errors.New("invalid content gap snapshot")
var ErrInvalidContentGapProposal = errors.New("invalid content gap proposal")

const maxContentTasks = 200
const maxContentBudget = 4800
const maxContentPriority = 10000

func validateContentGaps(s ContentGapSnapshot) error {
	if s.Revision == "" || s.BudgetMinutes < 0 || s.BudgetMinutes > maxContentBudget || len(s.Tasks) > maxContentTasks {
		return ErrInvalidContentGapSnapshot
	}
	ids := map[string]bool{}
	type target struct {
		path, subject, skill, version string
		kind                          ContentGapKind
	}
	targets := map[target]bool{}
	for _, t := range s.Tasks {
		k := target{t.PathID, t.SubjectID, t.SkillID, t.TargetVersion, t.Kind}
		if t.ID == "" || ids[t.ID] || targets[k] || t.PathID == "" || t.SubjectID == "" || t.SkillID == "" || t.TargetVersion == "" ||
			(t.Kind != GapQuestionBank && t.Kind != GapPublishedContent) || t.Required < 1 || t.Available < 0 || t.EffortMinutes < 1 || t.PriorityPoints < 1 || t.PriorityPoints > maxContentPriority {
			return ErrInvalidContentGapSnapshot
		}
		ids[t.ID] = true
		targets[k] = true
	}
	return nil
}

// ProposeContentGapPriority maximizes the sum of explicit priority points
// subject to the effort budget, with indivisible approved gap tasks.
// Equal-value choices are resolved by ordered IDs and skipping ties;
// no automatic authoring, review, publication or budget mutation occurs.
func ProposeContentGapPriority(ctx context.Context, s ContentGapSnapshot) (ContentGapProposal, error) {
	if err := ctx.Err(); err != nil {
		return ContentGapProposal{}, err
	}
	if err := validateContentGaps(s); err != nil {
		return ContentGapProposal{}, err
	}
	tasks := append([]ContentGapTask(nil), s.Tasks...)
	sort.Slice(tasks, func(i, j int) bool { return tasks[i].ID < tasks[j].ID })
	scores := make([]int, s.BudgetMinutes+1)
	chosen := make([][]bool, len(tasks))
	for i, t := range tasks {
		if err := ctx.Err(); err != nil {
			return ContentGapProposal{}, err
		}
		chosen[i] = make([]bool, len(scores))
		if t.Available >= t.Required || t.EffortMinutes > s.BudgetMinutes {
			continue
		}
		for b := s.BudgetMinutes; b >= t.EffortMinutes; b-- {
			v := scores[b-t.EffortMinutes] + t.PriorityPoints
			if v > scores[b] {
				scores[b] = v
				chosen[i][b] = true
			}
		}
	}
	selected := map[string]bool{}
	remaining := s.BudgetMinutes
	for i := len(tasks) - 1; i >= 0; i-- {
		if chosen[i][remaining] {
			selected[tasks[i].ID] = true
			remaining -= tasks[i].EffortMinutes
		}
	}
	p := ContentGapProposal{Revision: s.Revision, SelectedTaskIDs: []string{}, Deferred: []ContentGapDeferred{}}
	for _, t := range tasks {
		if selected[t.ID] {
			p.SelectedTaskIDs = append(p.SelectedTaskIDs, t.ID)
			p.Minutes += t.EffortMinutes
			p.PriorityPoints += t.PriorityPoints
			continue
		}
		reason := "budget_tradeoff"
		if t.Available >= t.Required {
			reason = "no_verified_gap"
		} else if t.EffortMinutes > s.BudgetMinutes {
			reason = "effort_exceeds_budget"
		}
		p.Deferred = append(p.Deferred, ContentGapDeferred{TaskID: t.ID, Reason: reason})
	}
	if err := VerifyContentGapPriority(ctx, s, p); err != nil {
		return ContentGapProposal{}, err
	}
	return p, nil
}

// VerifyContentGapPriority independently checks exact accounting, eligibility,
// reported totals and optimal objective value using a two-row recurrence.
func VerifyContentGapPriority(ctx context.Context, s ContentGapSnapshot, p ContentGapProposal) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if err := validateContentGaps(s); err != nil {
		return err
	}
	if p.Revision != s.Revision || len(p.SelectedTaskIDs)+len(p.Deferred) != len(s.Tasks) {
		return ErrInvalidContentGapProposal
	}
	tasks := map[string]ContentGapTask{}
	for _, t := range s.Tasks {
		tasks[t.ID] = t
	}
	seen := map[string]bool{}
	minutes, points := 0, 0
	for _, id := range p.SelectedTaskIDs {
		t, ok := tasks[id]
		if !ok || seen[id] || t.Available >= t.Required || t.EffortMinutes > s.BudgetMinutes-minutes {
			return ErrInvalidContentGapProposal
		}
		seen[id] = true
		minutes += t.EffortMinutes
		points += t.PriorityPoints
	}
	for _, d := range p.Deferred {
		t, ok := tasks[d.TaskID]
		if !ok || seen[d.TaskID] {
			return ErrInvalidContentGapProposal
		}
		expected := "budget_tradeoff"
		if t.Available >= t.Required {
			expected = "no_verified_gap"
		} else if t.EffortMinutes > s.BudgetMinutes {
			expected = "effort_exceeds_budget"
		}
		if d.Reason != expected {
			return ErrInvalidContentGapProposal
		}
		seen[d.TaskID] = true
	}
	if minutes != p.Minutes || points != p.PriorityPoints || len(seen) != len(tasks) {
		return ErrInvalidContentGapProposal
	}
	prev, next := make([]int, s.BudgetMinutes+1), make([]int, s.BudgetMinutes+1)
	for _, t := range s.Tasks {
		if err := ctx.Err(); err != nil {
			return err
		}
		if t.Available >= t.Required || t.EffortMinutes > s.BudgetMinutes {
			continue
		}
		for b := 0; b <= s.BudgetMinutes; b++ {
			next[b] = prev[b]
			if b >= t.EffortMinutes && prev[b-t.EffortMinutes]+t.PriorityPoints > next[b] {
				next[b] = prev[b-t.EffortMinutes] + t.PriorityPoints
			}
		}
		prev, next = next, prev
	}
	if prev[s.BudgetMinutes] != points {
		return ErrInvalidContentGapProposal
	}
	return ctx.Err()
}
