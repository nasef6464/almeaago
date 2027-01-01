package application

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	"github.com/nasef6464/almeaago/internal/platform/mediapolicy"
)

var ErrContractConflict = errors.New("school contract revision conflict")

type SchoolContractRepository interface {
	SchoolContract(context.Context, string) (org.SchoolContract, error)
	UpsertSchoolContract(context.Context, string, string, org.SchoolContractWrite) (org.SchoolContract, error)
}

type SchoolContractService struct {
	repo SchoolContractRepository
}

func NewSchoolContractService(repo SchoolContractRepository) *SchoolContractService {
	return &SchoolContractService{repo: repo}
}

func normalizeContractWrite(input org.SchoolContractWrite) (org.SchoolContractWrite, error) {
	if !org.ValidSchoolContractStatus(input.Status) || input.ExpectedRevision < 0 {
		return org.SchoolContractWrite{}, ErrInvalidInput
	}
	if input.ValidFrom != nil && input.ValidUntil != nil && input.ValidUntil.Before(*input.ValidFrom) {
		return org.SchoolContractWrite{}, ErrInvalidInput
	}
	seen := map[org.SchoolModule]struct{}{}
	modules := make([]org.SchoolModule, 0, len(input.Modules))
	for _, module := range input.Modules {
		if !org.ValidSchoolModule(module) {
			return org.SchoolContractWrite{}, ErrInvalidInput
		}
		if _, exists := seen[module]; exists {
			continue
		}
		seen[module] = struct{}{}
		modules = append(modules, module)
	}
	if len(modules) > 32 {
		return org.SchoolContractWrite{}, ErrInvalidInput
	}
	sort.Slice(modules, func(i, j int) bool { return modules[i] < modules[j] })
	input.Modules = modules
	if len(input.Metadata) == 0 {
		input.Metadata = []byte("{}")
	}
	if err := validateContractMetadata(input.Metadata); err != nil {
		return org.SchoolContractWrite{}, err
	}
	return input, nil
}

// Capacity and path values are contractual metadata. Reject ambiguous values
// at the service boundary; unknown extension fields are deliberately retained.
func validateContractMetadata(raw json.RawMessage) error {
	if len(raw) > maxMetadataBytes {
		return ErrInvalidInput
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil || fields == nil {
		return ErrInvalidInput
	}
	for key, maximum := range map[string]int{"maxSeats": 100000, "maxClasses": 10000} {
		if value, ok := fields[key]; ok {
			var capacity int
			if err := json.Unmarshal(value, &capacity); err != nil || capacity < 1 || capacity > maximum {
				return ErrInvalidInput
			}
		}
	}
	if value, ok := fields["allowedPaths"]; ok {
		var paths []string
		if err := json.Unmarshal(value, &paths); err != nil || paths == nil || len(paths) > 200 {
			return ErrInvalidInput
		}
		seen := map[string]bool{}
		for _, path := range paths {
			key := strings.ToLower(strings.TrimSpace(path))
			if key == "" || len(key) > 128 || seen[key] || key != strings.ToLower(path) {
				return ErrInvalidInput
			}
			seen[key] = true
		}
	}
	if value, ok := fields["logoUrl"]; ok {
		var logo string
		if err := json.Unmarshal(value, &logo); err != nil ||
			!mediapolicy.Validate(mediapolicy.BrandLogo, logo) {
			return ErrInvalidInput
		}
	}
	return nil
}

func (s *SchoolContractService) Get(
	ctx context.Context,
	actor identity.User,
	schoolID string,
) (org.SchoolContract, error) {
	if !actor.HasRole(identity.RoleAdmin) || strings.TrimSpace(schoolID) == "" {
		return org.SchoolContract{}, ErrForbidden
	}
	return s.repo.SchoolContract(ctx, strings.TrimSpace(schoolID))
}

func (s *SchoolContractService) Upsert(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	input org.SchoolContractWrite,
) (org.SchoolContract, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return org.SchoolContract{}, ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return org.SchoolContract{}, ErrInvalidInput
	}
	input, err := normalizeContractWrite(input)
	if err != nil {
		return org.SchoolContract{}, err
	}
	return s.repo.UpsertSchoolContract(ctx, actor.ID, schoolID, input)
}

func ContractAllowsModule(contract org.SchoolContract, module org.SchoolModule, now time.Time) bool {
	if contract.Status != org.SchoolContractActive {
		return false
	}
	if contract.ValidFrom != nil && now.Before(*contract.ValidFrom) {
		return false
	}
	if contract.ValidUntil != nil && now.After(*contract.ValidUntil) {
		return false
	}
	for _, enabled := range contract.Modules {
		if enabled == module {
			return true
		}
	}
	return false
}
