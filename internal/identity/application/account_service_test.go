package application

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/nasef6464/almeaago/internal/identity/domain"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

type accountRepoMock struct {
	profileInput  domain.SelfProfileUpdate
	identityInput domain.SelfIdentityUpdate
	changedUserID string
	changedHash   string
	keptSessionID string
	passwordCalls int
	err           error
}

func (m *accountRepoMock) UpdateSelfProfile(
	_ context.Context,
	userID string,
	input domain.SelfProfileUpdate,
) (domain.User, error) {
	m.profileInput = input
	if m.err != nil {
		return domain.User{}, m.err
	}
	return domain.User{
		ID:            userID,
		Name:          deref(input.Name),
		AcademicStage: deref(input.AcademicStage),
		ClassNumber:   deref(input.ClassNumber),
		SchoolName:    deref(input.SchoolName),
		Status:        "active",
	}, nil
}

func (m *accountRepoMock) ChangeOwnPassword(
	_ context.Context,
	userID string,
	_ string,
	passwordHash string,
	currentSessionID string,
	_ time.Time,
) error {
	m.passwordCalls++
	m.changedUserID = userID
	m.changedHash = passwordHash
	m.keptSessionID = currentSessionID
	return m.err
}

func (m *accountRepoMock) UpdateSelfIdentity(
	_ context.Context,
	userID string,
	input domain.SelfIdentityUpdate,
) (domain.User, error) {
	m.identityInput = input
	if m.err != nil {
		return domain.User{}, m.err
	}
	user := domain.User{ID: userID, Status: "active"}
	if input.NationalID != nil {
		user.NationalID = *input.NationalID
	}
	if input.Phone != nil {
		user.Phone = *input.Phone
	}
	return user, nil
}

func deref(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

func TestUpdateProfileTrimsFields(t *testing.T) {
	repo := &accountRepoMock{}
	service := NewAccountService(repo)
	name := "  طالب جديد  "
	avatar := "  https://cdn.example/avatar.webp  "

	_, err := service.UpdateProfile(
		context.Background(),
		domain.User{ID: "user-1"},
		domain.SelfProfileUpdate{Name: &name, AvatarURL: &avatar},
	)
	if err != nil {
		t.Fatal(err)
	}
	if got := deref(repo.profileInput.Name); got != "طالب جديد" {
		t.Fatalf("unexpected trimmed name %q", got)
	}
	if got := deref(repo.profileInput.AvatarURL); got != "https://cdn.example/avatar.webp" {
		t.Fatalf("unexpected avatar %q", got)
	}
}

func TestUpdateProfileRejectsLargeInlineAvatar(t *testing.T) {
	repo := &accountRepoMock{}
	service := NewAccountService(repo)
	avatar := strings.Repeat("x", 2001)

	_, err := service.UpdateProfile(
		context.Background(),
		domain.User{ID: "user-1"},
		domain.SelfProfileUpdate{AvatarURL: &avatar},
	)
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input, got %v", err)
	}
}

func TestUpdateIdentityCanonicalizesPhone(t *testing.T) {
	repo := &accountRepoMock{}
	service := NewAccountService(repo)
	phone := "050 123 4567"
	nationalID := "1234567890"

	_, err := service.UpdateIdentity(
		context.Background(),
		domain.User{ID: "user-1"},
		domain.SelfIdentityUpdate{
			NationalIDSet: true,
			NationalID:    &nationalID,
			PhoneSet:      true,
			Phone:         &phone,
		},
	)
	if err != nil {
		t.Fatal(err)
	}
	if got := deref(repo.identityInput.Phone); got != "966501234567" {
		t.Fatalf("unexpected canonical phone %q", got)
	}
	if got := deref(repo.identityInput.NationalID); got != "1234567890" {
		t.Fatalf("unexpected national ID %q", got)
	}
}

func TestUpdateIdentityRejectsInvalidNationalID(t *testing.T) {
	service := NewAccountService(&accountRepoMock{})
	value := "3234567890"

	_, err := service.UpdateIdentity(
		context.Background(),
		domain.User{ID: "user-1"},
		domain.SelfIdentityUpdate{NationalIDSet: true, NationalID: &value},
	)
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input, got %v", err)
	}
}

func TestUpdateIdentityMapsRepositoryConflict(t *testing.T) {
	repo := &accountRepoMock{err: domain.ErrConflict}
	service := NewAccountService(repo)
	value := "1234567890"

	_, err := service.UpdateIdentity(
		context.Background(),
		domain.User{ID: "user-1"},
		domain.SelfIdentityUpdate{NationalIDSet: true, NationalID: &value},
	)
	if !errors.Is(err, ErrIdentityConflict) {
		t.Fatalf("expected identity conflict, got %v", err)
	}
}

func TestUpdateProfileValidatesAndTrimsAcademicMetadata(t *testing.T) {
	repo := &accountRepoMock{}
	service := NewAccountService(repo)
	stage := "high_school"
	classNum := "grade_2"
	school := "  ثانوية الفيصلية بالرياض  "

	user, err := service.UpdateProfile(
		context.Background(),
		domain.User{ID: "user-1"},
		domain.SelfProfileUpdate{
			AcademicStage: &stage,
			ClassNumber:   &classNum,
			SchoolName:    &school,
		},
	)
	if err != nil {
		t.Fatal(err)
	}
	if user.AcademicStage != "high_school" || user.ClassNumber != "grade_2" || user.SchoolName != "ثانوية الفيصلية بالرياض" {
		t.Fatalf("unexpected academic metadata: %+v", user)
	}

	badStage := "elementary"
	if _, err := service.UpdateProfile(context.Background(), domain.User{ID: "user-1"}, domain.SelfProfileUpdate{AcademicStage: &badStage}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for invalid academicStage, got %v", err)
	}
}

func TestChangePasswordVerifiesCurrentAndRejectsWeak(t *testing.T) {
	oldHash, err := security.HashPassword("OldPass123!")
	if err != nil {
		t.Fatal(err)
	}
	repo := &accountRepoMock{}
	service := NewAccountService(repo)
	auth := Authenticated{
		User:    domain.User{ID: "user-1", PasswordHash: oldHash},
		Session: domain.Session{ID: "sess-1"},
	}

	if err := service.ChangePassword(context.Background(), auth, "WrongPass1!", "NewPass123!"); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("expected ErrInvalidCredentials for wrong current password, got %v", err)
	}
	if err := service.ChangePassword(context.Background(), auth, "OldPass123!", "weak"); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for weak password, got %v", err)
	}
	if err := service.ChangePassword(context.Background(), Authenticated{User: domain.User{ID: "user-1"}}, "OldPass123!", "NewPass123!"); !errors.Is(err, ErrPasswordUnavailable) {
		t.Fatalf("expected ErrPasswordUnavailable for passwordless user, got %v", err)
	}
	if repo.passwordCalls != 0 {
		t.Fatalf("expected 0 repo calls on failed validations, got %d", repo.passwordCalls)
	}

	if err := service.ChangePassword(context.Background(), auth, "OldPass123!", "NewPass123!"); err != nil {
		t.Fatalf("expected ChangePassword success, got %v", err)
	}
	if repo.passwordCalls != 1 || repo.changedUserID != "user-1" || repo.keptSessionID != "sess-1" || !security.VerifyPassword(repo.changedHash, "NewPass123!") {
		t.Fatalf("unexpected password change persistence: %+v", repo)
	}
}
