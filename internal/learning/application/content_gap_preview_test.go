package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	"reflect"
	"testing"
)

type previewGapRepo struct {
	Repository
	calls int
	rows  []ContentGapInventoryRow
}

func (p *previewGapRepo) ReadContentGapPreviewInventory(context.Context, string, ContentGapPreviewInput, []string) ([]ContentGapInventoryRow, error) {
	p.calls++
	return p.rows, nil
}
func TestContentGapPreviewService(t *testing.T) {
	const id = "00000000-0000-4000-8000-000000000001"
	const skill = "00000000-0000-4000-8000-000000000002"
	r := &previewGapRepo{rows: []ContentGapInventoryRow{{SkillID: skill, PublishedQuestions: 4, ApprovedVisibleLessons: 1}}}
	svc := NewService(r, nil)
	a := identity.User{ID: id, Roles: []identity.Role{identity.RoleAdmin}}
	in := ContentGapPreviewInput{GoalID: id, GoalVersion: "v1", PathID: id, SubjectID: id, BudgetMinutes: 20, Tasks: []ContentGapPreviewTask{{SkillID: skill, Kind: GapQuestionBank, Required: 5, EffortMinutes: 20, PriorityPoints: 2}, {SkillID: skill, Kind: GapPublishedContent, Required: 2, EffortMinutes: 20, PriorityPoints: 3}}}
	out, e := svc.AdminContentGapPreview(context.Background(), a, in)
	if e != nil || !reflect.DeepEqual(out.SelectedTaskIDs, []string{skill + ":published_content"}) || out.Tasks[0].Available != 1 || out.Tasks[1].Available != 4 || len(out.Revision) != 64 {
		t.Fatalf("%+v %v", out, e)
	}
	in.Tasks[0], in.Tasks[1] = in.Tasks[1], in.Tasks[0]
	other, e := svc.AdminContentGapPreview(context.Background(), a, in)
	if e != nil || out.Revision != other.Revision {
		t.Fatal("fingerprint changed on reordered input")
	}
	r.rows = nil
	if _, e = svc.AdminContentGapPreview(context.Background(), a, in); !errors.Is(e, ErrNotFound) {
		t.Fatal("missing published scope must not fabricate inventory")
	}
	in.Tasks = append(in.Tasks, in.Tasks[0])
	if _, e = svc.AdminContentGapPreview(context.Background(), a, in); !errors.Is(e, ErrInvalidInput) || r.calls != 3 {
		t.Fatal("duplicate reached DB")
	}
	a.Roles = []identity.Role{identity.RoleStudent}
	if _, e = svc.AdminContentGapPreview(context.Background(), a, in); !errors.Is(e, ErrForbidden) || r.calls != 3 {
		t.Fatal("unauthorized reached DB")
	}
}
