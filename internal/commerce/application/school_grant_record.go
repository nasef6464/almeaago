package application

import (
	"context"
	"strings"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// SchoolGrantRecord is an advisory record check for the existing school
// grant dialog. It is not an entitlement decision, reservation or grant rule.
type SchoolGrantRecord struct {
	SchoolID              string `json:"schoolId"`
	ProductID             string `json:"productId"`
	HasCurrentStoredGrant bool   `json:"hasCurrentStoredGrant"`
}

type schoolGrantRecordReader interface {
	HasCurrentStoredSchoolGrant(context.Context, string, string) (bool, error)
}

func (s *Service) SchoolGrantRecord(ctx context.Context, actor identity.User, schoolID, productID string) (SchoolGrantRecord, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return SchoolGrantRecord{}, ErrForbidden
	}
	schoolID, productID = strings.TrimSpace(schoolID), strings.TrimSpace(productID)
	if !courseIDPattern.MatchString(schoolID) || !courseIDPattern.MatchString(productID) {
		return SchoolGrantRecord{}, ErrInvalidInput
	}
	reader, ok := s.repo.(schoolGrantRecordReader)
	if !ok {
		return SchoolGrantRecord{}, commerce.ErrConflict
	}
	has, err := reader.HasCurrentStoredSchoolGrant(ctx, schoolID, productID)
	if err != nil {
		return SchoolGrantRecord{}, err
	}
	return SchoolGrantRecord{SchoolID: schoolID, ProductID: productID, HasCurrentStoredGrant: has}, nil
}
