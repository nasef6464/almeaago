package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

func TestPlatformAdminCanManageSchoolStudentsWithoutDirectorDelegation(t *testing.T) {
	const school = "00000000-0000-0000-0000-000000000101"
	const student = "00000000-0000-0000-0000-000000000102"
	const class = "00000000-0000-0000-0000-000000000103"
	ctx := context.Background()
	repo := &repositoryMock{}
	service := NewService(repo, repo)
	admin := actor("admin-1", identity.RoleAdmin)
	if _, err := service.DirectorStudents(ctx, admin, school, org.DirectorStudentQuery{}); err != nil {
		t.Errorf("admin list: %v", err)
	}
	if _, err := service.DirectorMoveStudent(ctx, admin, school, student, class); err != nil {
		t.Errorf("admin move: %v", err)
	}
	phone := "0500000000"
	if _, err := service.DirectorUpdateStudentBasic(ctx, admin, school, student, org.DirectorStudentBasicPatch{Phone: &phone}); err != nil {
		t.Errorf("admin update: %v", err)
	}
	if _, err := service.DirectorSetStudentActive(ctx, admin, school, student, false); err != nil {
		t.Errorf("admin suspend: %v", err)
	}

	for _, role := range []identity.Role{identity.RoleTeacher, identity.RoleSupervisor, identity.RoleStudent, identity.RoleSchoolAdmin} {
		other := actor("other-1", role)
		if _, err := service.DirectorStudents(ctx, other, school, org.DirectorStudentQuery{}); !errors.Is(err, ErrForbidden) {
			t.Errorf("%s list: %v", role, err)
		}
		if _, err := service.DirectorMoveStudent(ctx, other, school, student, class); !errors.Is(err, ErrForbidden) {
			t.Errorf("%s move: %v", role, err)
		}
		if _, err := service.DirectorUpdateStudentBasic(ctx, other, school, student, org.DirectorStudentBasicPatch{Phone: &phone}); !errors.Is(err, ErrForbidden) {
			t.Errorf("%s update: %v", role, err)
		}
		if _, err := service.DirectorSetStudentActive(ctx, other, school, student, false); !errors.Is(err, ErrForbidden) {
			t.Errorf("%s suspend: %v", role, err)
		}
	}
}
