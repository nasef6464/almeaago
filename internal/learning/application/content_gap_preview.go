package application

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type ContentGapPreviewInput struct {
	GoalID        string                  `json:"goalId"`
	GoalVersion   string                  `json:"goalVersion"`
	PathID        string                  `json:"pathId"`
	SubjectID     string                  `json:"subjectId"`
	BudgetMinutes int                     `json:"budgetMinutes"`
	Tasks         []ContentGapPreviewTask `json:"tasks"`
}
type ContentGapPreviewTask struct {
	SkillID        string         `json:"skillId"`
	Kind           ContentGapKind `json:"kind"`
	Required       int            `json:"required"`
	EffortMinutes  int            `json:"effortMinutes"`
	PriorityPoints int            `json:"priorityPoints"`
}
type ContentGapInventoryRow struct {
	SkillID                string `json:"skillId"`
	PublishedQuestions     int    `json:"publishedQuestions"`
	ApprovedVisibleLessons int    `json:"approvedVisibleLessons"`
}
type ContentGapPreviewInventoryReader interface {
	ReadContentGapPreviewInventory(context.Context, string, ContentGapPreviewInput, []string) ([]ContentGapInventoryRow, error)
}
type ContentGapPreviewRow struct {
	TaskID string `json:"taskId"`
	ContentGapPreviewTask
	Available int `json:"available"`
}
type ContentGapPreviewResult struct {
	GoalID          string                      `json:"goalId"`
	GoalVersion     string                      `json:"goalVersion"`
	PathID          string                      `json:"pathId"`
	SubjectID       string                      `json:"subjectId"`
	AsOf            time.Time                   `json:"asOf"`
	BudgetMinutes   int                         `json:"budgetMinutes"`
	Revision        string                      `json:"revision"`
	Tasks           []ContentGapPreviewRow      `json:"tasks"`
	SelectedTaskIDs []string                    `json:"selectedTaskIds"`
	Deferred        []ContentGapPreviewDeferred `json:"deferred"`
	Minutes         int                         `json:"minutes"`
	PriorityPoints  int                         `json:"priorityPoints"`
}
type ContentGapPreviewDeferred struct {
	TaskID string `json:"taskId"`
	Reason string `json:"reason"`
}

func (s *Service) AdminContentGapPreview(ctx context.Context, actor identity.User, in ContentGapPreviewInput) (ContentGapPreviewResult, error) {
	if !actor.HasRole(identity.RoleAdmin) || !coverageUUID.MatchString(actor.ID) {
		return ContentGapPreviewResult{}, ErrForbidden
	}
	if !coverageUUID.MatchString(in.GoalID) || !coverageUUID.MatchString(in.PathID) || !coverageUUID.MatchString(in.SubjectID) || in.GoalVersion == "" || strings.TrimSpace(in.GoalVersion) != in.GoalVersion || !utf8.ValidString(in.GoalVersion) || utf8.RuneCountInString(in.GoalVersion) > 128 || strings.IndexFunc(in.GoalVersion, unicode.IsControl) >= 0 || in.BudgetMinutes < 0 || in.BudgetMinutes > maxContentBudget || len(in.Tasks) < 1 || len(in.Tasks) > maxContentTasks {
		return ContentGapPreviewResult{}, ErrInvalidInput
	}
	in.GoalID = strings.ToLower(in.GoalID)
	in.PathID = strings.ToLower(in.PathID)
	in.SubjectID = strings.ToLower(in.SubjectID)
	in.Tasks = append([]ContentGapPreviewTask(nil), in.Tasks...)
	taskIDs := map[string]bool{}
	skillIDs := map[string]bool{}
	ids := []string{}
	for i, t := range in.Tasks {
		t.SkillID = strings.ToLower(t.SkillID)
		in.Tasks[i] = t
		id := t.SkillID + ":" + string(t.Kind)
		if !coverageUUID.MatchString(t.SkillID) || (t.Kind != GapQuestionBank && t.Kind != GapPublishedContent) || t.Required < 1 || t.Required > 10000 || t.EffortMinutes < 1 || t.EffortMinutes > 100000 || t.PriorityPoints < 1 || t.PriorityPoints > maxContentPriority || taskIDs[id] {
			return ContentGapPreviewResult{}, ErrInvalidInput
		}
		taskIDs[id] = true
		if !skillIDs[t.SkillID] {
			skillIDs[t.SkillID] = true
			ids = append(ids, t.SkillID)
		}
	}
	if s == nil {
		return ContentGapPreviewResult{}, ErrNotFound
	}
	reader, ok := s.repo.(ContentGapPreviewInventoryReader)
	if !ok {
		return ContentGapPreviewResult{}, ErrNotFound
	}
	at := time.Now().UTC()
	rows, err := reader.ReadContentGapPreviewInventory(ctx, strings.ToLower(actor.ID), in, ids)
	if err != nil {
		return ContentGapPreviewResult{}, err
	}
	inventory := map[string]ContentGapInventoryRow{}
	for _, r := range rows {
		if _, dup := inventory[r.SkillID]; dup || !skillIDs[r.SkillID] || r.PublishedQuestions < 0 || r.ApprovedVisibleLessons < 0 {
			return ContentGapPreviewResult{}, ErrNotFound
		}
		inventory[r.SkillID] = r
	}
	if len(inventory) != len(ids) {
		return ContentGapPreviewResult{}, ErrNotFound
	}
	sort.Slice(in.Tasks, func(i, j int) bool {
		a, b := in.Tasks[i], in.Tasks[j]
		if a.SkillID == b.SkillID {
			return a.Kind < b.Kind
		}
		return a.SkillID < b.SkillID
	})
	out := ContentGapPreviewResult{GoalID: in.GoalID, GoalVersion: in.GoalVersion, PathID: in.PathID, SubjectID: in.SubjectID, AsOf: at, BudgetMinutes: in.BudgetMinutes, Tasks: []ContentGapPreviewRow{}, Deferred: []ContentGapPreviewDeferred{}}
	snapshot := ContentGapSnapshot{BudgetMinutes: in.BudgetMinutes}
	for _, t := range in.Tasks {
		r := inventory[t.SkillID]
		available := r.PublishedQuestions
		if t.Kind == GapPublishedContent {
			available = r.ApprovedVisibleLessons
		}
		id := t.SkillID + ":" + string(t.Kind)
		snapshot.Tasks = append(snapshot.Tasks, ContentGapTask{ID: id, PathID: in.PathID, SubjectID: in.SubjectID, SkillID: t.SkillID, TargetVersion: in.GoalVersion, Kind: t.Kind, Required: t.Required, Available: available, EffortMinutes: t.EffortMinutes, PriorityPoints: t.PriorityPoints})
		out.Tasks = append(out.Tasks, ContentGapPreviewRow{TaskID: id, ContentGapPreviewTask: t, Available: available})
	}
	// Fingerprint the exact count-based inputs, not student evidence or raw question identities.
	payload, err := json.Marshal(struct {
		GoalID   string
		Snapshot ContentGapSnapshot
	}{in.GoalID, snapshot})
	if err != nil {
		return ContentGapPreviewResult{}, err
	}
	digest := sha256.Sum256(payload)
	snapshot.Revision = hex.EncodeToString(digest[:])
	out.Revision = snapshot.Revision
	p, err := ProposeContentGapPriority(ctx, snapshot)
	if err != nil {
		return ContentGapPreviewResult{}, err
	}
	out.SelectedTaskIDs = p.SelectedTaskIDs
	out.Minutes = p.Minutes
	out.PriorityPoints = p.PriorityPoints
	for _, d := range p.Deferred {
		out.Deferred = append(out.Deferred, ContentGapPreviewDeferred{TaskID: d.TaskID, Reason: d.Reason})
	}
	return out, nil
}
