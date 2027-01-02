package application

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/nasef6464/almeaago/internal/identity/domain"
	"github.com/nasef6464/almeaago/internal/platform/mediapolicy"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

var ErrIdentityConflict = errors.New("identity value already in use or would remove final login identity")

type AccountRepository interface {
	UpdateSelfProfile(
		ctx context.Context,
		userID string,
		input domain.SelfProfileUpdate,
	) (domain.User, error)
	UpdateSelfIdentity(
		ctx context.Context,
		userID string,
		input domain.SelfIdentityUpdate,
	) (domain.User, error)
}

type PasswordChangeRepository interface {
	ChangeOwnPassword(
		ctx context.Context,
		userID string,
		expectedPasswordHash string,
		passwordHash string,
		currentSessionID string,
		changedAt time.Time,
	) error
}

type AccountService struct {
	repo AccountRepository
}

func NewAccountService(repo AccountRepository) *AccountService {
	return &AccountService{repo: repo}
}

func (s *AccountService) UpdateProfile(
	ctx context.Context,
	actor domain.User,
	input domain.SelfProfileUpdate,
) (domain.User, error) {
	if actor.ID == "" {
		return domain.User{}, ErrUnauthenticated
	}
	if input.Name == nil && input.AvatarURL == nil && input.AcademicStage == nil && input.ClassNumber == nil && input.SchoolName == nil {
		return domain.User{}, ErrInvalidInput
	}

	if input.Name != nil {
		value := strings.TrimSpace(*input.Name)
		if len(value) < 2 || len(value) > 120 {
			return domain.User{}, ErrInvalidInput
		}
		input.Name = &value
	}
	if input.AvatarURL != nil {
		value := strings.TrimSpace(*input.AvatarURL)
		if len(value) > 2000 || !mediapolicy.Validate(mediapolicy.Avatar, value) {
			return domain.User{}, ErrInvalidInput
		}
		input.AvatarURL = &value
	}
	if input.AcademicStage != nil {
		value := strings.TrimSpace(*input.AcademicStage)
		switch value {
		case "", "high_school", "middle_school", "university":
		default:
			return domain.User{}, ErrInvalidInput
		}
		input.AcademicStage = &value
	}
	if input.ClassNumber != nil {
		value := strings.TrimSpace(*input.ClassNumber)
		switch value {
		case "", "grade_1", "grade_2", "grade_3":
		default:
			return domain.User{}, ErrInvalidInput
		}
		input.ClassNumber = &value
	}
	if input.SchoolName != nil {
		value := strings.TrimSpace(*input.SchoolName)
		if len([]rune(value)) > 200 {
			return domain.User{}, ErrInvalidInput
		}
		input.SchoolName = &value
	}

	user, err := s.repo.UpdateSelfProfile(ctx, actor.ID, input)
	if errors.Is(err, domain.ErrNotFound) {
		return domain.User{}, ErrUnauthenticated
	}
	return user, err
}

func (s *AccountService) ChangePassword(
	ctx context.Context,
	auth Authenticated,
	currentPassword string,
	newPassword string,
) error {
	if auth.User.ID == "" {
		return ErrUnauthenticated
	}
	if auth.User.PasswordHash == "" {
		return ErrPasswordUnavailable
	}
	if currentPassword == "" || !security.VerifyPassword(auth.User.PasswordHash, currentPassword) {
		return ErrInvalidCredentials
	}
	if !domain.ValidPassword(newPassword) {
		return ErrInvalidInput
	}
	pwRepo, ok := s.repo.(PasswordChangeRepository)
	if !ok {
		return ErrProviderUnavailable
	}
	hash, err := security.HashPassword(newPassword)
	if err != nil {
		return err
	}
	err = pwRepo.ChangeOwnPassword(ctx, auth.User.ID, auth.User.PasswordHash, hash, auth.Session.ID, time.Now().UTC())
	if errors.Is(err, domain.ErrNotFound) || errors.Is(err, domain.ErrAccountDisabled) {
		return ErrUnauthenticated
	}
	if errors.Is(err, domain.ErrCredentialChanged) {
		return ErrInvalidCredentials
	}
	return err
}

func (s *AccountService) UpdateIdentity(
	ctx context.Context,
	actor domain.User,
	input domain.SelfIdentityUpdate,
) (domain.User, error) {
	if actor.ID == "" {
		return domain.User{}, ErrUnauthenticated
	}
	if !input.NationalIDSet && !input.PhoneSet {
		return domain.User{}, ErrInvalidInput
	}

	if input.NationalIDSet && input.NationalID != nil {
		value := strings.TrimSpace(*input.NationalID)
		if !nationalIDPattern.MatchString(value) {
			return domain.User{}, ErrInvalidInput
		}
		input.NationalID = &value
	}

	if input.PhoneSet && input.Phone != nil {
		value, ok := domain.NormalizeSaudiPhone(*input.Phone)
		if !ok {
			return domain.User{}, ErrInvalidInput
		}
		input.Phone = &value
	}

	user, err := s.repo.UpdateSelfIdentity(ctx, actor.ID, input)
	if errors.Is(err, domain.ErrConflict) {
		return domain.User{}, ErrIdentityConflict
	}
	if errors.Is(err, domain.ErrNotFound) {
		return domain.User{}, ErrUnauthenticated
	}
	return user, err
}
