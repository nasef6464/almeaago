package application

import (
	"context"
	"strings"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// Noor rows without a password must not invent one in the browser. The
// application generates it server-side, binds the row to a stable operation
// identity, and never accepts a client-supplied password in generated mode.
func TestDirectorAddStudentGeneratedPasswordIsServerSideAndBoundToOperation(t *testing.T) {
	repo := &repositoryMock{permissionAllowed: true}
	svc := NewService(repo)
	actor := identity.User{ID: "director-1", Roles: []identity.Role{identity.RoleSchoolAdmin}, Status: "active"}
	input := org.DirectorStudentCreate{
		Name:         "طالب نور",
		Email:        "noor-student@example.invalid",
		ClassID:      "00000000-0000-0000-0000-000000000201",
		OperationID:  "018f0000-0000-7000-b000-0000000000bb",
		PasswordMode: org.PasswordModeGenerated,
	}
	if _, err := svc.DirectorAddStudent(context.Background(), actor, "00000000-0000-0000-0000-000000000101", input); err != nil {
		t.Fatal(err)
	}
	if repo.lastDirectorStudent.OperationID != input.OperationID {
		t.Fatalf("operation identity not forwarded: %+v", repo.lastDirectorStudent)
	}
	if !strings.HasPrefix(repo.lastDirectorStudent.Password, "Noor-") || len(repo.lastDirectorStudent.Password) < 20 {
		t.Fatalf("server-generated password shape unexpected: %q", repo.lastDirectorStudent.Password)
	}
	if !identity.ValidPassword(repo.lastDirectorStudent.Password) {
		t.Fatal("generated password must satisfy the account password policy")
	}
	// Generated mode with a client password, or without a stable operation
	// identity, is rejected before persistence: either would make an
	// uncertain retry unresolvable without exposing or duplicating.
	for name, bad := range map[string]org.DirectorStudentCreate{
		"client password in generated mode": {Name: input.Name, Email: input.Email, ClassID: input.ClassID, OperationID: input.OperationID, PasswordMode: org.PasswordModeGenerated, Password: "ClientPass123"},
		"generated without operation":       {Name: input.Name, Email: input.Email, ClassID: input.ClassID, PasswordMode: org.PasswordModeGenerated},
		"provided without operation":        {Name: input.Name, Email: input.Email, ClassID: input.ClassID, PasswordMode: org.PasswordModeProvided, Password: "ClientPass123"},
		"unknown mode":                      {Name: input.Name, Email: input.Email, ClassID: input.ClassID, OperationID: input.OperationID, PasswordMode: "invented", Password: "ClientPass123"},
	} {
		if _, err := svc.DirectorAddStudent(context.Background(), actor, "00000000-0000-0000-0000-000000000101", bad); err == nil {
			t.Errorf("%s: expected rejection", name)
		}
	}
}

// Ack means "the credentials file was downloaded and I confirmed saving
// it", never "the issuing response arrived". Without that explicit
// confirmation the ack is rejected before persistence.
func TestAckGeneratedPasswordRequiresCredentialFileConfirmation(t *testing.T) {
	repo := &repositoryMock{permissionAllowed: true}
	svc := NewService(repo)
	actor := identity.User{ID: "director-1", Roles: []identity.Role{identity.RoleSchoolAdmin}, Status: "active"}
	schoolID := "00000000-0000-0000-0000-000000000101"
	studentID := "00000000-0000-0000-0000-000000000301"
	operationID := "018f0000-0000-7000-b000-0000000000cc"
	if _, err := svc.DirectorAckGeneratedStudentPassword(
		context.Background(), actor, schoolID, studentID, operationID, false,
	); err == nil {
		t.Fatal("ack without credential-file confirmation must be rejected")
	}
	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}, Status: "active"}
	if _, err := svc.AdminAckGeneratedStudentPassword(
		context.Background(), admin, schoolID, studentID, operationID, false,
	); err == nil {
		t.Fatal("admin ack without credential-file confirmation must be rejected")
	}
	state, err := svc.DirectorAckGeneratedStudentPassword(
		context.Background(), actor, schoolID, studentID, operationID, true,
	)
	if err != nil || state != org.CredentialGeneratedDelivered {
		t.Fatalf("confirmed ack state=%q err=%v", state, err)
	}
}
