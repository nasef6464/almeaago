package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

const learnerQuestionID = "11111111-1111-4111-8111-111111111111"

func approvedQuestion(ownerType question.OwnerType, ownerID string) question.Question {
	return question.Question{
		ID:             learnerQuestionID,
		WorkflowStatus: question.WorkflowApproved,
		OwnerType:      ownerType,
		OwnerID:        ownerID,
		PathID:         "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
		SubjectID:      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
	}
}

// D6 regression: knowing an approved question ID (for example from public
// search) must not let a student or parent read the full question; this
// endpoint carries no learning context or entitlement proof.
func TestLearnerGetDeniesStudentAndParentWithoutEntitlementContext(t *testing.T) {
	for _, role := range []identity.Role{identity.RoleStudent, identity.RoleParent} {
		service := NewService(&repoStub{current: approvedQuestion(question.OwnerPlatform, "")})
		_, err := service.LearnerGet(context.Background(), actor(role), learnerQuestionID)
		if !errors.Is(err, ErrForbidden) {
			t.Fatalf("role %s: expected forbidden, got %v", role, err)
		}
	}
}

// D6 regression: school-owned and teacher-owned questions stay with their
// owners; an unrelated teacher cannot read another teacher's question.
func TestLearnerGetDeniesOtherOwnersQuestions(t *testing.T) {
	service := NewService(&repoStub{current: approvedQuestion(question.OwnerTeacher, "teacher-owner")})
	other := identity.User{ID: "teacher-other", Roles: []identity.Role{identity.RoleTeacher}}
	if _, err := service.LearnerGet(context.Background(), other, learnerQuestionID); !errors.Is(err, ErrForbidden) {
		t.Fatalf("other teacher: expected forbidden, got %v", err)
	}

	owner := identity.User{ID: "teacher-owner", Roles: []identity.Role{identity.RoleTeacher}}
	if _, err := service.LearnerGet(context.Background(), owner, learnerQuestionID); err != nil {
		t.Fatalf("owner teacher must keep access: %v", err)
	}
}

// Staff preview consumers (teacher prepared questions, supervisor tests,
// platform trainer) and admin keep reading approved platform questions.
func TestLearnerGetKeepsStaffPreviewAndAdmin(t *testing.T) {
	for _, role := range []identity.Role{
		identity.RoleAdmin, identity.RoleTeacher, identity.RoleSupervisor, identity.RoleSchoolAdmin,
	} {
		service := NewService(&repoStub{current: approvedQuestion(question.OwnerPlatform, "")})
		if _, err := service.LearnerGet(context.Background(), actor(role), learnerQuestionID); err != nil {
			t.Fatalf("role %s: staff preview must keep working: %v", role, err)
		}
	}
}
