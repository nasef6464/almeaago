package application

import (
	"context"
	"errors"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type schoolRepoStub struct {
	assessment.Assessment
	canManageSchool bool
	lastList        assessment.ListQuery
}

func (s *schoolRepoStub) Create(_ context.Context, _ string, w assessment.Write) (assessment.Assessment, error) {
	return assessment.Assessment{
		ID:                "00000000-0000-4000-8000-000000000001",
		Code:              w.Code,
		OwnerType:         w.OwnerType,
		OwnerUserID:       w.OwnerUserID,
		OwnerSchoolID:     w.OwnerSchoolID,
		AssignedTeacherID: w.AssignedTeacherID,
		WorkflowStatus:    assessment.WorkflowPendingReview,
		Revision:          1,
		Version:           w.Version,
		Questions:         w.Questions,
	}, nil
}
func (s *schoolRepoStub) Update(context.Context, string, string, int, assessment.Write) (assessment.Assessment, error) {
	return s.Assessment, nil
}
func (s *schoolRepoStub) Get(context.Context, string) (assessment.Assessment, error) {
	return s.Assessment, nil
}
func (s *schoolRepoStub) List(_ context.Context, q assessment.ListQuery) (assessment.Page, error) {
	s.lastList = q
	return assessment.Page{}, nil
}
func (s *schoolRepoStub) SetWorkflow(_ context.Context, _, id string, rev int, status assessment.WorkflowStatus, _ string) (assessment.Assessment, error) {
	out := s.Assessment
	out.ID = id
	out.Revision = rev + 1
	out.WorkflowStatus = status
	return out, nil
}
func (s *schoolRepoStub) SetPublication(_ context.Context, _, id string, rev int, published bool) (assessment.Assessment, error) {
	out := s.Assessment
	out.ID = id
	out.Revision = rev + 1
	out.IsPublished = published
	return out, nil
}
func (s *schoolRepoStub) SetVisibility(_ context.Context, _, id string, rev int, visible bool) (assessment.Assessment, error) {
	out := s.Assessment
	out.ID = id
	out.Revision = rev + 1
	out.IsVisible = visible
	return out, nil
}
func (s *schoolRepoStub) CanAuthor(context.Context, string, string, string) (bool, error) {
	return false, nil
}
func (s *schoolRepoStub) CanManageSchool(context.Context, string, string) (bool, error) {
	return s.canManageSchool, nil
}

func TestSchoolAdminAndSupervisorSchoolAssessmentRBAC(t *testing.T) {
	const (
		assessID = "00000000-0000-4000-8000-000000000001"
		school1  = "00000000-0000-4000-8000-000000000011"
		school2  = "00000000-0000-4000-8000-000000000012"
		path1    = "00000000-0000-4000-8000-000000000021"
		q1       = "00000000-0000-4000-8000-000000000031"
	)
	schoolAdmin := identity.User{ID: "dir-1", Roles: []identity.Role{identity.RoleSchoolAdmin}}
	supervisor := identity.User{ID: "sup-1", Roles: []identity.Role{identity.RoleSupervisor}}
	teacher := identity.User{ID: "tch-1", Roles: []identity.Role{identity.RoleTeacher}}

	repo := &schoolRepoStub{
		canManageSchool: true,
		Assessment: assessment.Assessment{
			ID:             assessID,
			OwnerType:      assessment.OwnerSchool,
			OwnerSchoolID:  school1,
			WorkflowStatus: assessment.WorkflowPendingReview,
			Revision:       1,
			Questions:      []assessment.QuestionPlacement{{QuestionID: q1, QuestionVersion: 1, Points: 1}},
		},
	}
	svc := NewService(repo)

	created, err := svc.Create(context.Background(), schoolAdmin, assessment.Write{
		Code:          "SCH-1",
		OwnerType:     assessment.OwnerSchool,
		OwnerSchoolID: school1,
		Version: assessment.Version{
			Title:        "School Mock",
			PathID:       path1,
			Kind:         assessment.KindNormal,
			MaxAttempts:  1,
			PassingScore: 60,
		},
	})
	if err != nil || created.OwnerSchoolID != school1 {
		t.Fatalf("expected school_admin create to succeed, got err=%v", err)
	}

	if _, err := svc.SetWorkflow(context.Background(), supervisor, assessID, 1, assessment.WorkflowApproved, "ok"); err != nil {
		t.Fatalf("expected supervisor approve for school assessment to succeed, got %v", err)
	}

	repo.Assessment.WorkflowStatus = assessment.WorkflowApproved
	if _, err := svc.SetPublication(context.Background(), schoolAdmin, assessID, 1, true); err != nil {
		t.Fatalf("expected school_admin publish to succeed, got %v", err)
	}

	if _, err := svc.SetVisibility(context.Background(), supervisor, assessID, 1, true); err != nil {
		t.Fatalf("expected supervisor visibility to succeed, got %v", err)
	}

	// Teacher must still be forbidden from approving or publishing
	if _, err := svc.SetWorkflow(context.Background(), teacher, assessID, 1, assessment.WorkflowApproved, "nope"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected teacher approve to be forbidden, got %v", err)
	}

	// Cross-school denial
	repo.canManageSchool = false
	if _, err := svc.SetPublication(context.Background(), schoolAdmin, assessID, 1, true); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected cross-school publish to be forbidden, got %v", err)
	}
	if _, err := svc.List(context.Background(), supervisor, assessment.ListQuery{OwnerSchoolID: school2}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected cross-school list to be forbidden, got %v", err)
	}
	if _, err := svc.List(context.Background(), supervisor, assessment.ListQuery{}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected unscoped supervisor list to be forbidden, got %v", err)
	}
	repo.canManageSchool = true
	if _, err := svc.List(context.Background(), supervisor, assessment.ListQuery{OwnerSchoolID: school1}); err != nil {
		t.Fatalf("expected scoped supervisor list to succeed, got %v", err)
	}
	if repo.lastList.OwnerSchoolID != school1 {
		t.Fatalf("expected OwnerSchoolID %s, got %q", school1, repo.lastList.OwnerSchoolID)
	}

	// Challenge 1: OwnerSchool clears OwnerUserID & AssignedTeacherID and denies teacher Get even if DB has AssignedTeacherID set.
	createdWithForeignTeacher, err := svc.Create(context.Background(), schoolAdmin, assessment.Write{
		Code:              "SCH-CLEARS-TEACHER",
		OwnerType:         assessment.OwnerSchool,
		OwnerUserID:       "00000000-0000-4000-8000-000000000099",
		OwnerSchoolID:     school1,
		AssignedTeacherID: "00000000-0000-4000-8000-000000000088",
		Version: assessment.Version{
			Title:        "School Exam Clearing Teacher",
			PathID:       path1,
			Kind:         assessment.KindNormal,
			MaxAttempts:  1,
			PassingScore: 60,
		},
	})
	if err != nil {
		t.Fatalf("school create failed: %v", err)
	}
	if createdWithForeignTeacher.OwnerUserID != "" || createdWithForeignTeacher.AssignedTeacherID != "" {
		t.Fatalf("expected OwnerUserID and AssignedTeacherID cleared for OwnerSchool, got owner=%q teacher=%q", createdWithForeignTeacher.OwnerUserID, createdWithForeignTeacher.AssignedTeacherID)
	}
	repo.Assessment.OwnerType = assessment.OwnerSchool
	repo.Assessment.OwnerSchoolID = school1
	repo.Assessment.AssignedTeacherID = teacher.ID
	if _, err := svc.Get(context.Background(), teacher, assessID); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected teacher Get on school-owned assessment to be forbidden even with AssignedTeacherID, got %v", err)
	}
}
