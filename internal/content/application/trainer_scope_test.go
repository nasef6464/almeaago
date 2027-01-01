package application

import (
	"context"
	"errors"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type trainerPermissionsRepoStub struct {
	*repoStub
	stored content.TrainerPermissions
}

func (r *trainerPermissionsRepoStub) SetTrainerPermissions(_ context.Context, _, _ string, perms content.TrainerPermissions) error {
	r.stored = perms
	return nil
}

func allTrainerPermissions() content.TrainerPermissions {
	return content.TrainerPermissions{
		ManageTaxonomy: true, ManageSkills: true, ManageFoundation: true,
		ManageCourses: true, ManageLessons: true, ManageLibrary: true,
		ManageQuestions: true, ManageAssessments: true,
		CanDelete: true, CanPublish: true,
	}
}

// Taxonomy, skills and foundation topics are platform-admin-only on the
// server, so their trainer flags must never be stored or presented as a
// grant, while the flags with a real trainer counterpart pass through.
func TestSetTrainerScopeZeroesAdminOnlyFlags(t *testing.T) {
	repo := &trainerPermissionsRepoStub{repoStub: &repoStub{}}
	s := NewService(repo)
	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	perms := allTrainerPermissions()
	scope, err := s.SetTrainerScope(context.Background(), admin, "teacher-1", TrainerScopeInput{
		PathIDs: []string{"path-1"}, Permissions: &perms,
	})
	if err != nil {
		t.Fatal(err)
	}
	for name, got := range map[string]content.TrainerPermissions{"stored": repo.stored, "returned": scope.Permissions} {
		if got.ManageTaxonomy || got.ManageSkills || got.ManageFoundation {
			t.Fatalf("%s permissions keep admin-only flags: %+v", name, got)
		}
		if !got.ManageCourses || !got.ManageQuestions || !got.ManageAssessments || !got.CanPublish || !got.CanDelete {
			t.Fatalf("%s permissions dropped real trainer flags: %+v", name, got)
		}
	}
}

func TestTrainerScopeZeroesLegacyAdminOnlyFlags(t *testing.T) {
	repo := &repoStub{scope: content.TrainerScope{UserID: "teacher-1", Permissions: allTrainerPermissions()}}
	s := NewService(repo)
	teacher := identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}
	scope, err := s.TrainerScope(context.Background(), teacher, "me")
	if err != nil {
		t.Fatal(err)
	}
	if scope.Permissions.ManageTaxonomy || scope.Permissions.ManageSkills || scope.Permissions.ManageFoundation {
		t.Fatalf("legacy admin-only flags presented as grant: %+v", scope.Permissions)
	}
	if !scope.Permissions.ManageQuestions || !scope.Permissions.CanPublish {
		t.Fatalf("real trainer flags dropped: %+v", scope.Permissions)
	}
}

// A scoped trainer (even one whose stored flags claim foundation access)
// cannot read or mutate foundation topics; that stays admin-only.
func TestFoundationTopicsForbiddenForTrainer(t *testing.T) {
	repo := &repoStub{canAuthor: true, scope: content.TrainerScope{Permissions: allTrainerPermissions()}}
	s := NewService(repo)
	teacher := identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}
	ctx := context.Background()
	if _, err := s.CreateTopic(ctx, teacher, TopicInput{}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("create topic: %v", err)
	}
	if _, err := s.UpdateTopic(ctx, teacher, "topic-1", UpdateTopicInput{ExpectedRevision: 1}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("update topic: %v", err)
	}
	if _, err := s.ListTopics(ctx, teacher, content.TopicQuery{}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("list topics: %v", err)
	}
	if _, err := s.StaffTopic(ctx, teacher, "topic-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("staff topic: %v", err)
	}
	if _, err := s.LinkTopicLesson(ctx, teacher, "topic-1", "lesson-1", PlacementInput{ExpectedRevision: 1}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("link topic lesson: %v", err)
	}
	if _, err := s.LinkTopicLibrary(ctx, teacher, "topic-1", "item-1", PlacementInput{ExpectedRevision: 1}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("link topic library: %v", err)
	}
	if err := s.DeleteRecord(ctx, teacher, "foundation_topic", "topic-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("delete topic: %v", err)
	}
}
