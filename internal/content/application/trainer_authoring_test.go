package application

import (
	"context"
	"errors"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type trainerGrantStub struct {
	*repoStub
	grant *content.TrainerPermissions
	err   error
}

func (r *trainerGrantStub) TrainerAuthorAccess(context.Context, string, string, string) (bool, *content.TrainerPermissions, error) {
	return r.canAuthor, r.grant, r.err
}
func TestTrainerGrantRevocationOverridesOverlappingSchool(t *testing.T) {
	ctx := context.Background()
	teacher := staffActor(identity.RoleTeacher)
	platform := &trainerGrantStub{repoStub: &repoStub{canAuthor: true}, grant: &content.TrainerPermissions{ManageLessons: true}}
	school := &schoolAuthorScopeStub{allowed: true}
	scope := NewCombinedAuthorScope(platform, school)
	svc := NewServiceWithAuthorScope(platform, scope)
	in := CourseInput{PathID: "path-1", SubjectID: "subject-1", Title: "Course", SkillIDs: []string{"skill-1"}}
	if _, err := svc.CreateCourse(ctx, teacher, in); !errors.Is(err, ErrForbidden) || platform.courseWrite.Title != "" {
		t.Fatalf("course should be denied, got %v", err)
	}
	platform.grant.ManageCourses = true
	if _, err := svc.CreateCourse(ctx, teacher, in); err != nil {
		t.Fatal(err)
	}
	platform.grant.ManageCourses = false
	if _, err := svc.CreateCourse(ctx, teacher, in); !errors.Is(err, ErrForbidden) || school.calls != 0 {
		t.Fatalf("revocation lost: %v calls=%d", err, school.calls)
	}
	if _, err := svc.CreateCourse(ctx, staffActor(identity.RoleAdmin), in); err != nil {
		t.Fatal(err)
	}
}

func TestTrainerGrantMatrixAndLegacySchoolScope(t *testing.T) {
	ctx := context.Background()
	p := &trainerGrantStub{repoStub: &repoStub{canAuthor: true}}
	school := &schoolAuthorScopeStub{allowed: true}
	scope := NewCombinedAuthorScope(p, school)
	q := QuestionAuthorScope(scope)
	check := func(s AuthorScope, expected bool) {
		t.Helper()
		ok, err := s.CanAuthor(ctx, "teacher", "path", "subject")
		if ok != expected || err != nil {
			t.Fatalf("grant expected %t got %t err=%v", expected, ok, err)
		}
	}
	check(q, true) // scope-only legacy row
	p.grant = &content.TrainerPermissions{}
	check(q, false)
	check(scope, true) // unrelated consumers keep their original scope contract
	for i, grant := range []content.TrainerPermissions{{ManageCourses: true}, {ManageLessons: true}, {ManageLibrary: true}, {ManageQuestions: true}} {
		p.grant = &grant
		for j, scopeForKind := range []AuthorScope{grantedAuthorScope{scope, coursesGrant}, grantedAuthorScope{scope, lessonsGrant}, grantedAuthorScope{scope, libraryGrant}, q} {
			check(scopeForKind, i == j)
		}
	}
	p.err = errors.New("unavailable")
	if ok, err := q.CanAuthor(ctx, "teacher", "path", "subject"); ok || !errors.Is(err, p.err) || school.calls != 0 {
		t.Fatalf("wrong error handling: %t %v %d", ok, err, school.calls)
	}
	p.err = nil
	p.canAuthor = false
	check(q, true)                       // different subject taught at school
	check(QuestionAuthorScope(p), false) // import cannot use the school fallback
	school.allowed = false
	check(q, false)
}
