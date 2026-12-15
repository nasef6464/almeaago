package postgres

import (
	"strings"
	"testing"

	"github.com/nasef6464/almeaago/internal/identity/domain"
)

// D2 regression: a teacher must only reach students in classes of an active
// teaching assignment, never every member of a shared school or class.
func TestBuildAdminUserWhereTeacherScopedToAssignedStudents(t *testing.T) {
	where, _ := BuildAdminUserWhere(domain.AdminUserQuery{
		ActorUserID: "00000000-0000-0000-0000-000000000001",
		ActorRoles:  []domain.Role{domain.RoleTeacher},
	})
	for _, fragment := range []string{
		"teaching_assignments",
		"ta.teacher_id",
		"ta.status = 'active'",
		"role = 'student'",
	} {
		if !strings.Contains(where, fragment) {
			t.Fatalf("teacher scope missing %q in %q", fragment, where)
		}
	}
	for _, forbidden := range []string{
		"school_memberships actor_sm",
		"class_memberships actor_cm",
	} {
		if strings.Contains(where, forbidden) {
			t.Fatalf("teacher scope must not keep legacy membership scope %q in %q", forbidden, where)
		}
	}
}

// D2 regression: a supervisor must only reach students inside an active
// supervisor scope (whole school or a single class).
func TestBuildAdminUserWhereSupervisorScopedToSupervisorScope(t *testing.T) {
	where, _ := BuildAdminUserWhere(domain.AdminUserQuery{
		ActorUserID: "00000000-0000-0000-0000-000000000001",
		ActorRoles:  []domain.Role{domain.RoleSupervisor},
	})
	for _, fragment := range []string{
		"school_supervisor_scopes",
		"scope_type = 'school'",
		"scope_type = 'class'",
		"role = 'student'",
	} {
		if !strings.Contains(where, fragment) {
			t.Fatalf("supervisor scope missing %q in %q", fragment, where)
		}
	}
	if strings.Contains(where, "school_memberships actor_sm") {
		t.Fatalf("supervisor scope must not keep legacy membership scope in %q", where)
	}
}

// D2 regression: non-admin search must not act as an email lookup oracle.
func TestBuildAdminUserWhereNonAdminSearchByNameOnly(t *testing.T) {
	where, _ := BuildAdminUserWhere(domain.AdminUserQuery{
		ActorUserID: "00000000-0000-0000-0000-000000000001",
		ActorRoles:  []domain.Role{domain.RoleTeacher},
		Search:      "someone@example.com",
	})
	if strings.Contains(where, "lower(u.email)") {
		t.Fatalf("non-admin search must not match email in %q", where)
	}
	if !strings.Contains(where, "lower(u.name)") {
		t.Fatalf("non-admin search should still match name in %q", where)
	}
}
