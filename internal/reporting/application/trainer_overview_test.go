package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

type trainerOverviewRepoStub struct {
	reportRepoStub
	trainerOut   reporting.TrainerOverview
	trainerCalls int
	lastActor    identity.User
}

func (s *trainerOverviewRepoStub) TrainerOverview(_ context.Context, actor identity.User) (reporting.TrainerOverview, error) {
	s.trainerCalls++
	s.lastActor = actor
	return s.trainerOut, nil
}

func TestTrainerOverviewRBACAndDelegation(t *testing.T) {
	repo := &trainerOverviewRepoStub{
		trainerOut: reporting.TrainerOverview{
			Courses:          reporting.TrainerCourseCounts{Total: 2, Approved: 1, Draft: 1},
			EnrolledStudents: 15,
			Skills:           []reporting.TrainerSkillMastery{},
			Revenue:          reporting.TrainerRevenueSummary{Available: false, Reason: "no payout"},
		},
	}
	svc := NewService(repo)

	for _, forbiddenRole := range []identity.Role{
		identity.RoleStudent,
		identity.RoleParent,
		identity.RoleSchoolAdmin,
		identity.RoleSupervisor,
	} {
		if _, err := svc.TrainerOverview(context.Background(), reportActor(forbiddenRole)); !errors.Is(err, ErrForbidden) {
			t.Fatalf("expected forbidden for role %s, got %v", forbiddenRole, err)
		}
	}
	if repo.trainerCalls != 0 {
		t.Fatalf("forbidden roles must not hit repository")
	}

	out, err := svc.TrainerOverview(context.Background(), reportActor(identity.RoleTeacher))
	if err != nil {
		t.Fatalf("unexpected teacher error: %v", err)
	}
	if out.Courses.Total != 2 || out.EnrolledStudents != 15 || repo.trainerCalls != 1 {
		t.Fatalf("unexpected trainer overview: %+v calls=%d", out, repo.trainerCalls)
	}

	if _, err := svc.TrainerOverview(context.Background(), reportActor(identity.RoleAdmin)); err != nil {
		t.Fatalf("unexpected admin error: %v", err)
	}
}
