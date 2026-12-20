package application

import (
	"context"
	"errors"
	"strings"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type collectionRepoProbe struct {
	Repository
	hit bool
}

func TestCollectionLifecycleValidation(t *testing.T) {
	ctx := context.Background()
	admin := identity.User{ID: "00000000-0000-0000-0000-000000000001", Roles: []identity.Role{identity.RoleAdmin}}
	base := question.Collection{
		PathID: "00000000-0000-0000-0000-000000000001", SubjectID: "00000000-0000-0000-0000-000000000002",
		Name: "بنك", Color: "blue",
	}
	for name, change := range map[string]func(*question.Collection){
		"description > 500": func(c *question.Collection) { c.Description = strings.Repeat("أ", 501) },
		"negative sort":     func(c *question.Collection) { c.SortOrder = -1 },
		"sort > max":        func(c *question.Collection) { c.SortOrder = 1000001 },
	} {
		c := base
		change(&c)
		service := NewService(&collectionRepoProbe{})
		if _, err := service.SaveCollection(ctx, admin, c); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("%s: expected invalid input, got %v", name, err)
		}
	}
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
