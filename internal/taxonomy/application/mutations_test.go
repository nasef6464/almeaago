package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	taxonomy "github.com/nasef6464/almeaago/internal/taxonomy/domain"
)

type mutationRepoStub struct{ lastSkill taxonomy.SkillWrite }

func (r *mutationRepoStub) PublicBootstrap(context.Context, bool) (taxonomy.Bootstrap, error) {
	return taxonomy.Bootstrap{}, nil
}
func (r *mutationRepoStub) AdminBootstrap(context.Context) (taxonomy.Bootstrap, error) {
	return taxonomy.Bootstrap{}, nil
}
func (r *mutationRepoStub) CreatePath(context.Context, string, taxonomy.PathWrite) (taxonomy.Path, error) {
	return taxonomy.Path{}, nil
}
func (r *mutationRepoStub) UpdatePath(context.Context, string, string, taxonomy.PathPatch) (taxonomy.Path, error) {
	return taxonomy.Path{}, nil
}
func (r *mutationRepoStub) CreateLevel(context.Context, string, taxonomy.LevelWrite) (taxonomy.Level, error) {
	return taxonomy.Level{}, nil
}
func (r *mutationRepoStub) UpdateLevel(context.Context, string, string, taxonomy.LevelPatch) (taxonomy.Level, error) {
	return taxonomy.Level{}, nil
}
func (r *mutationRepoStub) CreateSubject(context.Context, string, taxonomy.SubjectWrite) (taxonomy.Subject, error) {
	return taxonomy.Subject{}, nil
}
func (r *mutationRepoStub) UpdateSubject(context.Context, string, string, taxonomy.SubjectPatch) (taxonomy.Subject, error) {
	return taxonomy.Subject{}, nil
}
func (r *mutationRepoStub) CreateSkill(_ context.Context, _ string, w taxonomy.SkillWrite) (taxonomy.Skill, error) {
	r.lastSkill = w
	return taxonomy.Skill{}, nil
}
func (r *mutationRepoStub) UpdateSkill(context.Context, string, string, taxonomy.SkillPatch) (taxonomy.Skill, error) {
	return taxonomy.Skill{}, nil
}

func taxonomyActor(role identity.Role) identity.User {
	return identity.User{ID: "actor-1", Roles: []identity.Role{role}}
}

func TestTaxonomyMutationRequiresPlatformAdmin(t *testing.T) {
	s := NewService(&mutationRepoStub{})
	_, err := s.CreateLevel(context.Background(), taxonomyActor(identity.RoleTeacher), taxonomy.LevelWrite{PathID: "path-1", Code: "L1", Name: "Level"})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden, got %v", err)
	}
}

func TestPathPresentationSettingsCanBeUpdatedIndependently(t *testing.T) {
	s := NewService(&mutationRepoStub{})
	value := false
	tests := map[string]taxonomy.PathPatch{
		"mock":     {ShowMockExamCard: &value},
		"packages": {ShowPackageCard: &value},
		"subjects": {ShowSubjectCards: &value},
	}
	for name, patch := range tests {
		t.Run(name, func(t *testing.T) {
			if _, err := s.UpdatePath(context.Background(), taxonomyActor(identity.RoleAdmin), "path-1", patch); err != nil {
				t.Fatalf("presentation-only update rejected: %v", err)
			}
			if _, err := s.UpdatePath(context.Background(), taxonomyActor(identity.RoleTeacher), "path-1", patch); !errors.Is(err, ErrForbidden) {
				t.Fatalf("expected forbidden for teacher, got %v", err)
			}
		})
	}
}

func TestSubSkillRequiresParent(t *testing.T) {
	s := NewService(&mutationRepoStub{})
	_, err := s.CreateSkill(context.Background(), taxonomyActor(identity.RoleAdmin), taxonomy.SkillWrite{SubjectID: "subject-1", Code: "S1", Name: "Skill", Kind: "sub"})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input, got %v", err)
	}
}

func TestMainSkillRejectsParent(t *testing.T) {
	s := NewService(&mutationRepoStub{})
	_, err := s.CreateSkill(context.Background(), taxonomyActor(identity.RoleAdmin), taxonomy.SkillWrite{SubjectID: "subject-1", ParentSkillID: "parent-1", Code: "S1", Name: "Skill", Kind: "main"})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input, got %v", err)
	}
}

func TestTaxonomyCodesNormalizeButRemainStableAfterCreate(t *testing.T) {
	repo := &mutationRepoStub{}
	s := NewService(repo)
	_, err := s.CreateSkill(context.Background(), taxonomyActor(identity.RoleAdmin), taxonomy.SkillWrite{SubjectID: "subject-1", Code: " skill-a ", Name: " Skill ", Kind: "main"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if repo.lastSkill.Code != "SKILL-A" {
		t.Fatalf("expected normalized code, got %q", repo.lastSkill.Code)
	}
}

func TestSubjectPresentationOnlyPatch(t *testing.T) {
	s := NewService(&mutationRepoStub{})
	color := "indigo"
	settings := map[string]any{"showSkills": false}
	for _, patch := range []taxonomy.SubjectPatch{{Color: &color}, {Settings: settings}} {
		if _, err := s.UpdateSubject(context.Background(), taxonomyActor(identity.RoleAdmin), "subject-1", patch); err != nil {
			t.Fatal(err)
		}
		if _, err := s.UpdateSubject(context.Background(), taxonomyActor(identity.RoleStudent), "subject-1", patch); !errors.Is(err, ErrForbidden) {
			t.Fatalf("student: %v", err)
		}
	}
}

// A trainer's manageTaxonomy/manageSkills flags grant nothing: every
// taxonomy and skill mutation (and the admin bootstrap) stays admin-only.
func TestTaxonomyAndSkillsForbiddenForTrainer(t *testing.T) {
	s := NewService(&mutationRepoStub{})
	teacher := taxonomyActor(identity.RoleTeacher)
	ctx := context.Background()
	if _, err := s.AdminBootstrap(ctx, teacher); !errors.Is(err, ErrForbidden) {
		t.Fatalf("admin bootstrap: %v", err)
	}
	if _, err := s.CreatePath(ctx, teacher, taxonomy.PathWrite{Code: "P1", Name: "Path"}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("create path: %v", err)
	}
	if _, err := s.UpdatePath(ctx, teacher, "path-1", taxonomy.PathPatch{}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("update path: %v", err)
	}
	if _, err := s.CreateSubject(ctx, teacher, taxonomy.SubjectWrite{PathID: "path-1", Code: "S1", Name: "Subject"}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("create subject: %v", err)
	}
	if _, err := s.UpdateSubject(ctx, teacher, "subject-1", taxonomy.SubjectPatch{}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("update subject: %v", err)
	}
	if _, err := s.CreateSkill(ctx, teacher, taxonomy.SkillWrite{SubjectID: "subject-1", Code: "K1", Name: "Skill", Kind: "main"}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("create skill: %v", err)
	}
	if _, err := s.UpdateSkill(ctx, teacher, "skill-1", taxonomy.SkillPatch{}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("update skill: %v", err)
	}
	if err := s.DeleteTaxonomy(ctx, teacher, "skill", "skill-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("delete skill: %v", err)
	}
}
