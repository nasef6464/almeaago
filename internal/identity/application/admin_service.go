package application

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/nasef6464/almeaago/internal/identity/domain"
	"github.com/nasef6464/almeaago/internal/platform/mediapolicy"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

var (
	ErrForbidden             = errors.New("forbidden")
	ErrUnsupportedAdminScope = errors.New("unsupported admin scope")
)

// adminUUIDPattern is the canonical UUID shape every admin identifier must
// have before it reaches a PostgreSQL uuid cast; anything else is a 400
// (ErrInvalidInput), never a 500.
var adminUUIDPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func validAdminUUID(value string) bool {
	return adminUUIDPattern.MatchString(strings.TrimSpace(value))
}

func validAdminUUIDs(values []string) bool {
	for _, value := range values {
		if !validAdminUUID(value) {
			return false
		}
	}
	return true
}

type AdminRepository interface {
	AdminSummary(ctx context.Context) (domain.AdminUserSummary, error)
	AdminUpsertUser(ctx context.Context, actorID string, input domain.AdminUpsertUserInput) (domain.AdminUserRecord, error)
	AdminUpdateUser(ctx context.Context, actorID, targetID string, input domain.AdminUpdateUserInput) (domain.AdminUserRecord, error)
	AdminBulkStatus(ctx context.Context, actorID string, userIDs []string, active bool) ([]domain.AdminBulkStatusResult, error)
	AdminDeleteUser(ctx context.Context, actorID, targetID string) error
}

type AdminDirectory interface {
	AdminListUsers(ctx context.Context, query domain.AdminUserQuery) (domain.AdminUserPage, error)
}

type AdminService struct {
	repo      AdminRepository
	directory AdminDirectory
}

func NewAdminService(repo AdminRepository, directory AdminDirectory) *AdminService {
	return &AdminService{
		repo:      repo,
		directory: directory,
	}
}

func (s *AdminService) ListUsers(
	ctx context.Context,
	actor domain.User,
	query domain.AdminUserQuery,
) (domain.AdminUserPage, error) {
	if !actor.HasRole(domain.RoleAdmin) &&
		!actor.HasRole(domain.RoleSupervisor) &&
		!actor.HasRole(domain.RoleTeacher) {
		return domain.AdminUserPage{}, ErrForbidden
	}

	query.Page = clampPage(query.Page)
	query.Limit = clampLimit(query.Limit)
	query.Search = strings.TrimSpace(query.Search)
	if len(query.Search) > 120 {
		return domain.AdminUserPage{}, ErrInvalidInput
	}
	if query.Role != nil && !domain.ValidRole(*query.Role) {
		return domain.AdminUserPage{}, ErrInvalidInput
	}
	query.ActorUserID = actor.ID
	query.ActorRoles = append([]domain.Role(nil), actor.Roles...)
	if s.directory == nil {
		return domain.AdminUserPage{}, errors.New("admin user directory is unavailable")
	}
	return s.directory.AdminListUsers(ctx, query)
}

func (s *AdminService) Summary(
	ctx context.Context,
	actor domain.User,
) (domain.AdminUserSummary, error) {
	if !actor.HasRole(domain.RoleAdmin) {
		return domain.AdminUserSummary{}, ErrForbidden
	}
	return s.repo.AdminSummary(ctx)
}

func (s *AdminService) UpsertUser(
	ctx context.Context,
	actor domain.User,
	name string,
	email string,
	password string,
	role domain.Role,
	schoolID string,
	classIDs []string,
	linkedStudentIDs []string,
	managedPathIDs *[]string,
	managedSubjectIDs *[]string,
) (domain.AdminUserRecord, error) {
	if !actor.HasRole(domain.RoleAdmin) {
		return domain.AdminUserRecord{}, ErrForbidden
	}

	name = strings.TrimSpace(name)
	email = normalizeEmail(email)
	schoolID = strings.TrimSpace(schoolID)
	if len(name) < 2 || !validEmail(email) || !domain.ValidPassword(password) || !domain.ValidRole(role) {
		return domain.AdminUserRecord{}, ErrInvalidInput
	}

	passwordHash, err := security.HashPassword(password)
	if err != nil {
		return domain.AdminUserRecord{}, fmt.Errorf("hash admin-created password: %w", err)
	}

	// Strict: exceeding a cap is an explicit error, never a silent truncation
	// that would unlink students/classes beyond the limit.
	var normalizeErr error
	if classIDs, normalizeErr = normalizeStrictAdminIDs(classIDs, 200); normalizeErr != nil {
		return domain.AdminUserRecord{}, normalizeErr
	}
	if linkedStudentIDs, normalizeErr = normalizeStrictAdminIDs(linkedStudentIDs, 500); normalizeErr != nil {
		return domain.AdminUserRecord{}, normalizeErr
	}
	if role != domain.RoleParent {
		linkedStudentIDs = nil
	}
	if managedPathIDs != nil {
		normalized, normalizeErr := normalizeStrictAdminIDs(*managedPathIDs, 50)
		if normalizeErr != nil {
			return domain.AdminUserRecord{}, normalizeErr
		}
		managedPathIDs = &normalized
	}
	if managedSubjectIDs != nil {
		normalized, normalizeErr := normalizeStrictAdminIDs(*managedSubjectIDs, 200)
		if normalizeErr != nil {
			return domain.AdminUserRecord{}, normalizeErr
		}
		managedSubjectIDs = &normalized
	}
	if role != domain.RoleTeacher {
		if managedPathIDs != nil && len(*managedPathIDs) > 0 {
			return domain.AdminUserRecord{}, ErrInvalidInput
		}
		if managedSubjectIDs != nil && len(*managedSubjectIDs) > 0 {
			return domain.AdminUserRecord{}, ErrInvalidInput
		}
	}

	if (schoolID != "" && !validAdminUUID(schoolID)) ||
		!validAdminUUIDs(classIDs) ||
		!validAdminUUIDs(linkedStudentIDs) ||
		(managedPathIDs != nil && !validAdminUUIDs(*managedPathIDs)) ||
		(managedSubjectIDs != nil && !validAdminUUIDs(*managedSubjectIDs)) {
		return domain.AdminUserRecord{}, ErrInvalidInput
	}

	record, err := s.repo.AdminUpsertUser(ctx, actor.ID, domain.AdminUpsertUserInput{
		Name:              name,
		Email:             email,
		PasswordHash:      passwordHash,
		Role:              role,
		SchoolID:          schoolID,
		ClassIDs:          classIDs,
		LinkedStudentIDs:  linkedStudentIDs,
		ManagedPathIDs:    managedPathIDs,
		ManagedSubjectIDs: managedSubjectIDs,
	})
	if errors.Is(err, domain.ErrConflict) {
		return domain.AdminUserRecord{}, ErrEmailExists
	}
	return record, err
}

func (s *AdminService) UpdateUser(
	ctx context.Context,
	actor domain.User,
	targetID string,
	input domain.AdminUpdateUserInput,
) (domain.AdminUserRecord, error) {
	if !actor.HasRole(domain.RoleAdmin) {
		return domain.AdminUserRecord{}, ErrForbidden
	}

	targetID = strings.TrimSpace(targetID)
	if !validAdminUUID(targetID) {
		return domain.AdminUserRecord{}, ErrInvalidInput
	}

	if input.Name != nil {
		trimmed := strings.TrimSpace(*input.Name)
		if len(trimmed) < 2 || len(trimmed) > 120 {
			return domain.AdminUserRecord{}, ErrInvalidInput
		}
		input.Name = &trimmed
	}
	if input.AvatarURL != nil {
		trimmed := strings.TrimSpace(*input.AvatarURL)
		if len(trimmed) > 2000 || !mediapolicy.Validate(mediapolicy.Avatar, trimmed) {
			return domain.AdminUserRecord{}, ErrInvalidInput
		}
		input.AvatarURL = &trimmed
	}
	if input.Role != nil && !domain.ValidRole(*input.Role) {
		return domain.AdminUserRecord{}, ErrInvalidInput
	}
	if input.SchoolID != nil {
		trimmed := strings.TrimSpace(*input.SchoolID)
		input.SchoolID = &trimmed
	}
	if input.ClassIDs != nil {
		normalized, err := normalizeStrictAdminIDs(*input.ClassIDs, 200)
		if err != nil {
			return domain.AdminUserRecord{}, err
		}
		input.ClassIDs = &normalized
	}
	if input.LinkedStudentIDs != nil {
		normalized, err := normalizeStrictAdminIDs(*input.LinkedStudentIDs, 500)
		if err != nil {
			return domain.AdminUserRecord{}, err
		}
		input.LinkedStudentIDs = &normalized
	}
	if input.ManagedPathIDs != nil {
		normalized, err := normalizeStrictAdminIDs(*input.ManagedPathIDs, 50)
		if err != nil {
			return domain.AdminUserRecord{}, err
		}
		input.ManagedPathIDs = &normalized
	}
	if input.ManagedSubjectIDs != nil {
		normalized, err := normalizeStrictAdminIDs(*input.ManagedSubjectIDs, 200)
		if err != nil {
			return domain.AdminUserRecord{}, err
		}
		input.ManagedSubjectIDs = &normalized
	}
	if input.Role != nil && *input.Role != domain.RoleTeacher {
		if input.ManagedPathIDs != nil && len(*input.ManagedPathIDs) > 0 {
			return domain.AdminUserRecord{}, ErrInvalidInput
		}
		if input.ManagedSubjectIDs != nil && len(*input.ManagedSubjectIDs) > 0 {
			return domain.AdminUserRecord{}, ErrInvalidInput
		}
	}

	if (input.SchoolID != nil && *input.SchoolID != "" && !validAdminUUID(*input.SchoolID)) ||
		(input.ClassIDs != nil && !validAdminUUIDs(*input.ClassIDs)) ||
		(input.LinkedStudentIDs != nil && !validAdminUUIDs(*input.LinkedStudentIDs)) ||
		(input.ManagedPathIDs != nil && !validAdminUUIDs(*input.ManagedPathIDs)) ||
		(input.ManagedSubjectIDs != nil && !validAdminUUIDs(*input.ManagedSubjectIDs)) {
		return domain.AdminUserRecord{}, ErrInvalidInput
	}

	if input.Name == nil &&
		input.AvatarURL == nil &&
		input.Role == nil &&
		input.Active == nil &&
		input.SchoolID == nil &&
		input.ClassIDs == nil &&
		input.LinkedStudentIDs == nil &&
		input.ManagedPathIDs == nil &&
		input.ManagedSubjectIDs == nil {
		return domain.AdminUserRecord{}, ErrInvalidInput
	}

	return s.repo.AdminUpdateUser(ctx, actor.ID, targetID, input)
}

func (s *AdminService) BulkStatus(
	ctx context.Context,
	actor domain.User,
	userIDs []string,
	active bool,
) ([]domain.AdminBulkStatusResult, error) {
	if !actor.HasRole(domain.RoleAdmin) {
		return nil, ErrForbidden
	}

	normalized, err := normalizeStrictAdminIDs(userIDs, 100)
	if err != nil || len(normalized) == 0 || !validAdminUUIDs(normalized) {
		return nil, ErrInvalidInput
	}
	return s.repo.AdminBulkStatus(ctx, actor.ID, normalized, active)
}

func (s *AdminService) DeleteUser(
	ctx context.Context,
	actor domain.User,
	targetID string,
) error {
	if !actor.HasRole(domain.RoleAdmin) {
		return ErrForbidden
	}
	targetID = strings.TrimSpace(targetID)
	if !validAdminUUID(targetID) {
		return ErrInvalidInput
	}
	return s.repo.AdminDeleteUser(ctx, actor.ID, targetID)
}

func clampPage(page int) int {
	if page < 1 {
		return 1
	}
	return page
}

func clampLimit(limit int) int {
	if limit < 1 {
		return 50
	}
	if limit > 100 {
		return 100
	}
	return limit
}

func normalizeStrictAdminIDs(values []string, max int) ([]string, error) {
	seen := make(map[string]struct{}, len(values))
	result := make([]string, 0, len(values))
	for _, value := range values {
		id := strings.TrimSpace(value)
		if id == "" {
			continue
		}
		if _, exists := seen[id]; exists {
			continue
		}
		if len(result) >= max {
			return nil, ErrInvalidInput
		}
		seen[id] = struct{}{}
		result = append(result, id)
	}
	return result, nil
}
