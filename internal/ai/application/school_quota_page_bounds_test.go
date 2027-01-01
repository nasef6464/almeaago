package application

import (
	"context"
	"errors"
	"math"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

func TestAdminSchoolQuotasRejectsOversizedPage(t *testing.T) {
	service := NewService(&repoStub{}, nil, nil, nil, Config{})
	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	for _, page := range []int{10001, math.MaxInt} {
		if _, err := service.AdminSchoolQuotas(context.Background(), admin, page, 100); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("page=%d err=%v, want ErrInvalidInput", page, err)
		}
	}
	if _, err := service.AdminSchoolQuotas(context.Background(), admin, 10000, 100); err != nil {
		t.Fatalf("page=10000 must stay valid: %v", err)
	}
}
