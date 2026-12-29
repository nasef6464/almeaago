package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"testing"
)

type contentQualityRepoStub struct {
	reportRepoStub
	calls int
	got   reporting.ContentQualityQuery
}

func (r *contentQualityRepoStub) ContentQuality(_ context.Context, q reporting.ContentQualityQuery) (reporting.ContentQualityPage, error) {
	r.calls++
	r.got = q
	return reporting.ContentQualityPage{PublishedQuestions: 7, SkillsWithoutQuestions: 2}, nil
}
func TestContentQualityAdminScopeAndBounds(t *testing.T) {
	ctx := context.Background()
	repo := &contentQualityRepoStub{}
	service := NewService(repo)
	q := reporting.ContentQualityQuery{PathID: "10000000-0000-4000-8000-000000000001", SubjectID: "10000000-0000-4000-8000-000000000002"}
	for _, role := range []identity.Role{identity.RoleStudent, identity.RoleTeacher, identity.RoleParent, identity.RoleSchoolAdmin, identity.RoleSupervisor} {
		if _, err := service.ContentQuality(ctx, reportActor(role), q); !errors.Is(err, ErrForbidden) {
			t.Fatalf("%s: %v", role, err)
		}
	}
	for _, invalid := range []reporting.ContentQualityQuery{{}, {PathID: q.PathID, SubjectID: "bad"}, {PathID: q.PathID, SubjectID: q.SubjectID, Limit: 101}, {PathID: q.PathID, SubjectID: q.SubjectID, Page: -1}} {
		if _, err := service.ContentQuality(ctx, reportActor(identity.RoleAdmin), invalid); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("invalid %+v: %v", invalid, err)
		}
	}
	if repo.calls != 0 {
		t.Fatal("denied or invalid request read repository")
	}
	out, err := service.ContentQuality(ctx, reportActor(identity.RoleAdmin), q)
	if err != nil || out.PublishedQuestions != 7 || repo.calls != 1 || repo.got.Page != 1 || repo.got.Limit != 50 {
		t.Fatalf("out=%+v got=%+v calls=%d err=%v", out, repo.got, repo.calls, err)
	}
	if _, err := NewService(&reportRepoStub{}).ContentQuality(ctx, reportActor(identity.RoleAdmin), q); err == nil {
		t.Fatal("missing implementation reported false zero counts")
	}
}
