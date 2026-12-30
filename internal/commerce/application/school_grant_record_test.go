package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type schoolGrantRecordStub struct {
	repoStub
	school, product string
	calls           int
	has             bool
}

func (r *schoolGrantRecordStub) HasCurrentStoredSchoolGrant(_ context.Context, school, product string) (bool, error) {
	r.calls++
	r.school, r.product = school, product
	return r.has, nil
}

func TestSchoolGrantRecordReadOnlyAdminScope(t *testing.T) {
	const school = "018f0000-0000-7000-8000-000000000410"
	const product = "018f0000-0000-7000-8000-000000000411"
	r := &schoolGrantRecordStub{has: true}
	s := NewService(r, catalogStub{}, taxonomyStub{}, schoolsStub{})
	_, err := s.SchoolGrantRecord(context.Background(), identity.User{}, school, product)
	if !errors.Is(err, ErrForbidden) || r.calls != 0 {
		t.Fatalf("forbidden read reached storage: %v", err)
	}
	_, err = s.SchoolGrantRecord(context.Background(), adminActor(), "invalid", product)
	if !errors.Is(err, ErrInvalidInput) || r.calls != 0 {
		t.Fatalf("invalid read reached storage: %v", err)
	}
	got, err := s.SchoolGrantRecord(context.Background(), adminActor(), school, product)
	if err != nil || !got.HasCurrentStoredGrant || got.SchoolID != school || got.ProductID != product || r.calls != 1 || r.school != school || r.product != product {
		t.Fatalf("scoped record: %+v err=%v", got, err)
	}
	r.has = false
	got, err = s.SchoolGrantRecord(context.Background(), adminActor(), school, product)
	if err != nil || got.HasCurrentStoredGrant {
		t.Fatalf("record absent: %+v err=%v", got, err)
	}
	if r.lastGrant.ProductID != "" {
		t.Fatal("preview must not create a grant")
	}
}
