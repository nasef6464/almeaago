package application

import (
	"context"
	"errors"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	"testing"
	"time"
)

type schoolAccessCodesSummaryStub struct {
	accessRepoStub
	school  string
	calls   int
	failure error
}

func (r *schoolAccessCodesSummaryStub) SchoolAccessCodesSummary(_ context.Context, school string) (commerce.SchoolAccessCodeSummary, error) {
	r.calls++
	r.school = school
	return commerce.SchoolAccessCodeSummary{SchoolID: school, TotalCodes: 40, AvailableCodes: 28, TotalRegisteredUses: 19, AsOf: time.Now().UTC()}, r.failure
}
func TestSchoolAccessCodesSummaryAdminScope(t *testing.T) {
	const id = "018f0000-0000-7000-8000-000000000410"
	r := &schoolAccessCodesSummaryStub{}
	s := NewAccessService(r, productReaderStub{}, schoolResolverStub{})
	if _, err := s.SchoolAccessCodesSummary(context.Background(), identity.User{}, id); !errors.Is(err, ErrForbidden) || r.calls != 0 {
		t.Fatalf("forbidden: %v %d", err, r.calls)
	}
	if _, err := s.SchoolAccessCodesSummary(context.Background(), checkoutAdmin(), "bad"); !errors.Is(err, ErrInvalidInput) || r.calls != 0 {
		t.Fatalf("invalid: %v %d", err, r.calls)
	}
	got, err := s.SchoolAccessCodesSummary(context.Background(), checkoutAdmin(), id)
	if err != nil || got.SchoolID != id || got.TotalCodes != 40 || got.AvailableCodes != 28 || got.TotalRegisteredUses != 19 || got.AsOf.IsZero() || r.calls != 1 || r.school != id {
		t.Fatalf("read result %+v: %v", got, err)
	}
	r.failure = errors.New("unavailable")
	if _, err = s.SchoolAccessCodesSummary(context.Background(), checkoutAdmin(), id); !errors.Is(err, r.failure) {
		t.Fatalf("failure not propagated %v", err)
	}
}
