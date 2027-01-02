package application

import (
	"context"
	"errors"
	"math"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// QA live repository methods on the shared repoStub, recording pagination.
func (r *repoStub) ListQAQuestions(_ context.Context, _ bool, _, _, _ string, page, limit int) (content.QAListResult, error) {
	r.listQuery = content.ListQuery{Page: page, Limit: limit}
	return content.QAListResult{Page: page, Limit: limit}, nil
}
func (r *repoStub) CreateQAQuestion(context.Context, string, string, string, string, string, string, string, bool) (content.QAQuestion, error) {
	return content.QAQuestion{}, nil
}
func (r *repoStub) ListQAReplies(_ context.Context, _ string, _ bool, page, limit int) ([]content.QAReply, bool, error) {
	r.listQuery = content.ListQuery{Page: page, Limit: limit}
	return nil, false, nil
}
func (r *repoStub) CreateQAReply(context.Context, string, string, string, string, bool) (content.QAReply, error) {
	return content.QAReply{}, nil
}
func (r *repoStub) ResolveQAQuestion(context.Context, string, string) error { return nil }
func (r *repoStub) ListLearnerLiveSessions(context.Context, string, bool) (content.LearnerLiveSessionsFeed, error) {
	return content.LearnerLiveSessionsFeed{}, nil
}
func (r *repoStub) GetLearnerLiveLesson(context.Context, string, string, bool) (content.LearnerLiveLesson, error) {
	return content.LearnerLiveLesson{}, nil
}

// A huge page must be a 400-class validation error, never reach the
// repository where (page-1)*limit overflows to a negative OFFSET (500).
func TestQAListRejectsOversizedPage(t *testing.T) {
	repo := &repoStub{}
	service := &Service{repo: repo}
	actor := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	for _, page := range []int{10001, math.MaxInt} {
		if _, err := service.ListQAQuestions(context.Background(), actor, "", "all", "", page, 100); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("ListQAQuestions page=%d err=%v, want ErrInvalidInput", page, err)
		}
		if _, _, err := service.ListQAReplies(context.Background(), actor, "123e4567-e89b-42d3-a456-426614174000", page, 100); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("ListQAReplies page=%d err=%v, want ErrInvalidInput", page, err)
		}
	}
	if repo.listQuery.Page != 0 {
		t.Fatalf("repository must not be called for oversized page, got page=%d", repo.listQuery.Page)
	}
	// Boundary page stays valid.
	if _, err := service.ListQAQuestions(context.Background(), actor, "", "all", "", 10000, 100); err != nil {
		t.Fatalf("page=10000 must stay valid: %v", err)
	}
}
