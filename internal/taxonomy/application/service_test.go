package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	taxonomy "github.com/nasef6464/almeaago/internal/taxonomy/domain"
)

type repoStub struct {
	includeSkills bool
	admin         taxonomy.Bootstrap
}

func (r *repoStub) PublicBootstrap(_ context.Context, includeSkills bool) (taxonomy.Bootstrap, error) {
	r.includeSkills = includeSkills
	return taxonomy.Bootstrap{}, nil
}
func (r *repoStub) AdminBootstrap(context.Context) (taxonomy.Bootstrap, error) {
	return r.admin, nil
}

func (r *repoStub) CreatePath(context.Context, string, taxonomy.PathWrite) (taxonomy.Path, error) {
	return taxonomy.Path{}, nil
}
func (r *repoStub) UpdatePath(context.Context, string, string, taxonomy.PathPatch) (taxonomy.Path, error) {
	return taxonomy.Path{}, nil
}
func (r *repoStub) CreateLevel(context.Context, string, taxonomy.LevelWrite) (taxonomy.Level, error) {
	return taxonomy.Level{}, nil
}
func (r *repoStub) UpdateLevel(context.Context, string, string, taxonomy.LevelPatch) (taxonomy.Level, error) {
	return taxonomy.Level{}, nil
}
func (r *repoStub) CreateSubject(context.Context, string, taxonomy.SubjectWrite) (taxonomy.Subject, error) {
	return taxonomy.Subject{}, nil
}
func (r *repoStub) UpdateSubject(context.Context, string, string, taxonomy.SubjectPatch) (taxonomy.Subject, error) {
	return taxonomy.Subject{}, nil
}
func (r *repoStub) CreateSkill(context.Context, string, taxonomy.SkillWrite) (taxonomy.Skill, error) {
	return taxonomy.Skill{}, nil
}
func (r *repoStub) UpdateSkill(context.Context, string, string, taxonomy.SkillPatch) (taxonomy.Skill, error) {
	return taxonomy.Skill{}, nil
}

func TestPublicBootstrapCoreSkipsSkills(t *testing.T) {
	repo := &repoStub{}
	service := NewService(repo)
	if _, err := service.PublicBootstrap(context.Background(), "core"); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if repo.includeSkills {
		t.Fatal("core phase must not load skills")
	}
}

func TestPublicBootstrapCompactLoadsSkills(t *testing.T) {
	repo := &repoStub{}
	service := NewService(repo)
	if _, err := service.PublicBootstrap(context.Background(), "compact"); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !repo.includeSkills {
		t.Fatal("compact phase must load skills")
	}
}

func TestPublicBootstrapRejectsUnknownPhase(t *testing.T) {
	service := NewService(&repoStub{})
	if _, err := service.PublicBootstrap(context.Background(), "huge"); !errors.Is(err, ErrInvalidPhase) {
		t.Fatalf("expected invalid phase, got %v", err)
	}
}

func TestAdminBootstrapRequiresPlatformAdmin(t *testing.T) {
	service := NewService(&repoStub{})
	if _, err := service.AdminBootstrap(context.Background(), taxonomyActorForService(identity.RoleTeacher)); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden, got %v", err)
	}
	if _, err := service.AdminBootstrap(context.Background(), taxonomyActorForService(identity.RoleAdmin)); err != nil {
		t.Fatalf("unexpected admin error: %v", err)
	}
}

func taxonomyActorForService(role identity.Role) identity.User {
	return identity.User{ID: "actor-1", Roles: []identity.Role{role}}
}

func TestAdminSnapshotUsesAdminBootstrap(t *testing.T) {
	value := taxonomy.Bootstrap{
		Paths:    []taxonomy.Path{{ID: "p1", Code: "QDR", Name: "القدرات", Status: taxonomy.StatusActive}},
		Subjects: []taxonomy.Subject{{ID: "s1", PathID: "p1", Code: "QNT", Name: "الكمي", Status: taxonomy.StatusActive}},
		Skills:   []taxonomy.Skill{{ID: "k1", SubjectID: "s1", Code: "NUM", Name: "الأعداد", Kind: "main", Status: taxonomy.StatusActive}},
	}
	service := NewService(&repoStub{admin: value})
	got, err := service.AdminSnapshot(context.Background())
	if err != nil || got != taxonomy.TaxonomySnapshot(value) {
		t.Fatalf("AdminSnapshot mismatch: got=%q err=%v", got, err)
	}
}
