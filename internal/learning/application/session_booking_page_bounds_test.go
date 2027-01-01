package application

import (
	"context"
	"errors"
	"math"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

type bookingRepoStub struct{ page, limit int }

func (r *bookingRepoStub) CreateSessionBooking(context.Context, string, learning.SessionBookingCreate) (learning.SessionBooking, bool, error) {
	return learning.SessionBooking{}, false, nil
}
func (r *bookingRepoStub) ListMySessionBookings(_ context.Context, _ string, page, limit int) ([]learning.SessionBooking, bool, error) {
	r.page, r.limit = page, limit
	return nil, false, nil
}
func (r *bookingRepoStub) CancelMySessionBooking(context.Context, string, string) (learning.SessionBooking, error) {
	return learning.SessionBooking{}, nil
}
func (r *bookingRepoStub) ListTeacherSessionBookings(_ context.Context, _ string, page, limit int) ([]learning.SessionBooking, bool, error) {
	r.page, r.limit = page, limit
	return nil, false, nil
}
func (r *bookingRepoStub) RejectTeacherSessionBooking(context.Context, string, string) (learning.SessionBooking, error) {
	return learning.SessionBooking{}, nil
}
func (r *bookingRepoStub) ListAdminSessionBookings(_ context.Context, _ string, page, limit int) ([]learning.SessionBooking, bool, error) {
	r.page, r.limit = page, limit
	return nil, false, nil
}
func (r *bookingRepoStub) AdminUpdateSessionBooking(context.Context, string, string, learning.SessionBookingAdminPatch) (learning.SessionBooking, error) {
	return learning.SessionBooking{}, nil
}

func TestSessionBookingListsRejectOversizedPage(t *testing.T) {
	repo := &bookingRepoStub{}
	service := NewSessionBookingService(repo)
	student := identity.User{ID: "s1", Roles: []identity.Role{identity.RoleStudent}}
	teacher := identity.User{ID: "t1", Roles: []identity.Role{identity.RoleTeacher}}
	admin := identity.User{ID: "a1", Roles: []identity.Role{identity.RoleAdmin}}
	for _, page := range []int{10001, math.MaxInt} {
		if _, _, err := service.ListMine(context.Background(), student, page, 100); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("ListMine page=%d err=%v", page, err)
		}
		if _, _, err := service.ListTeacher(context.Background(), teacher, page, 100); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("ListTeacher page=%d err=%v", page, err)
		}
		if _, _, err := service.ListAdmin(context.Background(), admin, "", page, 100); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("ListAdmin page=%d err=%v", page, err)
		}
	}
	if repo.page != 0 {
		t.Fatalf("repository must not be called, got page=%d", repo.page)
	}
	if _, _, err := service.ListMine(context.Background(), student, 10000, 100); err != nil {
		t.Fatalf("page=10000 must stay valid: %v", err)
	}
}
