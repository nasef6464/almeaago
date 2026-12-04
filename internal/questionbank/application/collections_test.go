package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type collectionRepoProbe struct {
	Repository
	hit bool
}

func (p *collectionRepoProbe) ListCollections(_ context.Context, path, subject string) ([]question.Collection, error) {
	p.hit = true
	return []question.Collection{{PathID: path, SubjectID: subject}}, nil
}
func (p *collectionRepoProbe) SaveCollection(context.Context, string, question.Collection) (question.Collection, error) {
	panic("not expected")
}
func (p *collectionRepoProbe) QuestionCollectionIDs(context.Context, string) ([]string, error) {
	panic("not expected")
}
func (p *collectionRepoProbe) SetQuestionCollectionIDs(context.Context, string, string, []string) error {
	panic("not expected")
}

func TestCollectionListRequiresAdminAndValidScope(t *testing.T) {
	ctx := context.Background()
	repo := &collectionRepoProbe{}
	service := NewService(repo)
	path := "00000000-0000-0000-0000-000000000001"
	subject := "00000000-0000-0000-0000-000000000002"
	if _, err := service.ListCollections(ctx, identity.User{}, path, subject); !errors.Is(err, ErrForbidden) || repo.hit {
		t.Fatalf("non-admin: %v", err)
	}
	admin := identity.User{ID: path, Roles: []identity.Role{identity.RoleAdmin}}
	if _, err := service.ListCollections(ctx, admin, path, "bad"); !errors.Is(err, ErrInvalidInput) || repo.hit {
		t.Fatalf("invalid scope: %v", err)
	}
	got, err := service.ListCollections(ctx, admin, path, subject)
	if err != nil || !repo.hit || len(got) != 1 || got[0].SubjectID != subject {
		t.Fatalf("valid scope: %v %v", got, err)
	}
}
