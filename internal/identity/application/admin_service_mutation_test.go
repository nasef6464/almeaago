package application

import (
	"context"
	"errors"
	"testing"

	"github.com/nasef6464/almeaago/internal/identity/domain"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

func TestAdminUpsertHashesPasswordAndNormalizesScopes(t *testing.T) {
	repo := &adminRepoMock{}
	service := NewAdminService(repo, repo)

	_, err := service.UpsertUser(
		context.Background(),
		adminActor(),
		"Parent User",
		" PARENT@EXAMPLE.COM ",
		"Password123",
		domain.RoleParent,
		" 00000000-0000-0000-0000-000000000101 ",
		[]string{" 00000000-0000-0000-0000-000000000401 ", "00000000-0000-0000-0000-000000000401", "00000000-0000-0000-0000-000000000402"},
		[]string{" 00000000-0000-0000-0000-000000000201 ", "00000000-0000-0000-0000-000000000201", "00000000-0000-0000-0000-000000000202"},
		nil,
		nil,
	)
	if err != nil {
		t.Fatal(err)
	}
	if repo.upsertInput.Email != "parent@example.com" {
		t.Fatalf("email was not normalized: %q", repo.upsertInput.Email)
	}
	if repo.upsertInput.PasswordHash == "Password123" {
		t.Fatal("admin-created password must never reach repository in plaintext")
	}
	if !security.VerifyPassword(repo.upsertInput.PasswordHash, "Password123") {
		t.Fatal("expected password hash to verify")
	}
	if repo.upsertInput.SchoolID != "00000000-0000-0000-0000-000000000101" {
		t.Fatalf("school was not normalized: %q", repo.upsertInput.SchoolID)
	}
	if len(repo.upsertInput.ClassIDs) != 2 ||
		repo.upsertInput.ClassIDs[0] != "00000000-0000-0000-0000-000000000401" ||
		repo.upsertInput.ClassIDs[1] != "00000000-0000-0000-0000-000000000402" {
		t.Fatalf("unexpected class IDs %#v", repo.upsertInput.ClassIDs)
	}
	if len(repo.upsertInput.LinkedStudentIDs) != 2 {
		t.Fatalf("unexpected linked students %#v", repo.upsertInput.LinkedStudentIDs)
	}
}

func TestAdminUpsertDropsParentLinksForNonParent(t *testing.T) {
	repo := &adminRepoMock{}
	service := NewAdminService(repo, repo)

	_, err := service.UpsertUser(
		context.Background(),
		adminActor(),
		"Student User",
		"student@example.com",
		"Password123",
		domain.RoleStudent,
		"",
		nil,
		[]string{"00000000-0000-0000-0000-000000000201"},
		nil,
		nil,
	)
	if err != nil {
		t.Fatal(err)
	}
	if len(repo.upsertInput.LinkedStudentIDs) != 0 {
		t.Fatalf("non-parent account must not carry parent links: %#v", repo.upsertInput.LinkedStudentIDs)
	}
}

func TestAdminUpsertRejectsInvalidIdentityFields(t *testing.T) {
	service := NewAdminService(&adminRepoMock{}, &adminRepoMock{})

	_, err := service.UpsertUser(
		context.Background(),
		adminActor(),
		"x",
		"bad-email",
		"short",
		domain.Role("root"),
		"",
		nil,
		nil,
		nil,
		nil,
	)
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input, got %v", err)
	}
}

func TestAdminBulkStatusDeduplicatesIDs(t *testing.T) {
	repo := &adminRepoMock{}
	service := NewAdminService(repo, repo)

	_, err := service.BulkStatus(
		context.Background(),
		adminActor(),
		[]string{" 00000000-0000-0000-0000-000000000501 ", "00000000-0000-0000-0000-000000000501", "00000000-0000-0000-0000-000000000502", ""},
		false,
	)
	if err != nil {
		t.Fatal(err)
	}
	if len(repo.bulkIDs) != 2 ||
		repo.bulkIDs[0] != "00000000-0000-0000-0000-000000000501" ||
		repo.bulkIDs[1] != "00000000-0000-0000-0000-000000000502" {
		t.Fatalf("unexpected bulk IDs %#v", repo.bulkIDs)
	}
	if repo.bulkActive {
		t.Fatal("expected disable operation")
	}
}

func TestAdminUpdateRejectsEmptyPatchAndInvalidRole(t *testing.T) {
	service := NewAdminService(&adminRepoMock{}, &adminRepoMock{})

	if _, err := service.UpdateUser(
		context.Background(),
		adminActor(),
		"00000000-0000-0000-0000-000000000501",
		domain.AdminUpdateUserInput{},
	); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected empty patch rejection, got %v", err)
	}

	role := domain.Role("owner")
	if _, err := service.UpdateUser(
		context.Background(),
		adminActor(),
		"00000000-0000-0000-0000-000000000501",
		domain.AdminUpdateUserInput{Role: &role},
	); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid role rejection, got %v", err)
	}
}

func TestAdminUpdateAcceptsScopeOnlyPatch(t *testing.T) {
	repo := &adminRepoMock{}
	service := NewAdminService(repo, repo)
	school := " 00000000-0000-0000-0000-000000000101 "
	classes := []string{" 00000000-0000-0000-0000-000000000401 ", "00000000-0000-0000-0000-000000000401"}

	if _, err := service.UpdateUser(
		context.Background(),
		adminActor(),
		"00000000-0000-0000-0000-000000000501",
		domain.AdminUpdateUserInput{
			SchoolID: &school,
			ClassIDs: &classes,
		},
	); err != nil {
		t.Fatal(err)
	}
	if repo.updateInput.SchoolID == nil || *repo.updateInput.SchoolID != "00000000-0000-0000-0000-000000000101" {
		t.Fatalf("unexpected school scope %#v", repo.updateInput.SchoolID)
	}
	if repo.updateInput.ClassIDs == nil || len(*repo.updateInput.ClassIDs) != 1 {
		t.Fatalf("unexpected class scope %#v", repo.updateInput.ClassIDs)
	}
}

func TestAdminUpsertNormalizesManagedTrainerScope(t *testing.T) {
	repo := &adminRepoMock{}
	service := NewAdminService(repo, repo)

	_, err := service.UpsertUser(
		context.Background(),
		adminActor(),
		"Trainer User",
		"trainer@example.com",
		"Password123",
		domain.RoleTeacher,
		"",
		nil,
		nil,
		&[]string{" 00000000-0000-0000-0000-000000000601 ", "00000000-0000-0000-0000-000000000601", "00000000-0000-0000-0000-000000000602"},
		&[]string{" 00000000-0000-0000-0000-000000000701 ", "00000000-0000-0000-0000-000000000701"},
	)
	if err != nil {
		t.Fatal(err)
	}
	if repo.upsertInput.ManagedPathIDs == nil ||
		len(*repo.upsertInput.ManagedPathIDs) != 2 ||
		(*repo.upsertInput.ManagedPathIDs)[0] != "00000000-0000-0000-0000-000000000601" ||
		(*repo.upsertInput.ManagedPathIDs)[1] != "00000000-0000-0000-0000-000000000602" {
		t.Fatalf("unexpected managed paths %#v", repo.upsertInput.ManagedPathIDs)
	}
	if repo.upsertInput.ManagedSubjectIDs == nil ||
		len(*repo.upsertInput.ManagedSubjectIDs) != 1 ||
		(*repo.upsertInput.ManagedSubjectIDs)[0] != "00000000-0000-0000-0000-000000000701" {
		t.Fatalf("unexpected managed subjects %#v", repo.upsertInput.ManagedSubjectIDs)
	}
}

func TestAdminUpdateAcceptsManagedScopeOnlyPatch(t *testing.T) {
	repo := &adminRepoMock{}
	service := NewAdminService(repo, repo)
	paths := []string{" 00000000-0000-0000-0000-000000000601 ", "00000000-0000-0000-0000-000000000601"}
	subjects := []string{" 00000000-0000-0000-0000-000000000701 "}

	_, err := service.UpdateUser(
		context.Background(),
		adminActor(),
		"00000000-0000-0000-0000-000000000501",
		domain.AdminUpdateUserInput{
			ManagedPathIDs:    &paths,
			ManagedSubjectIDs: &subjects,
		},
	)
	if err != nil {
		t.Fatal(err)
	}
	if repo.updateInput.ManagedPathIDs == nil ||
		len(*repo.updateInput.ManagedPathIDs) != 1 ||
		(*repo.updateInput.ManagedPathIDs)[0] != "00000000-0000-0000-0000-000000000601" {
		t.Fatalf("unexpected managed paths %#v", repo.updateInput.ManagedPathIDs)
	}
	if repo.updateInput.ManagedSubjectIDs == nil ||
		len(*repo.updateInput.ManagedSubjectIDs) != 1 ||
		(*repo.updateInput.ManagedSubjectIDs)[0] != "00000000-0000-0000-0000-000000000701" {
		t.Fatalf("unexpected managed subjects %#v", repo.updateInput.ManagedSubjectIDs)
	}
}

func TestAdminUpsertPreservesOmittedManagedTrainerScope(t *testing.T) {
	repo := &adminRepoMock{}
	service := NewAdminService(repo, repo)

	_, err := service.UpsertUser(
		context.Background(),
		adminActor(),
		"Trainer User",
		"trainer@example.com",
		"Password123",
		domain.RoleTeacher,
		"",
		nil,
		nil,
		nil,
		nil,
	)
	if err != nil {
		t.Fatal(err)
	}
	if repo.upsertInput.ManagedPathIDs != nil || repo.upsertInput.ManagedSubjectIDs != nil {
		t.Fatalf("omitted compatibility scope must remain omitted: %#v %#v", repo.upsertInput.ManagedPathIDs, repo.upsertInput.ManagedSubjectIDs)
	}
}

func TestAdminUpsertRejectsManagedScopeForNonTeacher(t *testing.T) {
	repo := &adminRepoMock{}
	service := NewAdminService(repo, repo)
	paths := []string{"00000000-0000-0000-0000-000000000601"}

	_, err := service.UpsertUser(
		context.Background(),
		adminActor(),
		"Student User",
		"student2@example.com",
		"Password123",
		domain.RoleStudent,
		"",
		nil,
		nil,
		&paths,
		nil,
	)
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected non-teacher managed scope rejection, got %v", err)
	}
}

func TestAdminRejectsMalformedUUIDsAsInvalidInput(t *testing.T) {
	service := NewAdminService(&adminRepoMock{}, &adminRepoMock{})
	actor := adminActor()

	if _, err := service.UpdateUser(context.Background(), actor, "not-a-uuid", domain.AdminUpdateUserInput{}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("update target: expected invalid input, got %v", err)
	}
	if err := service.DeleteUser(context.Background(), actor, "not-a-uuid"); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("delete target: expected invalid input, got %v", err)
	}
	if _, err := service.BulkStatus(context.Background(), actor, []string{"not-a-uuid"}, false); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("bulk ids: expected invalid input, got %v", err)
	}
	if _, err := service.UpsertUser(
		context.Background(), actor, "Parent User", "parent2@example.com", "Password123",
		domain.RoleParent, "not-a-uuid", nil, nil, nil, nil,
	); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("upsert school: expected invalid input, got %v", err)
	}
}
