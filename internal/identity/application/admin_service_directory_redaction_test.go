package application

import (
	"context"
	"testing"

	"github.com/nasef6464/almeaago/internal/identity/domain"
)

// D2 regression: teacher/supervisor directory rows must not carry personal
// contact data or linked-student identifiers; admin rows stay unchanged.
func TestListUsersRedactsSensitiveFieldsForNonAdmin(t *testing.T) {
	record := domain.AdminUserRecord{
		User: domain.User{
			ID:         "student-1",
			Email:      "student@example.com",
			Name:       "طالب",
			Phone:      "+966500000000",
			NationalID: "1000000000",
			Roles:      []domain.Role{domain.RoleStudent},
		},
		SchoolID:          "school-1",
		ClassIDs:          []string{"class-1"},
		LinkedStudentIDs:  []string{"child-1"},
		ManagedPathIDs:    []string{"path-1"},
		ManagedSubjectIDs: []string{"subject-1"},
	}
	for _, role := range []domain.Role{domain.RoleTeacher, domain.RoleSupervisor} {
		repo := &adminRepoMock{listPage: domain.AdminUserPage{
			Users: []domain.AdminUserRecord{record}, Page: 1, Limit: 50, Total: 1,
		}}
		service := NewAdminService(repo, repo)
		page, err := service.ListUsers(context.Background(),
			domain.User{ID: "actor-1", Roles: []domain.Role{role}},
			domain.AdminUserQuery{})
		if err != nil {
			t.Fatalf("role %s: %v", role, err)
		}
		got := page.Users[0]
		if got.User.Email != "" || got.User.Phone != "" || got.User.NationalID != "" {
			t.Fatalf("role %s: sensitive contact fields leaked: %#v", role, got.User)
		}
		if len(got.LinkedStudentIDs) != 0 || len(got.ManagedPathIDs) != 0 || len(got.ManagedSubjectIDs) != 0 {
			t.Fatalf("role %s: linked/managed identifiers leaked: %#v", role, got)
		}
		if got.User.Name != "طالب" || got.SchoolID != "school-1" || len(got.ClassIDs) != 1 {
			t.Fatalf("role %s: non-sensitive fields must remain: %#v", role, got)
		}
	}

	repo := &adminRepoMock{listPage: domain.AdminUserPage{
		Users: []domain.AdminUserRecord{record}, Page: 1, Limit: 50, Total: 1,
	}}
	service := NewAdminService(repo, repo)
	page, err := service.ListUsers(context.Background(), adminActor(), domain.AdminUserQuery{})
	if err != nil {
		t.Fatal(err)
	}
	if page.Users[0].User.Email != "student@example.com" || page.Users[0].User.Phone == "" {
		t.Fatalf("admin directory must stay unchanged: %#v", page.Users[0].User)
	}
}
