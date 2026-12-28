package application

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

func TestSchoolContextsRequiresActorAndDelegates(t *testing.T) {
	repo := &repositoryMock{contexts: []org.SchoolContext{{SchoolID: "school-1"}}}
	service := NewService(repo)

	if _, err := service.SchoolContexts(context.Background(), identity.User{}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden for a blank actor, got %v", err)
	}
	contexts, err := service.SchoolContexts(context.Background(), actor("teacher-1", identity.RoleTeacher))
	if err != nil {
		t.Fatal(err)
	}
	if len(contexts) != 1 || contexts[0].SchoolID != "school-1" {
		t.Fatalf("unexpected contexts %#v", contexts)
	}
}

func TestParentAuthoritiesNormalizesIDsAndRejectsOversizedBatches(t *testing.T) {
	service := NewService(&repositoryMock{})

	authorities, err := service.ParentAuthorities(context.Background(), []string{" parent-1 ", "", "parent-2", "parent-1", "   "})
	if err != nil {
		t.Fatal(err)
	}
	if len(authorities) != 2 {
		t.Fatalf("expected two unique normalized parent IDs, got %#v", authorities)
	}
	for _, id := range []string{"parent-1", "parent-2"} {
		if _, exists := authorities[id]; !exists {
			t.Fatalf("expected normalized parent ID %q in %#v", id, authorities)
		}
	}

	batch := make([]string, 0, 501)
	for index := 0; index < 500; index++ {
		batch = append(batch, fmt.Sprintf("parent-%03d", index))
	}
	if _, err := service.ParentAuthorities(context.Background(), batch); err != nil {
		t.Fatalf("expected the 500-ID boundary to be accepted, got %v", err)
	}
	if _, err := service.ParentAuthorities(context.Background(), append(batch, "parent-extra")); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected the 501-ID batch to be invalid, got %v", err)
	}
}

func TestSchoolByIDRequiresReadRoleAndSchoolAccess(t *testing.T) {
	admin := actor("admin-1", identity.RoleAdmin)

	service := NewService(&repositoryMock{})
	if _, err := service.SchoolByID(context.Background(), actor("parent-1", identity.RoleParent), "school-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden for a parent reader, got %v", err)
	}
	if _, err := service.SchoolByID(context.Background(), admin, "   "); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input for a blank school ID, got %v", err)
	}
	if _, err := service.SchoolByID(context.Background(), admin, "school-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden without school access, got %v", err)
	}

	repo := &repositoryMock{accessAllowed: true}
	school, err := NewService(repo).SchoolByID(context.Background(), admin, " school-1 ")
	if err != nil {
		t.Fatal(err)
	}
	if school.ID != "school-1" {
		t.Fatalf("expected the trimmed school ID to be read, got %#v", school)
	}
}

func TestArchiveSchoolRequiresSchoolManagement(t *testing.T) {
	repo := &repositoryMock{}
	service := NewService(repo)

	if _, err := service.ArchiveSchool(context.Background(), actor("teacher-1", identity.RoleTeacher), "school-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden for a teacher, got %v", err)
	}
	if _, err := service.ArchiveSchool(context.Background(), actor("supervisor-1", identity.RoleSupervisor), "school-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden without school-wide scope, got %v", err)
	}
	if _, err := service.ArchiveSchool(context.Background(), actor("admin-1", identity.RoleAdmin), "   "); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input for a blank school ID, got %v", err)
	}

	repo.manageAllowed = true
	if _, err := service.ArchiveSchool(context.Background(), actor("supervisor-1", identity.RoleSupervisor), "school-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("school scope must not grant school archive: %v", err)
	}
	school, err := service.ArchiveSchool(context.Background(), actor("admin-1", identity.RoleAdmin), " school-1 ")
	if err != nil {
		t.Fatal(err)
	}
	if school.ID != "school-1" || school.Status != org.SchoolStatusArchived {
		t.Fatalf("unexpected archived school %#v", school)
	}
}

func TestListClassesRequiresReadAccessAndNormalizesQuery(t *testing.T) {
	admin := actor("admin-1", identity.RoleAdmin)
	service := NewService(&repositoryMock{})
	if _, err := service.ListClasses(context.Background(), actor("parent-1", identity.RoleParent), "school-1", org.ClassListQuery{}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden for a parent reader, got %v", err)
	}
	if _, err := service.ListClasses(context.Background(), admin, "   ", org.ClassListQuery{}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input for a blank school ID, got %v", err)
	}
	if _, err := service.ListClasses(context.Background(), admin, "school-1", org.ClassListQuery{}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden without school access, got %v", err)
	}

	repo := &repositoryMock{accessAllowed: true}
	service = NewService(repo)
	invalidStatus := org.ClassStatus("paused")
	if _, err := service.ListClasses(context.Background(), admin, "school-1", org.ClassListQuery{Status: &invalidStatus}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid class status to be rejected, got %v", err)
	}
	if _, err := service.ListClasses(context.Background(), admin, "school-1", org.ClassListQuery{Search: strings.Repeat("x", 121)}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected long search to be rejected, got %v", err)
	}

	page, err := service.ListClasses(context.Background(), admin, " school-1 ", org.ClassListQuery{Page: 0, Limit: 500, Search: "  math  "})
	if err != nil {
		t.Fatal(err)
	}
	if page.Page != 1 || page.Limit != 100 {
		t.Fatalf("unexpected class pagination %#v", page)
	}
	if repo.lastClassQuery.Search != "math" || repo.lastClassQuery.Page != 1 || repo.lastClassQuery.Limit != 100 {
		t.Fatalf("expected normalized class query, got %#v", repo.lastClassQuery)
	}
}

func TestArchiveClassRequiresClassManagement(t *testing.T) {
	repo := &repositoryMock{}
	service := NewService(repo)
	director := actor("director-1", identity.RoleSchoolAdmin)

	if _, err := service.ArchiveClass(context.Background(), director, "school-1", "class-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden without class permission, got %v", err)
	}
	if _, err := service.ArchiveClass(context.Background(), actor("supervisor-1", identity.RoleSupervisor), "school-1", "class-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden without school-wide scope, got %v", err)
	}
	if _, err := service.ArchiveClass(context.Background(), actor("teacher-1", identity.RoleTeacher), "school-1", "class-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden for a teacher, got %v", err)
	}
	if _, err := service.ArchiveClass(context.Background(), director, "school-1", "   "); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input for a blank class ID, got %v", err)
	}

	repo.manageAllowed = true
	if _, err := service.ArchiveClass(context.Background(), actor("supervisor-1", identity.RoleSupervisor), "school-1", "class-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("school scope must not grant class archive: %v", err)
	}
	class, err := service.ArchiveClass(context.Background(), actor("admin-1", identity.RoleAdmin), "school-1", "class-1")
	if err != nil {
		t.Fatal(err)
	}
	if class.ID != "class-1" || class.Status != org.ClassStatusArchived {
		t.Fatalf("unexpected archived class %#v", class)
	}

	repo.permissionAllowed = true
	if _, err := service.ArchiveClass(context.Background(), director, "school-1", "class-1"); err != nil {
		t.Fatalf("expected a permitted school admin to archive the class, got %v", err)
	}
}

func TestAdminAddStudentValidatesInputAndRequiresClassManagement(t *testing.T) {
	repo := &repositoryMock{}
	service := NewService(repo)
	admin := actor("admin-1", identity.RoleAdmin)
	valid := org.DirectorStudentCreate{
		Name:     "  Student One  ",
		Email:    " Student@Example.com ",
		Password: "TrainerPass1",
		ClassID:  " class-1 ",
	}

	invalidInputs := []struct {
		name  string
		input org.DirectorStudentCreate
	}{
		{name: "short name", input: org.DirectorStudentCreate{Name: "S", Email: valid.Email, Password: valid.Password, ClassID: valid.ClassID}},
		{name: "invalid email", input: org.DirectorStudentCreate{Name: valid.Name, Email: "not-an-email", Password: valid.Password, ClassID: valid.ClassID}},
		{name: "weak password", input: org.DirectorStudentCreate{Name: valid.Name, Email: valid.Email, Password: "short1", ClassID: valid.ClassID}},
		{name: "blank class", input: org.DirectorStudentCreate{Name: valid.Name, Email: valid.Email, Password: valid.Password, ClassID: "   "}},
	}
	for _, testCase := range invalidInputs {
		if _, err := service.AdminAddStudent(context.Background(), admin, "school-1", testCase.input); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("%s: expected invalid input, got %v", testCase.name, err)
		}
	}
	if _, err := service.AdminAddStudent(context.Background(), admin, "   ", valid); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input for a blank school ID, got %v", err)
	}
	if _, err := service.AdminAddStudent(context.Background(), actor("supervisor-1", identity.RoleSupervisor), "school-1", valid); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden without school-wide scope, got %v", err)
	}

	repo.manageAllowed = true
	if _, err := service.AdminAddStudent(context.Background(), actor("supervisor-1", identity.RoleSupervisor), "school-1", valid); !errors.Is(err, ErrForbidden) {
		t.Fatalf("scope must not implicitly grant enrollment: %v", err)
	}
	repo.permissionAllowed = true
	if _, err := service.AdminAddStudent(context.Background(), actor("director-1", identity.RoleSchoolAdmin), "school-1", valid); !errors.Is(err, ErrForbidden) {
		t.Fatalf("class permission must not grant generic admin enrollment: %v", err)
	}
	result, err := service.AdminAddStudent(context.Background(), admin, " school-1 ", valid)
	if err != nil {
		t.Fatal(err)
	}
	if result.Student.Name != "Student One" || result.Student.Email != "student@example.com" || result.Student.ClassID != "class-1" {
		t.Fatalf("expected normalized student input, got %#v", result.Student)
	}
}

func TestListAssignmentsSchoolAdminRequiresAssignPermission(t *testing.T) {
	repo := &repositoryMock{}
	service := NewService(repo)
	director := actor("director-1", identity.RoleSchoolAdmin)

	if _, err := service.ListAssignments(context.Background(), director, "school-1", org.AssignmentQuery{}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden without teacher-assign permission, got %v", err)
	}

	repo.permissionAllowed = true
	subjectID := "  subject-1  "
	page, err := service.ListAssignments(context.Background(), director, "school-1", org.AssignmentQuery{
		Page:      0,
		Limit:     500,
		TeacherID: " teacher-1 ",
		ClassID:   "  class-1  ",
		SubjectID: &subjectID,
	})
	if err != nil {
		t.Fatal(err)
	}
	if page.Page != 1 || page.Limit != 100 {
		t.Fatalf("unexpected assignment pagination %#v", page)
	}
	if repo.assignmentQuery.TeacherID != "teacher-1" || repo.assignmentQuery.ClassID != "class-1" {
		t.Fatalf("expected trimmed assignment filters, got %#v", repo.assignmentQuery)
	}
	if repo.assignmentQuery.SubjectID == nil || *repo.assignmentQuery.SubjectID != "subject-1" {
		t.Fatalf("expected trimmed assignment subject, got %#v", repo.assignmentQuery)
	}

	invalidStatus := org.AssignmentStatus("paused")
	if _, err := service.ListAssignments(context.Background(), director, "school-1", org.AssignmentQuery{Status: &invalidStatus}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid assignment status to be rejected, got %v", err)
	}
}

func TestUpsertDirectorStatusAndExplicitPermissionNormalization(t *testing.T) {
	repo := &repositoryMock{}
	service := NewService(repo)
	admin := actor("admin-1", identity.RoleAdmin)

	for _, status := range []org.MembershipStatus{org.MembershipStatusSuspended, org.MembershipStatusGraduated} {
		if _, err := service.UpsertDirector(context.Background(), admin, "school-1", UpsertDirectorInput{UserID: "director-1", Status: status}); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("status %q: expected invalid input, got %v", status, err)
		}
	}

	record, err := service.UpsertDirector(context.Background(), admin, "school-1", UpsertDirectorInput{
		UserID: "director-1",
		Status: org.MembershipStatusRevoked,
		Permissions: []string{
			" " + org.PermissionSchoolStudentsView + " ",
			"",
			org.PermissionSchoolStudentsView,
			org.PermissionSchoolOverviewView,
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if record.Membership.Status != org.MembershipStatusRevoked {
		t.Fatalf("unexpected director status %#v", record.Membership.Status)
	}
	want := []string{org.PermissionSchoolStudentsView, org.PermissionSchoolOverviewView}
	if len(record.Membership.Permissions) != len(want) {
		t.Fatalf("expected deduplicated permissions %#v, got %#v", want, record.Membership.Permissions)
	}
	for index, permission := range want {
		if record.Membership.Permissions[index] != permission {
			t.Fatalf("permission %d: expected %q, got %q", index, permission, record.Membership.Permissions[index])
		}
	}
}

func TestSchoolMetadataValidationRejectsMalformedAndOversizedPayloads(t *testing.T) {
	service := NewService(&repositoryMock{})
	admin := actor("admin-1", identity.RoleAdmin)
	oversized := json.RawMessage(`{"note":"` + strings.Repeat("x", maxMetadataBytes) + `"}`)

	for _, metadata := range []json.RawMessage{
		json.RawMessage("{not-json"),
		json.RawMessage("null"),
		json.RawMessage("[]"),
		oversized,
	} {
		if _, err := service.CreateSchool(context.Background(), admin, CreateSchoolInput{Name: "Demo", Metadata: metadata}); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("expected invalid metadata to be rejected, got %v", err)
		}
	}

	repo := &repositoryMock{}
	service = NewService(repo)
	if _, err := service.CreateSchool(context.Background(), admin, CreateSchoolInput{Name: "Demo"}); err != nil {
		t.Fatal(err)
	}
	if string(repo.createdSchool.Metadata) != "{}" {
		t.Fatalf("expected empty metadata to normalize to an empty object, got %s", repo.createdSchool.Metadata)
	}
}
