package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	"testing"
)

type bulkCollectionProbe struct {
	Repository
	values []string
}

func (p *bulkCollectionProbe) ChangeCollectionMembers(_ context.Context, _ string, _ string, ids []string, _ bool) (int, error) {
	p.values = ids
	return len(ids), nil
}

func TestBulkCollectionMembershipRequiresAdminAndCanonicalIDs(t *testing.T) {
	const id = "00000000-0000-0000-0000-000000000001"
	p := &bulkCollectionProbe{}
	s := NewService(p)
	admin := identity.User{ID: id, Roles: []identity.Role{identity.RoleAdmin}}
	if _, e := s.ChangeCollectionMembers(context.Background(), identity.User{}, id, []string{id}, true); !errors.Is(e, ErrForbidden) {
		t.Fatalf("non-admin: %v", e)
	}
	if _, e := s.ChangeCollectionMembers(context.Background(), admin, id, []string{"invalid"}, true); !errors.Is(e, ErrInvalidInput) || p.values != nil {
		t.Fatalf("invalid: %v", e)
	}
	total, e := s.ChangeCollectionMembers(context.Background(), admin, id, []string{id, id}, true)
	if total != 1 || e != nil || len(p.values) != 1 {
		t.Fatalf("deduplicate: %d %v %v", total, e, p.values)
	}
}
