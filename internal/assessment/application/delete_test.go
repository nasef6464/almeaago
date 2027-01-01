package application

import (
	"context"
	"errors"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type deleteAssessmentRepoStub struct {
	Repository
	items        map[string]assessment.Assessment
	trainerAllow bool
	failID       string
	deleted      []string
}

func (r *deleteAssessmentRepoStub) Get(_ context.Context, id string) (assessment.Assessment, error) {
	a, ok := r.items[id]
	if !ok {
		return assessment.Assessment{}, assessment.ErrNotFound
	}
	return a, nil
}

func (r *deleteAssessmentRepoStub) CanTrainerDeleteAssessment(_ context.Context, _, _, _ string) (bool, error) {
	return r.trainerAllow, nil
}

func (r *deleteAssessmentRepoStub) DeleteAssessment(_ context.Context, _, id string) error {
	if id == r.failID {
		return assessment.ErrHasDependencies
	}
	r.deleted = append(r.deleted, id)
	return nil
}

func TestAssessmentDeleteAndBulkDelete(t *testing.T) {
	const id1 = "00000000-0000-4000-8000-000000000001"
	const id2 = "00000000-0000-4000-8000-000000000002"
	repo := &deleteAssessmentRepoStub{
		items: map[string]assessment.Assessment{
			id1: {ID: id1, OwnerType: assessment.OwnerTeacher, OwnerUserID: "t1", Version: assessment.Version{PathID: "p1", SubjectID: "s1"}},
			id2: {ID: id2, OwnerType: assessment.OwnerTeacher, OwnerUserID: "t1", Version: assessment.Version{PathID: "p1", SubjectID: "s1"}},
		},
		failID: id2,
	}
	svc := NewService(repo)
	teacher := identity.User{ID: "t1", Roles: []identity.Role{identity.RoleTeacher}}
	admin := identity.User{ID: "a1", Roles: []identity.Role{identity.RoleAdmin}}

	if err := svc.DeleteAssessment(context.Background(), teacher, id1); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden without permission, got %v", err)
	}

	// Permission without ownership is still forbidden (platform record).
	repo.items[id1] = assessment.Assessment{ID: id1, OwnerType: assessment.OwnerPlatform, Version: assessment.Version{PathID: "p1", SubjectID: "s1"}}
	repo.trainerAllow = true
	if err := svc.DeleteAssessment(context.Background(), teacher, id1); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden for non-owned assessment, got %v", err)
	}
	repo.items[id1] = assessment.Assessment{ID: id1, OwnerType: assessment.OwnerTeacher, OwnerUserID: "t1", Version: assessment.Version{PathID: "p1", SubjectID: "s1"}}
	if err := svc.DeleteAssessment(context.Background(), teacher, id1); err != nil {
		t.Fatalf("expected teacher delete to succeed, got %v", err)
	}

	res, err := svc.BulkDeleteAssessments(context.Background(), admin, []string{id1, id2})
	if err != nil {
		t.Fatalf("bulk delete error: %v", err)
	}
	if len(res.DeletedIDs) != 1 || res.DeletedIDs[0] != id1 {
		t.Fatalf("unexpected deletedIds: %+v", res.DeletedIDs)
	}
	if len(res.Blocked) != 1 || res.Blocked[0].ID != id2 {
		t.Fatalf("unexpected blocked: %+v", res.Blocked)
	}
}
