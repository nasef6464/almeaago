package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type collectionFilterProbe struct {
	Repository
	called bool
}

func (p *collectionFilterProbe) ChangeMatchingCollectionMembers(_ context.Context, _, _ string, q question.ListQuery, _ bool, _ *string) (question.CollectionFilterResult, error) {
	p.called = true
	return question.CollectionFilterResult{Matched: q.Page}, nil
}

func TestMatchingCollectionMembersRequiresAdminAndBoundedScope(t *testing.T) {
	const valid = "00000000-0000-0000-0000-000000000001"
	p := &collectionFilterProbe{}
	s := NewService(p)
	admin := identity.User{ID: valid, Roles: []identity.Role{identity.RoleAdmin}}
	ctx := context.Background()
	f := question.ListQuery{PathID: valid, SubjectID: valid, Page: 2, Limit: 99}
	if _, err := s.ChangeMatchingCollectionMembers(ctx, identity.User{ID: valid}, valid, f, true, nil); !errors.Is(err, ErrForbidden) || p.called {
		t.Fatalf("unauthorized: %v", err)
	}
	badToken := "client-invented"
	if _, err := s.ChangeMatchingCollectionMembers(ctx, admin, valid, f, true, &badToken); !errors.Is(err, ErrInvalidInput) || p.called {
		t.Fatalf("invalid token: %v", err)
	}
	missing := f
	missing.SubjectID = ""
	if _, err := s.ChangeMatchingCollectionMembers(ctx, admin, valid, missing, true, nil); !errors.Is(err, ErrInvalidInput) || p.called {
		t.Fatalf("missing subject: %v", err)
	}
	res, err := s.ChangeMatchingCollectionMembers(ctx, admin, valid, f, true, nil)
	if err != nil || !p.called || res.Matched != 1 {
		t.Fatalf("preview did not discard incoming page: %+v %v", res, err)
	}
}
