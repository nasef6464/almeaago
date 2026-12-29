package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
	"testing"
)

func TestNominationRoleAndInputGuards(t *testing.T) {
	s := NewService(&stubRepo{})
	teacher := identity.User{ID: "aaaaaaaa-0000-4000-8000-000000000001", Roles: []identity.Role{identity.RoleTeacher}}
	student := identity.User{ID: "aaaaaaaa-0000-4000-8000-000000000002", Roles: []identity.Role{identity.RoleStudent}}
	if _, err := s.SubmitNomination(context.Background(), student, rewards.NominationInput{}); !errors.Is(err, rewards.ErrNominationForbidden) {
		t.Fatalf("student: %v", err)
	}
	if _, err := s.SubmitNomination(context.Background(), teacher, rewards.NominationInput{}); !errors.Is(err, rewards.ErrInvalidInput) {
		t.Fatalf("malformed: %v", err)
	}
	if err := s.FinishNomination(context.Background(), teacher, student.ID, true); !errors.Is(err, rewards.ErrNominationForbidden) {
		t.Fatalf("teacher review: %v", err)
	}
}
