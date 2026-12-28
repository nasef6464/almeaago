package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	"testing"
)

func TestSupervisorPlacementExplicitScopeAndAdminAuthorization(t *testing.T) {
	const id = "07000000-0000-4000-8000-000000000001"
	const class = "07000000-0000-4000-8000-000000000002"
	ctx := context.Background()
	service := NewService(&repositoryMock{})
	admin := actor("admin", identity.RoleAdmin)
	for _, input := range []org.SupervisorPlacementWrite{
		{Scope: "classes"}, {Scope: "school", ClassIDs: []string{class}}, {Scope: "none", ClassIDs: []string{class}},
		{Scope: "classes", ClassIDs: []string{class, class}}, {Scope: "other"}, {Scope: "classes", ClassIDs: []string{"wrong"}},
	} {
		if _, err := service.SetSupervisorPlacement(ctx, admin, id, id, input); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("invalid scope %+v returned %v", input, err)
		}
	}
	for _, role := range []identity.Role{identity.RoleSupervisor, identity.RoleSchoolAdmin, identity.RoleTeacher, identity.RoleStudent} {
		other := actor("other", role)
		if _, err := service.ListSupervisorPlacements(ctx, other, id, 1, 50); !errors.Is(err, ErrForbidden) {
			t.Fatalf("%s list %v", role, err)
		}
		if _, err := service.SetSupervisorPlacement(ctx, other, id, id, org.SupervisorPlacementWrite{Scope: "school"}); !errors.Is(err, ErrForbidden) {
			t.Fatalf("%s grant %v", role, err)
		}
	}
	if result, err := service.SetSupervisorPlacement(ctx, admin, id, id, org.SupervisorPlacementWrite{Scope: "classes", ClassIDs: []string{class}}); err != nil || result.Scope != "classes" || len(result.ClassIDs) != 1 {
		t.Fatalf("class scope result=%+v err=%v", result, err)
	}
}
